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
import { checkWithRi, fetchAndDecodeArtifact, ownRenderMethod, type TrustState } from './ri-check.js';

export type { TrustState };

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
