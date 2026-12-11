/**
 * Issue a Digital Facility Record (ADR-001; F-05f).
 *
 * Orchestrates the end-to-end flow against the UNTP RI v0.7.x model:
 *   1. ensureCommunityDid for the caller (lazy-mints RI tenant + DID)
 *   2. Build a UNTP 0.7.0-conformant DFR credential payload
 *   3. POST to the RI → receive `{ credentialId }` only
 *   4. GET /api/v1/library/{id} → library-record snapshot (verification,
 *      storage pointer, revocation status entries)
 *   5. Persist IssuedDfr row with the library-record snapshot and the
 *      RI-side credentialId. verify-dfr reads from this snapshot — ta-dash
 *      does not re-verify locally.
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
  const payload = buildDfrPayload({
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

  const issuance = await deps.riClient.issueCredential({
    issuerDid: userDid.did,
    credentialPayload: payload as unknown as Record<string, unknown>,
    credentialType: DFR_CREDENTIAL_TYPE,
    version: DFR_VERSION,
    // Owner directive 2026-12-03: community-tier DFRs always unencrypted
    // so the public view can fetch + decode the artifact without key
    // juggling. The real RI defaults to encrypted; mock ignores.
    storageOptions: { encrypt: false },
  });

  // F-05f: pull the library record snapshot so the issuer row owns the
  // RI's view of the credential (verification result, storage pointer,
  // status entries). verify-dfr reads from this snapshot.
  const libraryRecord = await deps.riClient.getLibraryRecord(issuance.credentialId);

  const issuedDfr = await deps.prisma.issuedDfr.create({
    data: {
      userDidId: userDid.id,
      credentialId: issuance.credentialId,
      signedId,
      libraryRecord: libraryRecord as unknown as Prisma.InputJsonValue,
      internalName: deps.input.internalName?.trim() || null,
      credentialName,
      facilityName,
      facilityDesc: deps.input.facility.description?.trim() || null,
    },
  });

  return { issuedDfr, payload, credentialId: issuance.credentialId, libraryRecord };
}
