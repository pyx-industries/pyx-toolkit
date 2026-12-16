/**
 * Server-side load + trust-state of an issued DFR (F-05f / F-05h).
 *
 * Reads the library-record snapshot persisted at issuance time, fetches
 * the stored unencrypted artifact (EnvelopedVerifiableCredential), decodes
 * the JWS claims, and builds the full render-field dictionary the public
 * verifier page uses. The trust badge comes from asking the RI to check the
 * credential each time, never from the snapshot: its `proof: pass` only says
 * the RI signed it.
 *
 * Legacy rows (pre-F-05f) have NULL credentialId; they're reported as
 * `unverified` with a clear reason so users know to re-issue.
 */

import type { PrismaClient } from '@prisma/client';
import { buildDfrRenderMethod } from './render-template.js';
import type { DfrRenderFields } from './render-template.js';
import { renderFieldsFromVc } from './render-fields.js';
import type { RiClient } from '@pyx-industries/ri-client';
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
  /** What the credential says: the signed claims, which template v2 is filled from. */
  claims: Record<string, unknown>;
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
   * Checks the credential with the RI. The endpoint is public, so any client
   * for that RI will do. Without one, the badge says it wasn't checked.
   */
  riClient?: RiClient | null,
): Promise<VerifiedDfr | null> {
  const include = { userDid: true };
  const row =
    (await prisma.issuedDfr.findUnique({ where: { id }, include })) ??
    // The address signed into the credential has its own ID.
    (await prisma.issuedDfr.findUnique({ where: { signedId: id }, include }));
  // With a signed ID but no credential ID, issuing never finished.
  if (!row || (row.signedId && !row.credentialId)) return null;

  const did = row.userDid;

  // Try to resolve the signed VC claims so the render template has the
  // full facility fields (address, functions, materials, external links).
  // Non-fatal: a failure here just means those sections render empty.
  const base = appPublicUrl.replace(/\/$/, '');
  const credentialUrl = `${base}/credentials/dfr/${row.id}`;
  let claims: Record<string, unknown> | null = null;
  let storageUri: string | null = null;
  const parsedLib = RiLibraryRecordSchema.safeParse(row.libraryRecord);
  if (parsedLib.success) {
    storageUri = parsedLib.data.storageUri ?? null;
    if (!parsedLib.data.encrypted && storageUri) {
      claims = await fetchAndDecodeArtifact(storageUri);
    }
  }

  const trust: TrustState =
    row.revokedAt !== null
      ? { status: 'unverified', label: 'Revoked', reason: 'Credential has been revoked.' }
      : !row.credentialId
        ? {
            status: 'unverified',
            label: 'Legacy credential',
            reason: 'Issued before the UNTP-0.7.0 refactor; re-issue to get a verified badge.',
          }
        : await checkWithRi(riClient, storageUri, parsedLib.data?.digestMultibase, did.did);

  const shownClaims = claims ?? fallbackClaims(row.facilityName, row.facilityDesc, did.did, row.createdAt);
  const renderFields = renderFieldsFromVc(
    shownClaims as Parameters<typeof renderFieldsFromVc>[0],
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
    // The credential's own template, not today's: v1 credentials stay on v1.
    renderMethod: ownRenderMethod(claims) ?? buildDfrRenderMethod(appPublicUrl),
    claims: shownClaims,
    renderFields,
    storageUri,
    libraryRecord: row.libraryRecord,
  };
}

function ownRenderMethod(claims: Record<string, unknown> | null): VerifiedDfr['renderMethod'] | null {
  const methods = Array.isArray(claims?.renderMethod) ? (claims.renderMethod as Partial<VerifiedDfr['renderMethod']>[]) : [];
  const own = methods.find((m) => m?.type?.[0] === 'RenderTemplate2024' && m.url && m.digestMultibase);
  return own ? (own as VerifiedDfr['renderMethod']) : null;
}

/**
 * The RI says yes to any valid credential, whoever issued it. So the badge also
 * needs the digest we saved when issuing (same contents) and our issuer.
 */
async function checkWithRi(
  riClient: RiClient | null | undefined,
  uri: string | null,
  digestMultibase: string | null | undefined,
  issuerDid: string,
): Promise<TrustState> {
  if (riClient && uri && digestMultibase) {
    try {
      const result = await riClient.verifyCredential({ uri, digestMultibase });
      if (result.verified && result.issuerDid !== issuerDid) {
        return { status: 'unverified', label: 'Not valid', reason: 'Somebody else issued this credential.' };
      }
      if (result.verified) return { status: 'verified', label: 'Signature verified' };
      return { status: 'unverified', label: 'Not valid', reason: result.error ?? 'The check failed.' };
    } catch {
      // No answer isn't a failed check, so say which one it is.
    }
  }
  return { status: 'unverified', label: 'Not checked', reason: "The signature couldn't be checked just now." };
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
