/**
 * Load and trust-check a stored credential of any kind but the DFR (which
 * keeps `loadAndVerifyDfr`). The same checks as for a DFR: the RI is asked
 * each time whether the credential is valid, and the badge also needs the
 * digest saved at issuing and our issuer. On top of that the signed claims
 * have to be readable and of the kind the row says; when they can't be read
 * the badge says it wasn't checked, so a DPP page never vouches for
 * something else.
 */

import type { PrismaClient } from '@prisma/client';
import type { RiClient } from '@pyx-industries/ri-client';
import { RiLibraryRecordSchema } from '@pyx-industries/ri-client';
import { credentialKind, renderMethodFor, type CredentialKind, type RenderMethod } from './credential-kinds.js';
import { checkWithRi, fetchAndDecodeArtifact, ownRenderMethod, type TrustState } from './ri-check.js';

export interface VerifiedCredential {
  id: string;
  kind: CredentialKind;
  issuerDid: string;
  issuerSlug: string | null;
  issuanceDate: string;
  credentialName: string;
  subjectName: string | null;
  revokedAt: string | null;
  /** Set when the row was signed on a draft schema (the DCR): says so in words. Null otherwise. */
  draft: string | null;
  trust: TrustState;
  /** The credential's own template, or today's for its kind when the claims can't be read. */
  renderMethod: RenderMethod;
  /** The signed claims, or null when they couldn't be read from storage. */
  claims: Record<string, unknown> | null;
  storageUri: string | null;
  libraryRecord: unknown;
}

/**
 * @param kindKey Only a credential of this kind is found (`dpp`); a row of
 *   another kind gives null, as if it weren't there.
 */
export async function loadAndVerifyCredential(
  prisma: PrismaClient,
  kindKey: string,
  id: string,
  appPublicUrl: string,
  riClient?: RiClient | null,
): Promise<VerifiedCredential | null> {
  const include = { userDid: true };
  const row =
    (await prisma.issuedCredential.findUnique({ where: { id }, include })) ??
    (await prisma.issuedCredential.findUnique({ where: { signedId: id }, include }));
  // With a signed ID but no credential ID, issuing never finished.
  if (!row || !row.credentialId || row.kind !== kindKey) return null;
  const kind = credentialKind(row.kind);
  if (!kind) return null;

  let claims: Record<string, unknown> | null = null;
  let storageUri: string | null = null;
  const parsedLib = RiLibraryRecordSchema.safeParse(row.libraryRecord);
  if (parsedLib.success) {
    storageUri = parsedLib.data.storageUri ?? null;
    if (!parsedLib.data.encrypted && storageUri) claims = await fetchAndDecodeArtifact(storageUri);
  }

  const types = Array.isArray(claims?.type) ? (claims.type as unknown[]) : null;
  const trust: TrustState =
    row.revokedAt !== null
      ? { status: 'unverified', label: 'Revoked', reason: 'Credential has been revoked.' }
      : !types
        ? // Without the signed claims there's no telling what kind it is, so no badge.
          { status: 'unverified', label: 'Not checked', reason: "The signed credential couldn't be read just now." }
        : !types.includes(kind.credentialType)
          ? { status: 'unverified', label: 'Not valid', reason: `This isn't a ${kind.title}.` }
          : await checkWithRi(riClient, storageUri, parsedLib.data?.digestMultibase, row.userDid.did);

  return {
    id: row.id,
    kind,
    issuerDid: row.userDid.did,
    issuerSlug: row.userDid.slug,
    issuanceDate: row.createdAt.toISOString(),
    credentialName: row.credentialName,
    subjectName: row.subjectName,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    draft: row.draftSchema ? (kind.draft ?? 'Signed on a draft UNTP schema.') : null,
    trust,
    renderMethod: ownRenderMethod(claims) ?? renderMethodFor(kind, appPublicUrl),
    claims,
    storageUri,
    libraryRecord: row.libraryRecord,
  };
}
