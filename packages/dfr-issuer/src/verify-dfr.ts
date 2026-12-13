/**
 * Server-side load + trust-state of an issued DFR (F-05f / F-05h).
 *
 * Reads the library-record snapshot persisted at issuance time, fetches
 * the stored unencrypted artifact (EnvelopedVerifiableCredential), decodes
 * the JWS claims, and builds the full render-field dictionary the public
 * verifier page uses. ta-dash does not re-verify the JWS locally — the RI
 * is the authority and `verification.checks.proof` is what drives the
 * trust badge.
 *
 * Legacy rows (pre-F-05f) have NULL credentialId; they're reported as
 * `unverified` with a clear reason so users know to re-issue.
 */

import type { PrismaClient } from '@prisma/client';
import { buildDfrRenderMethod } from './render-template.js';
import type { DfrRenderFields } from './render-template.js';
import { renderFieldsFromVc } from './render-fields.js';
import type { RiClient, RiLibraryRecord } from '@pyx-industries/ri-client';
import { RiLibraryRecordSchema } from '@pyx-industries/ri-client';

export type TrustState =
  | { status: 'verified'; label: string }
  | { status: 'unverified'; label: string; reason: string };

export interface VerifiedDfr {
  id: string;
  issuerDid: string;
  issuerSlug: string | null;
  issuanceDate: string;
  facilityName: string;
  facilityDescription: string | null;
  revokedAt: string | null;
  trust: TrustState;
  /**
   * Authoritative render method (F-01). Shape is UNTP 0.7.0
   * RenderTemplate2024. The client must fetch `url`, SHA-256 the bytes,
   * and compare to `digestMultibase` before injecting into any iframe.
   */
  renderMethod: {
    type: ['RenderTemplate2024'];
    name: string;
    url: string;
    digestMultibase: string;
    mediaType: 'text/html';
  };
  /** Full field dictionary the verifier page feeds into the template. */
  renderFields: DfrRenderFields;
  /**
   * Direct URL to the stored EnvelopedVerifiableCredential JSON (for
   * download + Playground validation). Null when the credential pre-dates
   * F-05f or the library record doesn't carry a storageUri.
   */
  storageUri: string | null;
  /** Library-record snapshot — exposed for the detail/debug view. */
  libraryRecord: unknown;
}

export async function loadAndVerifyDfr(
  prisma: PrismaClient,
  id: string,
  appPublicUrl: string,
  /**
   * Optional RI client for fresh library-record lookup. Consumer builds it
   * via `@pyx-industries/ri-client`'s `buildRiClient` with their own config + tenant
   * context. When null/undefined, verification falls back to the persisted
   * snapshot — fine for most read paths but misses revocations committed
   * after issuance.
   */
  riClient?: RiClient | null,
): Promise<VerifiedDfr | null> {
  const row = await prisma.issuedDfr.findUnique({
    where: { id },
    include: { userDid: true },
  });
  if (!row) return null;

  const did = row.userDid;

  // Re-fetch the library record from the RI for a FRESH verification state.
  // Picks up revocations + verification regressions that happened after
  // issuance; the stored snapshot is frozen at mint time. Falls back to
  // the snapshot when the RI isn't configured or the call fails, so a
  // transient RI outage doesn't break the public view.
  //
  // tenantId (used only by the mock's header-mode path) is the owner's
  // internal id; bearer mode ignores it and routes via the M2M token's
  // `groups` claim.
  let liveRecord: unknown = row.libraryRecord;
  if (row.credentialId && riClient) {
    // Public verifier view — no user session available, so the consumer
    // typically passes a shared M2M-backed RI client here. The RI exposes
    // revocation state via the library record regardless of which tenant
    // is asking.
    try {
      liveRecord = await riClient.getLibraryRecord(row.credentialId);
    } catch {
      // Keep the snapshot. Silently falling back is deliberate: a
      // transient RI 5xx or network blip shouldn't 500 the public view.
    }
  }

  const trust = computeTrust(row.credentialId, liveRecord, row.revokedAt !== null);

  // Try to resolve the signed VC claims so the render template has the
  // full facility fields (address, functions, materials, external links).
  // Non-fatal: a failure here just means those sections render empty.
  const base = appPublicUrl.replace(/\/$/, '');
  const credentialUrl = `${base}/credentials/dfr/${row.id}`;
  let claims: Record<string, unknown> | null = null;
  let storageUri: string | null = null;
  const parsedLib = RiLibraryRecordSchema.safeParse(liveRecord);
  if (parsedLib.success) {
    storageUri = parsedLib.data.storageUri ?? null;
    if (!parsedLib.data.encrypted && storageUri) {
      claims = await fetchAndDecodeArtifact(storageUri);
    }
  }

  const renderFields = renderFieldsFromVc(
    (claims ?? fallbackClaims(row.facilityName, row.facilityDesc, did.did, row.createdAt)) as Parameters<typeof renderFieldsFromVc>[0],
    { credentialUrl, trust: { class: trust.status, label: trust.label } },
  );

  return {
    id: row.id,
    issuerDid: did.did,
    issuerSlug: did.slug,
    issuanceDate: row.createdAt.toISOString(),
    facilityName: row.facilityName,
    facilityDescription: row.facilityDesc,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    trust,
    renderMethod: buildDfrRenderMethod(appPublicUrl),
    renderFields,
    storageUri,
    // Expose the LIVE library record (or snapshot fallback) — not the
    // frozen Postgres copy — so the debug panel reflects what the badge
    // just computed from.
    libraryRecord: liveRecord,
  };
}

function computeTrust(
  credentialId: string | null,
  libraryRecord: unknown,
  revoked: boolean,
): TrustState {
  if (revoked) {
    return { status: 'unverified', label: 'Revoked', reason: 'Credential has been revoked.' };
  }
  if (!credentialId) {
    return {
      status: 'unverified',
      label: 'Legacy credential',
      reason: 'Issued before the UNTP-0.7.0 refactor; re-issue to get a verified badge.',
    };
  }
  const parsed = RiLibraryRecordSchema.safeParse(libraryRecord);
  if (!parsed.success) {
    return {
      status: 'unverified',
      label: 'Verification unavailable',
      reason: 'Stored library record is unreadable.',
    };
  }
  const v: RiLibraryRecord['verification'] = parsed.data.verification;
  if (v.state === 'pending') {
    return { status: 'unverified', label: 'Verification pending', reason: 'Awaiting RI verification.' };
  }
  if (v.state === 'failed') {
    return { status: 'unverified', label: 'Verification failed', reason: 'RI reported a failed verification.' };
  }
  const proof = v.checks.proof;
  if (proof === 'pass' && (v.summary === 'verified' || v.summary == null)) {
    return { status: 'verified', label: 'Signature verified' };
  }
  if (proof === 'fail') {
    return { status: 'unverified', label: 'Signature mismatch', reason: 'RI reported a failed signature check.' };
  }
  return {
    status: 'unverified',
    label: v.summary ? capitaliseFirst(v.summary) : 'Not yet verified',
    reason: `RI summary: ${v.summary ?? 'unknown'}, proof check: ${proof ?? 'unknown'}.`,
  };
}

/**
 * Pulls the stored EnvelopedVerifiableCredential from the RI's storage
 * service and extracts the signed VC claims from the compact JWS. We're
 * decoding, not verifying — the RI's `verification.checks.proof: pass`
 * on the library record already attests to the signature.
 */
async function fetchAndDecodeArtifact(storageUri: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(storageUri);
    if (!res.ok) return null;
    const artifact = (await res.json()) as { id?: unknown };
    if (typeof artifact.id !== 'string') return null;
    const prefix = 'data:application/vc+jwt,';
    if (!artifact.id.startsWith(prefix)) return null;
    const jws = artifact.id.slice(prefix.length);
    const parts = jws.split('.');
    if (parts.length !== 3) return null;
    const payloadB64 = parts[1]!;
    const padded = payloadB64 + '==='.slice((payloadB64.length + 3) % 4);
    const buf = Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const claims = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
    return claims;
  } catch {
    return null;
  }
}

function fallbackClaims(
  facilityName: string,
  facilityDesc: string | null,
  issuerDid: string,
  createdAt: Date,
): Record<string, unknown> {
  // Used for legacy rows or when the storage fetch fails. Keeps the
  // template from blowing up with blank fields.
  return {
    issuer: { id: issuerDid },
    validFrom: createdAt.toISOString(),
    name: facilityName,
    credentialSubject: {
      name: facilityName,
      description: facilityDesc ?? '',
    },
  };
}

function capitaliseFirst(s: string): string {
  return s.length === 0 ? s : s[0]!.toUpperCase() + s.slice(1);
}
