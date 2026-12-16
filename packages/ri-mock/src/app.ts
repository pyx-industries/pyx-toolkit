import Fastify, { type FastifyInstance } from 'fastify';
import { decodeJwt } from 'jose';
import type { MockRiStore } from './state.js';
import {
  createStore,
  createDid,
  findDidById,
  listDids,
  issueCredential,
  toLibraryRecord,
  toStorageArtifact,
  verifyCredential,
} from './state.js';
import { DID_METHODS, DID_TYPES, type CreateDidRequest, type DidRecord, type IssueCredentialRequest } from './types.js';

/** A DID as the real RI shows it: no public key and no alias. The key is only in the DID's own document. */
const shown = ({ publicKeyJwk: _key, alias: _alias, ...record }: DidRecord) => record;

/**
 * Factory for the mock RI Fastify app. Each call returns an independent
 * app with its own in-memory store — tests use this for isolation.
 *
 * Auth: no OIDC. Every request must carry an `x-tenant-id` header; it's
 * used verbatim as the tenant id (the real RI derives this from the
 * OIDC token's `groups` claim). The header is a deliberate dev shortcut
 * and matches no production code path.
 */
export function buildMockRi(opts: { store?: MockRiStore; logger?: boolean } = {}): FastifyInstance {
  const store = opts.store ?? createStore();
  const app = Fastify({ logger: opts.logger ?? false });

  // Attach the store so routes (and tests) can reach it.
  app.decorate('store', store);

  app.get('/api/health', async () => {
    return { status: 'ok', ts: new Date().toISOString(), mock: true };
  });

  // Dev-only reset: clears in-memory state WITHOUT restarting the process.
  // Pair with `npm run dfr:reset` at the root to also truncate ta-dash's
  // Postgres rows so the two stores stay in sync.
  app.delete('/__dev/reset', async () => {
    store.dids.clear();
    store.defaultDid.clear();
    store.privateKeys.clear();
    store.credentials.clear();
    store.idempotencyKeys.clear();
    return { ok: true, cleared: ['dids', 'defaultDid', 'privateKeys', 'credentials', 'idempotencyKeys'] };
  });

  // Tenant resolver. In the real RI this comes from withTenantAuth +
  // OIDC token. Here, pass x-tenant-id.
  function requireTenantId(headers: Record<string, string | string[] | undefined>): string | null {
    const raw = headers['x-tenant-id'];
    const id = Array.isArray(raw) ? raw[0] : raw;
    return id && id.trim() ? id.trim() : null;
  }

  app.post('/api/v1/dids', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant', message: 'x-tenant-id header required' });

    const body = req.body as Partial<CreateDidRequest>;
    if (!body || typeof body !== 'object') {
      return reply.code(400).send({ error: 'invalid_body' });
    }
    if (!body.type || !DID_TYPES.includes(body.type)) {
      return reply.code(400).send({ error: 'invalid_type', expected: DID_TYPES });
    }
    if (!body.method || !DID_METHODS.includes(body.method)) {
      return reply.code(400).send({ error: 'invalid_method', expected: DID_METHODS });
    }
    if (!body.alias || typeof body.alias !== 'string') {
      return reply.code(400).send({ error: 'invalid_alias' });
    }

    // Conflict check: duplicate alias within tenant.
    const existing = listDids(store, tenantId).find((d) => d.alias === body.alias);
    if (existing) {
      return reply.code(409).send({ error: 'did_exists', message: `alias "${body.alias}" already registered`, did: existing.did });
    }

    const record = await createDid(store, tenantId, body as CreateDidRequest);
    return reply.code(201).send(shown(record));
  });

  app.get('/api/v1/dids/:id', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const { id } = req.params as { id: string };
    const record = findDidById(store, tenantId, id);
    if (!record) return reply.code(404).send({ error: 'not_found' });
    return shown(record);
  });

  app.get('/api/v1/dids', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    return { data: listDids(store, tenantId).map(shown) };
  });

  app.post('/api/v1/credentials', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const body = req.body as Partial<IssueCredentialRequest>;
    if (!body || !body.credentialPayload || typeof body.credentialPayload !== 'object') {
      return reply.code(400).send({ error: 'invalid_credential_payload' });
    }
    // Like the real RI: the same key and body give back the same credential.
    const key = req.headers['idempotency-key'] && `${tenantId} ${req.headers['idempotency-key']}`;
    const sent = JSON.stringify(body);
    const earlier = key && store.idempotencyKeys.get(key);
    if (earlier) {
      if (earlier.body === sent) return reply.code(201).send({ credentialId: earlier.credentialId });
      return reply.code(422).send({ error: 'This Idempotency-Key was already used with a different request body.', code: 'IDEMPOTENCY_KEY_MISMATCH' });
    }
    try {
      const record = await issueCredential(store, tenantId, body as IssueCredentialRequest);
      if (key) store.idempotencyKeys.set(key, { body: sent, credentialId: record.id });
      // Match the real RI v0.7.x response shape: only `{ credentialId }`.
      // The full artifact is reachable via GET /api/v1/library/{id}.
      return reply.code(201).send({ credentialId: record.id });
    } catch (err) {
      return reply.code(400).send({ error: 'issue_failed', message: (err as Error).message });
    }
  });

  // Public, like the real one: no tenant needed.
  app.post('/api/v1/credentials/verify', async (req, reply) => {
    const { uri, digestMultibase } = (req.body ?? {}) as { uri?: unknown; digestMultibase?: unknown };
    const id = typeof uri === 'string' ? /\/__mock-storage\/([^/]+)\.json$/.exec(uri)?.[1] : undefined;
    const record = id && store.credentials.get(id);
    if (!record) return reply.code(502).send({ error: 'Failed to fetch credential', code: 'UPSTREAM_ERROR' });
    if (digestMultibase !== undefined && digestMultibase !== toLibraryRecord(record, '').digestMultibase) {
      return reply.code(422).send({ error: 'Credential digest does not match the expected digest', code: 'DIGEST_MISMATCH' });
    }
    return { ...(await verifyCredential(store, record)), decodedCredential: decodeJwt(record.jws) };
  });

  // Library record — maps to the real RI's GET /api/v1/library/{id}.
  // Scoped to the tenant (404 for other tenants' credentials).
  app.get('/api/v1/library/:id', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const { id } = req.params as { id: string };
    const record = store.credentials.get(id);
    if (!record || record.tenantId !== tenantId) {
      return reply.code(404).send({ error: 'not_found' });
    }
    // Resolve the mock's own base URL so the storage URI points back here.
    // Use the Host header (includes the port) rather than req.hostname.
    const host = req.headers.host ?? 'localhost';
    const storageBaseUrl = `${req.protocol}://${host}`;
    return toLibraryRecord(record, storageBaseUrl);
  });

  // Mock storage endpoint — the real RI's storage service lives on a
  // different host, but the mock stays single-process. Serves the stored
  // EnvelopedVerifiableCredential as application/vc+ld+json.
  app.get('/__mock-storage/:id.json', async (req, reply) => {
    const { id } = req.params as { id: string };
    const record = store.credentials.get(id);
    if (!record) return reply.code(404).send({ error: 'not_found' });
    reply.header('Content-Type', 'application/vc+ld+json');
    return toStorageArtifact(record);
  });

  return app;
}

// Augment Fastify's instance type with the store decorator so tests/
// integrations can reach it.
declare module 'fastify' {
  interface FastifyInstance {
    store: MockRiStore;
  }
}
