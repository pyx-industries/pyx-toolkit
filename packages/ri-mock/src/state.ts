import { createHash, randomUUID } from 'node:crypto';
import { compactVerify, generateKeyPair, exportJWK, importJWK, SignJWT, type JWK } from 'jose';
import type {
  CreateDidRequest,
  DidRecord,
  Ed25519PublicJwk,
  IssueCredentialRequest,
  IssuedCredentialRecord,
  LibraryRecord,
} from './types.js';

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
}

export function createStore(): MockRiStore {
  return {
    dids: new Map(),
    defaultDid: new Map(),
    privateKeys: new Map(),
    credentials: new Map(),
    idempotencyKeys: new Map(),
  };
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
  const keyId = `${did}#key-1`;

  const record: DidRecord = {
    id,
    tenantId,
    did,
    type: req.type,
    method: req.method,
    alias: req.alias,
    keyId,
    name: req.name ?? null,
    description: req.description ?? null,
    isDefault: req.isDefault ?? false,
    status: req.type === 'SELF_MANAGED' ? 'UNVERIFIED' : 'ACTIVE',
    publicKeyJwk,
    createdAt: new Date().toISOString(),
  };

  store.dids.set(id, record);
  store.privateKeys.set(id, privateJwk);

  // First DID for a tenant becomes the default; or if explicitly flagged.
  const hadDefault = store.defaultDid.has(tenantId);
  if (!hadDefault || record.isDefault) {
    store.defaultDid.set(tenantId, id);
    record.isDefault = true;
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

/**
 * Sign a credential payload under the tenant's default DID (or the one
 * referenced by `issuer.id`). Returns a compact JWS. Real crypto — the
 * public key JWK in the DID record verifies this signature.
 */
export async function issueCredential(
  store: MockRiStore,
  tenantId: string,
  req: IssueCredentialRequest,
): Promise<IssuedCredentialRecord> {
  let didRecord: DidRecord | null;
  if (req.issuer?.id) {
    didRecord = [...store.dids.values()].find((d) => d.did === req.issuer!.id && d.tenantId === tenantId) ?? null;
    if (!didRecord) throw new Error(`issuer DID ${req.issuer.id} not found for tenant`);
  } else {
    didRecord = getDefaultDid(store, tenantId);
    if (!didRecord) throw new Error('no default DID for tenant; mint one first');
  }

  const privateJwk = store.privateKeys.get(didRecord.id);
  if (!privateJwk) throw new Error('private key missing for DID (mock state corrupted)');

  // Import for signing via jose.
  const { importJWK } = await import('jose');
  const privateKey = await importJWK(privateJwk, 'EdDSA');

  const jws = await new SignJWT(req.credentialPayload)
    .setProtectedHeader({ alg: 'EdDSA', kid: didRecord.keyId, typ: 'vc+jwt' })
    .setIssuedAt()
    .setIssuer(didRecord.did)
    .sign(privateKey);

  const record: IssuedCredentialRecord = {
    id: randomUUID(),
    tenantId,
    issuerDid: didRecord.did,
    jws,
    credentialPayload: req.credentialPayload,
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
): Promise<{ verified: boolean; error?: { message: string } }> {
  const did = [...store.dids.values()].find((d) => d.did === record.issuerDid);
  try {
    if (!did?.publicKeyJwk) throw new Error('unknown issuer');
    await compactVerify(record.jws, await importJWK(did.publicKeyJwk as JWK, 'EdDSA'));
  } catch {
    return { verified: false, error: { message: 'Invalid signature' } };
  }
  return record.revoked ? { verified: false, error: { message: 'The credential has been revoked' } } : { verified: true };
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
      credentialType: record.credentialType ?? 'VerifiableCredential',
      issuerName: (issuer.name as string | undefined) ?? null,
      issuerDid: record.issuerDid,
      subjectName: (credentialSubject.name as string | undefined) ?? null,
      subjectId: (credentialSubject.id as string | undefined) ?? null,
      validFrom: (payload.validFrom as string | undefined) ?? null,
      validUntil: (payload.validUntil as string | undefined) ?? null,
    },
    encrypted: false,
    hasKey: false,
    storageUri: `${base}/__mock-storage/${record.id}.json`,
    decryptionKey: null,
    digestMultibase,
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
    status: { capture: 'CAPTURED', statusCaptureError: null, entries: [] },
    revokedAt: null,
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
