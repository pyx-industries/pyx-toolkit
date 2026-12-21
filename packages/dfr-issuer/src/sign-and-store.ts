/**
 * The part of issuing that is the same for every credential kind.
 *
 *   1. Find the unfinished row for this retry key, or write a new one holding
 *      the unsigned payload, before anything is signed
 *   2. Ask the RI to sign and store it, as the kind's `credentialType`
 *   3. Fetch the RI's library record and finish the row with it
 *
 * Where the rows live is the caller's: DFRs keep their `issued_dfr` table,
 * other kinds use `issued_credential`. Each passes a `StoredRows` for its
 * table, so a retry and a refusal behave the same everywhere.
 */

import { RiHttpError, type RiClient, type RiLibraryRecord } from '@pyx-industries/ri-client';
import type { CredentialKind } from './credential-kinds.js';

/** What an unfinished row keeps in `libraryRecord` until there is one. */
export interface Unfinished {
  retryKey: string;
  /** As text: the RI wants the exact same body again, and JSON columns reorder keys. */
  payload: string;
}

/** The columns sign-and-store needs from a row. */
export interface StoredRow {
  id: string;
  signedId: string | null;
  libraryRecord: unknown;
}

/** One table's worth of the reads and writes issuing needs. */
export interface StoredRows<Row extends StoredRow> {
  /** Rows of this issuer DID with a signed ID but no credential ID yet. */
  findUnfinished(userDidId: string): Promise<Row[]>;
  /** Writes a new unfinished row. */
  createUnfinished(args: { userDidId: string; signedId: string; unfinished: Unfinished }): Promise<Row>;
  /** Puts the RI's credential ID and library record on the row. */
  finish(id: string, credentialId: string, libraryRecord: RiLibraryRecord): Promise<Row>;
  /** Removes a row the RI turned down. */
  remove(id: string): Promise<void>;
}

export interface SignAndStoreArgs<Row extends StoredRow> {
  kind: CredentialKind;
  riClient: RiClient;
  rows: StoredRows<Row>;
  userDid: { id: string; did: string };
  /** The ID to sign into a new credential; unused when an unfinished row is found. */
  signedId: string;
  /** The payload to sign when there is no unfinished row for `retryKey`. */
  newPayload: Record<string, unknown>;
  retryKey: string;
}

export interface SignAndStoreResult<Row extends StoredRow> {
  row: Row;
  /** The unsigned payload that was sent to the RI. */
  payload: Record<string, unknown>;
  credentialId: string;
  libraryRecord: RiLibraryRecord;
}

export async function signAndStore<Row extends StoredRow>(
  args: SignAndStoreArgs<Row>,
): Promise<SignAndStoreResult<Row>> {
  const { kind, riClient, rows, userDid } = args;

  // Written down before signing. If anything fails after that, the next try
  // finds this row and the RI gives back the credential it already made.
  const unfinished = await rows.findUnfinished(userDid.id);
  const row =
    unfinished.find((r) => (r.libraryRecord as Unfinished).retryKey === args.retryKey) ??
    (await rows.createUnfinished({
      userDidId: userDid.id,
      signedId: args.signedId,
      unfinished: { retryKey: args.retryKey, payload: JSON.stringify(args.newPayload) },
    }));
  const payload = JSON.parse((row.libraryRecord as Unfinished).payload) as Record<string, unknown>;

  const issuance = await riClient
    .issueCredential({
      idempotencyKey: row.signedId!,
      issuerDid: userDid.did,
      credentialPayload: payload,
      credentialType: kind.credentialType,
      version: kind.version,
      // Owner directive 2026-12-03: community-tier credentials always
      // unencrypted so the public view can fetch + decode the artifact without
      // key juggling. The real RI defaults to encrypted; mock ignores.
      storageOptions: { encrypt: false },
    })
    .catch(async (err: unknown) => {
      // Turned down, so nothing was signed and there's nothing to finish.
      if (err instanceof RiHttpError && err.status === 400) await rows.remove(row.id);
      throw err;
    });

  // F-05f: pull the library record snapshot so the issuer row owns the
  // RI's view of the credential (verification result, storage pointer,
  // status entries). Verification uses it for the stored digest.
  const libraryRecord = await riClient.getLibraryRecord(issuance.credentialId);
  const finished = await rows.finish(row.id, issuance.credentialId, libraryRecord);

  return { row: finished, payload, credentialId: issuance.credentialId, libraryRecord };
}
