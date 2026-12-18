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
 * Steps 2 to 5 are shared with every other credential kind (`sign-and-store.ts`);
 * the DFR keeps its own `issued_dfr` table and input shape.
 *
 * Injection-shaped (prisma + riClient) so tests can exercise the whole
 * path against the mock RI + a Prisma stub without a running Postgres.
 */

import { randomUUID } from 'node:crypto';
import type { PrismaClient, IssuedDfr, UserProfile } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import type { RiClient } from '@pyx-industries/ri-client';
import type { RiLibraryRecord } from '@pyx-industries/ri-client';
import { ensureCommunityDid, type DfrIssuerConfig } from './user-did.js';
import { buildDfrPayload, type DfrInput, type DfrPayload } from './build-dfr-payload.js';
import { DFR_KIND } from './credential-kinds.js';
import { signAndStore, type StoredRows, type Unfinished } from './sign-and-store.js';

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

export interface IssueDfrResult {
  issuedDfr: IssuedDfr;
  /** Unsigned UNTP 0.7.0 payload sent to the RI. */
  payload: DfrPayload;
  /** RI-assigned credentialId. */
  credentialId: string;
  /** Library-record snapshot persisted alongside the row. */
  libraryRecord: RiLibraryRecord;
}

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

  const prisma = deps.prisma;
  const rows: StoredRows<IssuedDfr> = {
    findUnfinished: (userDidId) =>
      prisma.issuedDfr.findMany({
        where: { userDidId, credentialId: null, signedId: { not: null } },
      }),
    createUnfinished: ({ userDidId, signedId: id, unfinished }) =>
      prisma.issuedDfr.create({
        data: {
          userDidId,
          signedId: id,
          libraryRecord: { retryKey: unfinished.retryKey, payload: unfinished.payload } satisfies Unfinished,
          internalName: deps.input.internalName?.trim() || null,
          credentialName,
          facilityName,
          facilityDesc: deps.input.facility.description?.trim() || null,
        },
      }),
    finish: (id, credentialId, libraryRecord) =>
      prisma.issuedDfr.update({
        where: { id },
        data: { credentialId, libraryRecord: libraryRecord as unknown as Prisma.InputJsonValue },
      }),
    remove: async (id) => {
      await prisma.issuedDfr.delete({ where: { id } });
    },
  };

  const { row: issuedDfr, payload, credentialId, libraryRecord } = await signAndStore({
    kind: DFR_KIND,
    riClient: deps.riClient,
    rows,
    userDid,
    signedId,
    newPayload: newPayload as unknown as Record<string, unknown>,
    retryKey: deps.retryKey ?? JSON.stringify(deps.input),
  });

  return { issuedDfr, payload: payload as unknown as DfrPayload, credentialId, libraryRecord };
}
