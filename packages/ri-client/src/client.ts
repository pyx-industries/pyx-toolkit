/**
 * ta-dash's UNTP RI HTTP client (ADR-001).
 *
 * Models RBA's UntpRiHttpDidResolver but is intentionally leaner: `fetch`
 * instead of a custom HTTP wrapper, no retries, no 502 DID_DOCUMENT_FETCH
 * handling (we add that when it bites). It supports two auth modes so the
 * same code path drives both the mock (header auth) and the real RI (Bearer
 * token).
 */

import type { TokenProvider } from './token-provider.js';
import {
  RiDidRecordSchema,
  RiIssuanceResponseSchema,
  RiLibraryRecordSchema,
  type RiDidRecord,
  type RiIssuanceResponse,
  type RiLibraryRecord,
} from './types.js';

/** How the RI call authenticates. See `buildAuthHeaders`. */
export type RiAuth =
  | { mode: 'bearer'; tokenProvider: TokenProvider }
  // 'tenantId' is sent as `x-tenant-id` header — the mock RI's shortcut.
  | { mode: 'header'; tenantId: string };

export interface RiClientOptions {
  baseUrl: string;
  auth: RiAuth;
}

export interface RiClient {
  createManagedDid(input: { alias: string; name?: string; description?: string }): Promise<RiDidRecord>;
  listDids(): Promise<RiDidRecord[]>;
  getDid(id: string): Promise<RiDidRecord>;
  issueCredential(input: {
    issuerDid?: string;
    credentialPayload: Record<string, unknown>;
    /** Real RI requires this at the top level (e.g. "DigitalFacilityRecord"); mock ignores it. */
    credentialType?: string;
    /** Real RI requires this at the top level (e.g. "0.7.0"); mock ignores it. */
    version?: string;
    /** Opt out of at-rest encryption of the stored artifact. */
    storageOptions?: { encrypt?: boolean };
    /**
     * Sending the same body again with the same key gives back the first
     * credential instead of a new one (409 while the first is still running).
     */
    idempotencyKey?: string;
  }): Promise<RiIssuanceResponse>;
  /** GET /api/v1/library/{id} — the library record for a tenant-owned credential. */
  getLibraryRecord(id: string): Promise<RiLibraryRecord>;
  /**
   * POST /api/v1/credentials/verify — checks a stored credential's signature
   * and whether it's been revoked, right now. Public: it needs no account and
   * works for any tenant's credential, so compare `issuerDid` with who you
   * expect. Throws when no check could be made.
   */
  verifyCredential(input: {
    uri: string;
    digestMultibase?: string;
  }): Promise<{ verified: boolean; issuerDid?: string; error?: string }>;
  /** DELETE /api/v1/dids/{id} — remove a MANAGED DID from the tenant. */
  deleteDid(id: string): Promise<void>;
}

async function buildAuthHeaders(auth: RiAuth): Promise<Record<string, string>> {
  if (auth.mode === 'header') return { 'x-tenant-id': auth.tenantId };
  const token = await auth.tokenProvider.getAccessToken();
  return { Authorization: `Bearer ${token}` };
}

class RiHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly path: string,
    public readonly body: unknown,
  ) {
    super(`RI ${path} -> HTTP ${status}`);
  }
}

async function request<T>(opts: {
  baseUrl: string;
  path: string;
  method: 'GET' | 'POST' | 'DELETE';
  /** Null for the RI's public endpoints. */
  auth: RiAuth | null;
  timeoutMs?: number;
  idempotencyKey?: string | undefined;
  body?: unknown;
  acceptStatus?: (status: number) => boolean;
}): Promise<{ status: number; data: T }> {
  const url = `${opts.baseUrl}${opts.path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.auth ? await buildAuthHeaders(opts.auth) : {}),
    ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
  };

  const init: RequestInit = { method: opts.method, headers };
  if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
  if (opts.timeoutMs !== undefined) init.signal = AbortSignal.timeout(opts.timeoutMs);
  const response = await fetch(url, init);

  const accept = opts.acceptStatus ?? ((s: number) => s >= 200 && s < 300);
  const raw = await response.text();
  let data: unknown = raw;
  if (raw.length > 0) {
    try {
      data = JSON.parse(raw);
    } catch {
      /* non-JSON body — keep raw text */
    }
  }

  if (!accept(response.status)) {
    throw new RiHttpError(response.status, opts.path, data);
  }
  return { status: response.status, data: data as T };
}

/**
 * The last part of a MANAGED did:web, made from its alias the way the RI's
 * did:web normalisation does it: lower case, spaces to hyphens, and only
 * letters, digits and single hyphens left.
 */
export function managedDidSuffix(alias: string): string {
  return alias
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

export function createRiClient(options: RiClientOptions): RiClient {
  const { baseUrl, auth } = options;

  return {
    async createManagedDid(input) {
      // Accept 2xx and 409 so callers can recover by adopting an existing DID
      // (mirrors RBA's pattern). Any other status throws.
      const { status, data } = await request<unknown>({
        baseUrl,
        path: '/api/v1/dids',
        method: 'POST',
        auth,
        body: {
          type: 'MANAGED',
          method: 'DID_WEB',
          alias: input.alias,
          name: input.name,
          description: input.description,
        },
        acceptStatus: (s) => (s >= 200 && s < 300) || s === 409,
      });

      if (status === 409) {
        // Adopt the existing DID for the same alias, from this tenant's list.
        // The real RI leaves the alias out of that list, so match on the DID
        // too: it ends with the alias the way the RI normalises it.
        const dids = await this.listDids();
        const wanted = managedDidSuffix(input.alias);
        const existing =
          dids.find((d) => d.alias === input.alias) ??
          dids.find(
            (d) =>
              d.type === 'MANAGED' &&
              (d.did.endsWith(`:${wanted}`) || managedDidSuffix(d.did.replace(/^did:web:/, '')) === wanted),
          );
        if (!existing) {
          throw new Error(
            `RI 409 on createManagedDid(alias=${input.alias}) but no matching DID found on this tenant`,
          );
        }
        return existing;
      }
      return RiDidRecordSchema.parse(data);
    },

    async listDids() {
      const { data } = await request<unknown>({
        baseUrl,
        path: '/api/v1/dids',
        method: 'GET',
        auth,
      });
      // Real RI uses { data: [...], pagination }; mock returns the same.
      const items = Array.isArray(data)
        ? data
        : ((data as { data?: unknown[] }).data ?? []);
      return items.map((item) => RiDidRecordSchema.parse(item));
    },

    async getDid(id) {
      const { data } = await request<unknown>({
        baseUrl,
        path: `/api/v1/dids/${encodeURIComponent(id)}`,
        method: 'GET',
        auth,
      });
      return RiDidRecordSchema.parse(data);
    },

    async issueCredential(input) {
      const { data } = await request<unknown>({
        baseUrl,
        path: '/api/v1/credentials',
        method: 'POST',
        auth,
        idempotencyKey: input.idempotencyKey,
        body: {
          // Top-level `issuer` is a mock-ism (the real RI reads
          // credentialPayload.issuer.id). Kept for mock compatibility.
          issuer: input.issuerDid ? { id: input.issuerDid } : undefined,
          credentialPayload: input.credentialPayload,
          // Required by the real RI; mock ignores unknown fields.
          ...(input.credentialType ? { credentialType: input.credentialType } : {}),
          ...(input.version ? { version: input.version } : {}),
          ...(input.storageOptions ? { storageOptions: input.storageOptions } : {}),
        },
      });
      return RiIssuanceResponseSchema.parse(data);
    },

    async getLibraryRecord(id) {
      const { data } = await request<unknown>({
        baseUrl,
        path: `/api/v1/library/${encodeURIComponent(id)}`,
        method: 'GET',
        auth,
      });
      return RiLibraryRecordSchema.parse(data);
    },

    async verifyCredential(input) {
      const { status, data } = await request<{
        verified?: unknown;
        error?: unknown;
        decodedCredential?: { issuer?: unknown };
      }>({
        baseUrl,
        path: '/api/v1/credentials/verify',
        method: 'POST',
        auth: null,
        timeoutMs: 10_000,
        body: input,
        // 422: the stored file isn't what was signed for, so it's checked and it failed.
        acceptStatus: (s) => s === 200 || s === 422,
      });
      const message = (data.error as { message?: unknown } | undefined)?.message ?? data.error;
      const issuer = data.decodedCredential?.issuer;
      const issuerDid = typeof issuer === 'string' ? issuer : (issuer as { id?: unknown } | undefined)?.id;
      return {
        verified: status === 200 && data.verified === true,
        ...(typeof issuerDid === 'string' ? { issuerDid } : {}),
        ...(typeof message === 'string' ? { error: message } : {}),
      };
    },

    async deleteDid(id) {
      await request<unknown>({
        baseUrl,
        path: `/api/v1/dids/${encodeURIComponent(id)}`,
        method: 'DELETE',
        auth,
      });
    },
  };
}

export { RiHttpError };
