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

/**
 * A DID as the mock keeps it. The real RI's answers leave out `alias` and
 * `publicKeyJwk`; the mock keeps them only for its own use and its tests.
 */
export interface DidRecord {
  id: string;
  tenantId: string;
  did: string;
  type: DidType;
  method: DidMethod;
  alias: string;
  /** Hex of the raw public key, as the real RI's signer names it. */
  keyId: string;
  name: string | null;
  description: string | null;
  isDefault: boolean;
  status: DidStatus;
  publicKeyJwk: Ed25519PublicJwk;
  createdAt: string;
  updatedAt: string;
  serviceInstanceId: string;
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
  /**
   * DID to sign under: a mock-only shortcut. The real RI reads
   * `credentialPayload.issuer` (as the mock does too when this is absent),
   * and without either uses the tenant's default DID.
   */
  issuer?: { id: string };
  /** Opaque credential body. Mock does not validate the UNTP schema. */
  credentialPayload: Record<string, unknown>;
  /**
   * The full type name, such as DigitalFacilityRecord. Required, as on the
   * real RI. The library record answers with its short name (DFR).
   */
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
  /** Compact JWS (header.payload.signature) over the credential payload with its `credentialStatus`. */
  jws: string;
  /** The payload as it was sent, without the `credentialStatus` the signed one has. */
  credentialPayload: Record<string, unknown>;
  credentialType?: string;
  version?: string;
  /** The short type name the real RI stores, such as DFR; null for a type that is not a UNTP core type. */
  coreCredentialType: CoreCredentialType | null;
  /** Where the credential sits on its issuer's revocation list. */
  statusList: { url: string; index: number };
  /** Set by tests to see what a revoked credential looks like. */
  revoked?: boolean;
  createdAt: string;
}

/**
 * The UNTP core credential types: the short name the real RI stores and
 * answers with, and the full name it takes as `credentialType` when issuing.
 */
export const CORE_CREDENTIAL_TYPES = {
  DPP: 'DigitalProductPassport',
  DCC: 'DigitalConformityCredential',
  DFR: 'DigitalFacilityRecord',
  DTE: 'DigitalTraceabilityEvent',
  DIA: 'DigitalIdentityAnchor',
} as const;
export type CoreCredentialType = keyof typeof CORE_CREDENTIAL_TYPES;

/**
 * Library-record response shape matching real RI v0.7.3
 * `GET /api/v1/library/{id}`, key for key. Mock emits a synthetic
 * "verified" record pointing at an in-process storage URI.
 */
export interface LibraryRecord {
  id: string;
  origin: 'native';
  credential: {
    name: string | null;
    /** The short name, as the real RI answers: DFR, not DigitalFacilityRecord. */
    credentialType: CoreCredentialType | null;
    issuerName: string | null;
    issuerDid: string;
    subjectName: string | null;
    subjectId: string | null;
    validFrom: string | null;
    validUntil: string | null;
  };
  tags: string[];
  tagVersion: number;
  annotations: null;
  encrypted: false;
  hasKey: false;
  storageUri: string;
  decryptionKey: null;
  digestMultibase: string;
  sourceUrl: null;
  sourceDigest: null;
  resolverUri: null;
  facilityId: null;
  productId: null;
  organisationId: null;
  lifecycle: 'unknown';
  currencyStatus: 'current';
  detailsStatus: 'EXTRACTED';
  detailsError: null;
  capabilities: {
    taggable: true;
    deletable: true;
    verifiable: true;
    annotatable: false;
    statusManageable: true;
  };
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
    entries: Array<{
      entryId: string;
      statusPurpose: 'revocation';
      statusListCredential: string;
      statusListIndex: string;
      value: null;
      pending: null;
      version: 1;
      observedAt: null;
      valueChangedAt: null;
    }>;
  };
  warnings: [];
}
