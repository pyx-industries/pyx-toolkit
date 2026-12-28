import { createHash, randomUUID } from 'node:crypto';
import { compactVerify, generateKeyPair, exportJWK, importJWK, SignJWT, type JWK } from 'jose';
import {
  CORE_CREDENTIAL_TYPES,
  type CoreCredentialType,
  type CreateDidRequest,
  type DidRecord,
  type Ed25519PublicJwk,
  type IssueCredentialRequest,
  type IssuedCredentialRecord,
  type LibraryRecord,
} from './types.js';

/** The one signing service the mock stands in for. */
export const MOCK_SERVICE_INSTANCE_ID = 'mock-service-instance';

/** Base of the revocation lists named in signed credentials. The mock doesn't serve them. */
const STATUS_LIST_BASE = 'https://mock-ri.invalid/credentials/status/bitstring-status-list';

/**
 * In-memory state for the mock RI. One store per Fastify instance so tests
 * can `buildMockRi()` with a fresh store per test. Nothing persists past
 * the process.
 */
export interface MockRiStore {
  /** did record id -> DidRecord */
  dids: Map<string, DidRecord>;
  /** tenantId -> did id (for the tenant's default DID) */
  defaultDid: Map<string, string>;
  /** did record id -> private JWK (kept separate — never serialised out) */
  privateKeys: Map<string, JWK>;
  /** credential id -> record */
  credentials: Map<string, IssuedCredentialRecord>;
  /** tenant + Idempotency-Key -> what was sent with it, and the credential it made */
  idempotencyKeys: Map<string, { body: string; credentialId: string }>;
  /** issuer DID -> its revocation list's number and the next free place on it */
  statusLists: Map<string, { list: number; next: number }>;
}

export function createStore(): MockRiStore {
  return {
    dids: new Map(),
    defaultDid: new Map(),
    privateKeys: new Map(),
    credentials: new Map(),
    idempotencyKeys: new Map(),
    statusLists: new Map(),
  };
}

/** A refusal the RI answers with 400, `{ error, code }`. */
export class IssueRefusedError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

/** The short name the real RI stores for a full UNTP core type name, or undefined. */
export function coreCredentialTypeOf(name: unknown): CoreCredentialType | undefined {
  return (Object.keys(CORE_CREDENTIAL_TYPES) as CoreCredentialType[]).find((code) => CORE_CREDENTIAL_TYPES[code] === name);
}

/**
 * The type the library record shows, worked out as the real RI does: the
 * request's `credentialType` if it is a core type, else the one core type the
 * credential's own `type` list names, else null.
 */
function coreTypeFor(req: IssueCredentialRequest): CoreCredentialType | null {
  const fromRequest = coreCredentialTypeOf(req.credentialType);
  if (fromRequest) return fromRequest;
  const types = req.credentialPayload.type;
  const named = new Set((Array.isArray(types) ? types : [types]).map(coreCredentialTypeOf).filter(Boolean));
  return named.size === 1 ? ([...named][0] as CoreCredentialType) : null;
}

/**
 * Constructs the full `did:web:...` string from an alias. The real RI uses
 * its DID service's `normaliseAlias()`; we take the alias verbatim.
 * Alias examples:
 *   - "example.com:users:alice" -> "did:web:example.com:users:alice"
 *   - "acme.com"                -> "did:web:acme.com"
 */
function didWebFromAlias(alias: string): string {
  return `did:web:${alias}`;
}

export async function createDid(
  store: MockRiStore,
  tenantId: string,
  req: CreateDidRequest,
): Promise<DidRecord> {
  const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
  const publicKeyJwk = (await exportJWK(publicKey)) as Ed25519PublicJwk;
  const privateJwk = await exportJWK(privateKey);

  const id = randomUUID();
  const did = didWebFromAlias(req.alias);
  const now = new Date().toISOString();

  const record: DidRecord = {
    id,
    tenantId,
    did,
    type: req.type,
    method: req.method,
    alias: req.alias,
    keyId: Buffer.from(publicKeyJwk.x, 'base64url').toString('hex'),
    // Like the real RI: without a name, the DID is its name.
    name: req.name ?? did,
    description: req.description ?? null,
    // Like the real RI: a DID is the default only when asked.
    isDefault: req.isDefault ?? false,
    status: req.type === 'SELF_MANAGED' ? 'UNVERIFIED' : 'ACTIVE',
    publicKeyJwk,
    createdAt: now,
    updatedAt: now,
    serviceInstanceId: req.serviceInstanceId ?? MOCK_SERVICE_INSTANCE_ID,
  };

  store.dids.set(id, record);
  store.privateKeys.set(id, privateJwk);
  if (record.isDefault) {
    const earlier = getDefaultDid(store, tenantId);
    if (earlier) earlier.isDefault = false;
    store.defaultDid.set(tenantId, id);
  }

  return record;
}

export function findDidById(store: MockRiStore, tenantId: string, didId: string): DidRecord | null {
  const r = store.dids.get(didId);
  if (!r || r.tenantId !== tenantId) return null;
  return r;
}

export function getDefaultDid(store: MockRiStore, tenantId: string): DidRecord | null {
  const id = store.defaultDid.get(tenantId);
  if (!id) return null;
  return store.dids.get(id) ?? null;
}

export function listDids(store: MockRiStore, tenantId: string): DidRecord[] {
  return [...store.dids.values()].filter((d) => d.tenantId === tenantId);
}

/** Removes a tenant's DID and its key. Credentials it signed stay, and no longer verify. */
export function deleteDid(store: MockRiStore, tenantId: string, didId: string): boolean {
  const record = findDidById(store, tenantId, didId);
  if (!record) return false;
  // Like the real RI: the default DID can't be deleted while it is the default.
  if (record.isDefault) {
    throw new IssueRefusedError(
      'Cannot delete a DID currently flagged isDefault - clear the flag via the update endpoint first',
    );
  }
  store.dids.delete(didId);
  store.privateKeys.delete(didId);
  return true;
}

/** The issuer DID a credential payload names, as a string or as `{ id }`. */
function payloadIssuer(payload: Record<string, unknown>): string | undefined {
  const issuer = payload.issuer;
  if (typeof issuer === 'string') return issuer;
  const id = (issuer as { id?: unknown } | undefined)?.id;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Sign a credential payload under the DID its own `issuer` names, as the
 * real RI v0.7.3 does: without one, or with a DID that is not the tenant's
 * or cannot issue yet, it refuses with the real RI's codes. Returns a
 * compact JWS. Real crypto — the public key JWK in the DID record verifies
 * this signature. Like the real RI, the signed credential gets a
 * `credentialStatus` entry on the issuer's revocation list.
 */
export async function issueCredential(
  store: MockRiStore,
  tenantId: string,
  req: IssueCredentialRequest,
): Promise<IssuedCredentialRecord> {
  if (typeof req.credentialType !== 'string' || !req.credentialType.trim()) {
    throw new IssueRefusedError('credentialType: is required');
  }
  if (typeof req.version !== 'string' || !req.version.trim()) {
    throw new IssueRefusedError('version: is required');
  }
  if ('credentialStatus' in req.credentialPayload) {
    throw new IssueRefusedError(
      "credentialPayload.credentialStatus: The reference implementation mints and manages the credential's status entries; remove credentialStatus from the payload.",
      'CREDENTIAL_STATUS_NOT_ACCEPTED',
    );
  }
  // Like the real RI: the payload's own issuer, and nothing else, says who signs.
  const wanted = payloadIssuer(req.credentialPayload);
  if (!wanted) throw new IssueRefusedError('credentialPayload.issuer.id is required', 'ISSUER_DID_REQUIRED');
  const didRecord = [...store.dids.values()].find((d) => d.did === wanted && d.tenantId === tenantId);
  if (!didRecord) {
    throw new IssueRefusedError(
      `Issuer DID "${wanted}" is not registered to your tenant. You can only issue credentials with a DID that belongs to your tenant or the system default DID.`,
      'ISSUER_DID_NOT_REGISTERED',
    );
  }
  if (didRecord.status !== 'ACTIVE' && didRecord.status !== 'VERIFIED') {
    throw new IssueRefusedError(
      `Issuer DID "${wanted}" has status ${didRecord.status} and cannot issue credentials. A DID can issue only when its status is ACTIVE or VERIFIED. For a self-managed DID, host its DID document and verify the DID with POST /api/v1/dids/{id}/verify.`,
      'ISSUER_DID_NOT_ISSUABLE',
    );
  }

  const privateJwk = store.privateKeys.get(didRecord.id);
  if (!privateJwk) throw new Error('private key missing for DID (mock state corrupted)');
  const privateKey = await importJWK(privateJwk, 'EdDSA');

  let list = store.statusLists.get(didRecord.did);
  if (!list) store.statusLists.set(didRecord.did, (list = { list: store.statusLists.size + 1, next: 0 }));
  const statusList = { url: `${STATUS_LIST_BASE}/${list.list}`, index: list.next++ };
  const signedPayload = {
    ...req.credentialPayload,
    credentialStatus: {
      id: `${statusList.url}#${statusList.index}`,
      type: 'BitstringStatusListEntry',
      statusPurpose: 'revocation',
      statusListIndex: statusList.index,
      statusListCredential: statusList.url,
    },
  };

  // Like the real RI's signer: only the credential, no JWT claims of its own.
  const jws = await new SignJWT(signedPayload)
    .setProtectedHeader({ alg: 'EdDSA', kid: `${didRecord.did}#${didRecord.keyId}-JsonWebKey-key-0`, cty: 'vc', typ: 'vc+jwt' })
    .sign(privateKey);

  const record: IssuedCredentialRecord = {
    id: randomUUID(),
    tenantId,
    issuerDid: didRecord.did,
    jws,
    credentialPayload: req.credentialPayload,
    coreCredentialType: coreTypeFor(req),
    statusList,
    createdAt: new Date().toISOString(),
  };
  if (req.credentialType !== undefined) record.credentialType = req.credentialType;
  if (req.version !== undefined) record.version = req.version;
  store.credentials.set(record.id, record);
  return record;
}

/** Checks a credential the way the RI's public verify endpoint does: signature, then revocation. */
export async function verifyCredential(
  store: MockRiStore,
  record: IssuedCredentialRecord,
): Promise<{ verified: boolean; error?: { type: string; message: string } }> {
  const did = [...store.dids.values()].find((d) => d.did === record.issuerDid);
  if (!did?.publicKeyJwk) {
    return { verified: false, error: { type: 'integrity', message: 'Could not resolve DID or find verification methods' } };
  }
  try {
    await compactVerify(record.jws, await importJWK(did.publicKeyJwk as JWK, 'EdDSA'));
  } catch {
    return { verified: false, error: { type: 'integrity', message: 'Invalid signature' } };
  }
  return record.revoked
    ? { verified: false, error: { type: 'status', message: 'revoked: The credential was revoked by the issuer' } }
    : { verified: true };
}

/**
 * Synthesizes a library record for a mock-issued credential. Mock always
 * emits a "verified" record (the JWS was just created locally) in the
 * unencrypted shape — matches the ta-dash always-unencrypted policy.
 *
 * `storageBaseUrl` is the mock's own base (e.g. "http://localhost:4100")
 * so the returned `storageUri` points back at this instance.
 */
export function toLibraryRecord(
  record: IssuedCredentialRecord,
  storageBaseUrl: string,
): LibraryRecord {
  const payload = record.credentialPayload as Record<string, unknown>;
  const credentialSubject = (payload.credentialSubject ?? {}) as Record<string, unknown>;
  const issuer = (payload.issuer ?? {}) as Record<string, unknown>;

  const envelope = {
    '@context': ['https://www.w3.org/ns/credentials/v2'],
    type: 'EnvelopedVerifiableCredential',
    id: `data:application/vc+jwt,${record.jws}`,
  };
  const envelopeBytes = Buffer.from(JSON.stringify(envelope), 'utf8');
  const hash = createHash('sha256').update(envelopeBytes).digest();
  // Multibase base64 (SHA-2-256 multihash). Matches the real RI's shape.
  const multihash = Buffer.concat([Buffer.from([0x12, 0x20]), hash]);
  const digestMultibase = 'z' + multihash.toString('base64');

  const base = storageBaseUrl.replace(/\/$/, '');
  return {
    id: record.id,
    origin: 'native',
    credential: {
      name: (payload.name as string | undefined) ?? null,
      credentialType: record.coreCredentialType,
      issuerName: (issuer.name as string | undefined) ?? null,
      issuerDid: record.issuerDid,
      subjectName: (credentialSubject.name as string | undefined) ?? null,
      subjectId: (credentialSubject.id as string | undefined) ?? null,
      validFrom: (payload.validFrom as string | undefined) ?? null,
      validUntil: (payload.validUntil as string | undefined) ?? null,
    },
    tags: [],
    tagVersion: 1,
    annotations: null,
    encrypted: false,
    hasKey: false,
    storageUri: `${base}/__mock-storage/${record.id}.json`,
    decryptionKey: null,
    digestMultibase,
    sourceUrl: null,
    sourceDigest: null,
    resolverUri: null,
    facilityId: null,
    productId: null,
    organisationId: null,
    lifecycle: 'unknown',
    currencyStatus: 'current',
    detailsStatus: 'EXTRACTED',
    detailsError: null,
    capabilities: { taggable: true, deletable: true, verifiable: true, annotatable: false, statusManageable: true },
    issuedAt: record.createdAt,
    createdAt: record.createdAt,
    updatedAt: record.createdAt,
    verification: {
      generation: 1,
      state: 'complete',
      summary: 'verified',
      checks: {
        proof: 'pass',
        retrieval: 'not_run',
        decryption: 'not_run',
        digest: 'not_run',
        status: 'not_run',
        temporal: 'not_run',
        schemaConformance: 'not_run',
      },
      requestedAt: record.createdAt,
      completedAt: record.createdAt,
    },
    status: {
      capture: 'CAPTURED',
      statusCaptureError: null,
      entries: [
        {
          entryId: `${record.id}-revocation`,
          statusPurpose: 'revocation',
          statusListCredential: record.statusList.url,
          statusListIndex: String(record.statusList.index),
          value: null,
          pending: null,
          version: 1,
          observedAt: null,
          valueChangedAt: null,
        },
      ],
    },
    warnings: [],
  };
}

/** Builds the EnvelopedVerifiableCredential body the storage URI serves. */
export function toStorageArtifact(record: IssuedCredentialRecord): {
  '@context': string[];
  type: 'EnvelopedVerifiableCredential';
  id: string;
} {
  return {
    '@context': ['https://www.w3.org/ns/credentials/v2'],
    type: 'EnvelopedVerifiableCredential',
    id: `data:application/vc+jwt,${record.jws}`,
  };
}
