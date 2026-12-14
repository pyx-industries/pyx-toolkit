/**
 * Issue a Digital Facility Record (ADR-001; F-05f).
 *
 * Orchestrates the end-to-end flow against the UNTP RI v0.7.x model:
 *   1. ensureCommunityDid for the caller (lazy-mints RI tenant + DID)
 *   2. Build a UNTP 0.7.0-conformant DFR credential payload and persist an
 *      unfinished IssuedDfr row with it, so a retry can finish this one
 *   3. POST to the RI → receive `{ credentialId }` only
 *   4. GET /api/v1/library/{id} → library-record snapshot (verification,
 *      storage pointer, revocation status entries)
 *   5. Finish the IssuedDfr row with the library-record snapshot and the
 *      RI-side credentialId. verify-dfr uses it for the stored digest and
 *      asks the RI to check the credential each time it's viewed.
 *
 * Injection-shaped (prisma + riClient) so tests can exercise the whole
 * path against the mock RI + a Prisma stub without a running Postgres.
 */

import { randomUUID } from 'node:crypto';
import type { PrismaClient, IssuedDfr, UserProfile } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { RiHttpError, type RiClient } from '@pyx-industries/ri-client';
import type { RiLibraryRecord } from '@pyx-industries/ri-client';
import { ensureCommunityDid, type DfrIssuerConfig } from './user-did.js';
import { buildDfrPayload, type DfrInput, type DfrPayload } from './build-dfr-payload.js';

export class FacilityNameRequiredError extends Error {
  constructor() {
    super('facility.name is required');
  }
}

export class CredentialNameRequiredError extends Error {
  constructor() {
    super('credentialName is required');
  }
}

export interface IssueDfrDeps {
  prisma: PrismaClient;
  riClient: RiClient;
  user: Pick<UserProfile, 'id' | 'username' | 'displayName'>;
  appPublicUrl: string;
  config: DfrIssuerConfig;
  input: DfrInput;
  /**
   * The same for every try at the same request. When an earlier try never
   * finished, the next one with this key finishes it instead of signing a
   * second credential. Defaults to the input, so set it when something in
   * there is new each time, like a generated `facility.id`.
   */
  retryKey?: string;
}

/** What an unfinished row keeps in `libraryRecord` until there is one. */
interface Unfinished {
  retryKey: string;
  /** As text: the RI wants the exact same body again, and JSON columns reorder keys. */
  payload: string;
}

export interface IssueDfrResult {
  issuedDfr: IssuedDfr;
  /** Unsigned UNTP 0.7.0 payload sent to the RI. */
  payload: DfrPayload;
  /** RI-assigned credentialId. */
  credentialId: string;
  /** Library-record snapshot persisted alongside the row. */
  libraryRecord: RiLibraryRecord;
}

const DFR_CREDENTIAL_TYPE = 'DigitalFacilityRecord';
const DFR_VERSION = '0.7.0';

export async function issueDfr(deps: IssueDfrDeps): Promise<IssueDfrResult> {
  const facilityName = deps.input.facility.name?.trim();
  if (!facilityName) throw new FacilityNameRequiredError();
  const credentialName = deps.input.credentialName?.trim();
  if (!credentialName) throw new CredentialNameRequiredError();

  const userDid = await ensureCommunityDid({
    prisma: deps.prisma,
    riClient: deps.riClient,
    user: deps.user,
    config: deps.config,
  });

  const signedId = randomUUID();
  const newPayload = buildDfrPayload({
    credentialId: signedId,
    issuerDid: userDid.did,
    issuerName: deps.user.displayName ?? deps.user.username ?? 'Unknown issuer',
    appPublicUrl: deps.appPublicUrl,
    input: {
      ...deps.input,
      credentialName,
      facility: { ...deps.input.facility, name: facilityName },
    },
  });

  // Written down before signing. If anything fails after that, the next try
  // finds this row and the RI gives back the credential it already made.
  const retryKey = deps.retryKey ?? JSON.stringify(deps.input);
  const unfinished = await deps.prisma.issuedDfr.findMany({
    where: { userDidId: userDid.id, credentialId: null, signedId: { not: null } },
  });
  const row =
    unfinished.find((r) => (r.libraryRecord as unknown as Unfinished).retryKey === retryKey) ??
    (await deps.prisma.issuedDfr.create({
      data: {
        userDidId: userDid.id,
        signedId,
        libraryRecord: { retryKey, payload: JSON.stringify(newPayload) } satisfies Unfinished,
        internalName: deps.input.internalName?.trim() || null,
        credentialName,
        facilityName,
        facilityDesc: deps.input.facility.description?.trim() || null,
      },
    }));
  const payload = JSON.parse((row.libraryRecord as unknown as Unfinished).payload) as DfrPayload;

  const issuance = await deps.riClient.issueCredential({
    idempotencyKey: row.signedId!,
    issuerDid: userDid.did,
    credentialPayload: payload as unknown as Record<string, unknown>,
    credentialType: DFR_CREDENTIAL_TYPE,
    version: DFR_VERSION,
    // Owner directive 2026-12-03: community-tier DFRs always unencrypted
    // so the public view can fetch + decode the artifact without key
    // juggling. The real RI defaults to encrypted; mock ignores.
    storageOptions: { encrypt: false },
  }).catch(async (err: unknown) => {
    // Turned down, so nothing was signed and there's nothing to finish.
    if (err instanceof RiHttpError && err.status === 400) {
      await deps.prisma.issuedDfr.delete({ where: { id: row.id } });
    }
    throw err;
  });

  // F-05f: pull the library record snapshot so the issuer row owns the
  // RI's view of the credential (verification result, storage pointer,
  // status entries). verify-dfr uses it for the stored digest.
  const libraryRecord = await deps.riClient.getLibraryRecord(issuance.credentialId);

  const issuedDfr = await deps.prisma.issuedDfr.update({
    where: { id: row.id },
    data: {
      credentialId: issuance.credentialId,
      libraryRecord: libraryRecord as unknown as Prisma.InputJsonValue,
    },
  });

  return { issuedDfr, payload, credentialId: issuance.credentialId, libraryRecord };
}
