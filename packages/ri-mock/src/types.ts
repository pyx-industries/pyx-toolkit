/**
 * Types shared between the mock RI and its tests. Mirror the real UNTP RI
 * (`tests-untp/packages/reference-implementation`) response shapes closely
 * enough that ta-dash's RI client can target either without branching.
 */

export const DID_TYPES = ['MANAGED', 'SELF_MANAGED'] as const;
export type DidType = (typeof DID_TYPES)[number];

export const DID_METHODS = ['DID_WEB'] as const;
export type DidMethod = (typeof DID_METHODS)[number];

export const DID_STATUSES = ['ACTIVE', 'INACTIVE', 'UNVERIFIED', 'VERIFIED', 'VERIFICATION_FAILED'] as const;
export type DidStatus = (typeof DID_STATUSES)[number];

/** JWK shape for an Ed25519 public key (OKP, crv=Ed25519). */
export interface Ed25519PublicJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
}

export interface DidRecord {
  id: string;
  tenantId: string;
  did: string;
  type: DidType;
  method: DidMethod;
  alias: string;
  keyId: string;
  name: string | null;
  description: string | null;
  isDefault: boolean;
  status: DidStatus;
  publicKeyJwk: Ed25519PublicJwk;
  createdAt: string;
}

export interface CreateDidRequest {
  type: DidType;
  method: DidMethod;
  alias: string;
  name?: string;
  description?: string;
  isDefault?: boolean;
  serviceInstanceId?: string;
}

/** Minimal credential payload shape — the full DFR payload is UNTP-spec. */
export interface IssueCredentialRequest {
  /** DID to sign under. If omitted, the tenant's default DID is used. */
  issuer?: { id: string };
  /** Opaque credential body. Mock does not validate the UNTP schema. */
  credentialPayload: Record<string, unknown>;
  /** Credential type — real RI requires. Mock just records it. */
  credentialType?: string;
  /** Data-model version — real RI requires. Mock just records it. */
  version?: string;
  /** Storage encryption flag (ignored by mock; always-unencrypted is simpler). */
  storageOptions?: { encrypt?: boolean };
}

export interface IssuedCredentialRecord {
  id: string;
  tenantId: string;
  issuerDid: string;
  /** Compact JWS (header.payload.signature) over the credential payload. */
  jws: string;
  credentialPayload: Record<string, unknown>;
  credentialType?: string;
  version?: string;
  /** Set by tests to see what a revoked credential looks like. */
  revoked?: boolean;
  createdAt: string;
}

/**
 * Library-record response shape matching real RI v0.7.x
 * `GET /api/v1/library/{id}`. Mock emits a synthetic "verified" record
 * pointing at an in-process storage URI.
 */
export interface LibraryRecord {
  id: string;
  origin: 'native';
  credential: {
    name: string | null;
    credentialType: string;
    issuerName: string | null;
    issuerDid: string;
    subjectName: string | null;
    subjectId: string | null;
    validFrom: string | null;
    validUntil: string | null;
  };
  encrypted: false;
  hasKey: false;
  storageUri: string;
  decryptionKey: null;
  digestMultibase: string;
  issuedAt: string;
  createdAt: string;
  updatedAt: string;
  verification: {
    generation: 1;
    state: 'complete';
    summary: 'verified';
    checks: {
      proof: 'pass';
      retrieval: 'not_run';
      decryption: 'not_run';
      digest: 'not_run';
      status: 'not_run';
      temporal: 'not_run';
      schemaConformance: 'not_run';
    };
    requestedAt: string;
    completedAt: string;
  };
  status: {
    capture: 'CAPTURED';
    statusCaptureError: null;
    entries: [];
  };
  revokedAt: string | null;
  warnings: [];
}
