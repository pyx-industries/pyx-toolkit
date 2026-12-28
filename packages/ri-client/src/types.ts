/**
 * Zod schemas for the subset of the UNTP RI's HTTP responses ta-dash reads.
 *
 * Shapes derived from the v0.7.3 reference implementation
 * (`uncefact/tests-untp @ reference-implementation-v0.7.3`). The schemas use
 * `.passthrough()` on records that carry many fields we don't consume —
 * forward-compat with later minor versions and keeps the client lenient.
 *
 * Types are *inferred* from these schemas; do not re-declare them.
 */

import { z } from 'zod';

// ── DID types ──────────────────────────────────────────────────────────

/**
 * MANAGED/SELF_MANAGED are user-created; DEFAULT is the pre-seeded system
 * DID the RI uses for test-and-development issuance. Added in v0.7.x.
 */
export const DidTypeSchema = z.enum(['MANAGED', 'SELF_MANAGED', 'DEFAULT']);
export type DidType = z.infer<typeof DidTypeSchema>;

export const DidMethodSchema = z.literal('DID_WEB');
export type DidMethod = z.infer<typeof DidMethodSchema>;

export const DidStatusSchema = z.enum([
  'ACTIVE',
  'INACTIVE',
  'UNVERIFIED',
  'VERIFIED',
  'VERIFICATION_FAILED',
]);
export type DidStatus = z.infer<typeof DidStatusSchema>;

export const Ed25519PublicJwkSchema = z.object({
  kty: z.literal('OKP'),
  crv: z.literal('Ed25519'),
  x: z.string(),
});
export type Ed25519PublicJwk = z.infer<typeof Ed25519PublicJwkSchema>;

export const RiDidRecordSchema = z
  .object({
    id: z.string(),
    tenantId: z.string().optional(),
    did: z.string(),
    type: DidTypeSchema,
    method: DidMethodSchema,
    // The real RI leaves this out.
    alias: z.string().optional(),
    keyId: z.string(),
    name: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    isDefault: z.boolean(),
    status: DidStatusSchema,
    // The real RI leaves this out too: the key is in the DID's own document.
    publicKeyJwk: Ed25519PublicJwkSchema.optional(),
    // New in v0.7.x — the VC service instance the DID's keys live on.
    serviceInstanceId: z.string().optional(),
    createdAt: z.string(),
    updatedAt: z.string().optional(),
  })
  .passthrough();
export type RiDidRecord = z.infer<typeof RiDidRecordSchema>;

// ── Issuance response ──────────────────────────────────────────────────

/** POST /api/v1/credentials — real RI v0.7.x returns only credentialId. */
export const RiIssuanceResponseSchema = z
  .object({
    credentialId: z.string(),
    warnings: z.array(z.unknown()).optional(),
  })
  .passthrough();
export type RiIssuanceResponse = z.infer<typeof RiIssuanceResponseSchema>;

// ── Library record (GET /api/v1/library/{id}) ──────────────────────────

/** One verification check's outcome. */
export const CheckOutcomeSchema = z.enum(['pass', 'fail', 'not_run']);
export type CheckOutcome = z.infer<typeof CheckOutcomeSchema>;

export const LibraryVerificationSchema = z
  .object({
    generation: z.number(),
    state: z.enum(['pending', 'complete', 'failed']),
    summary: z.string().nullable().optional(),
    checks: z
      .object({
        retrieval: CheckOutcomeSchema.optional(),
        decryption: CheckOutcomeSchema.optional(),
        digest: CheckOutcomeSchema.optional(),
        proof: CheckOutcomeSchema.optional(),
        status: CheckOutcomeSchema.optional(),
        temporal: CheckOutcomeSchema.optional(),
        schemaConformance: CheckOutcomeSchema.optional(),
      })
      .passthrough(),
    requestedAt: z.string().optional(),
    completedAt: z.string().nullable().optional(),
  })
  .passthrough();
export type LibraryVerification = z.infer<typeof LibraryVerificationSchema>;

export const LibraryStatusEntrySchema = z
  .object({
    entryId: z.string(),
    statusPurpose: z.string(),
    statusListCredential: z.string().url(),
    statusListIndex: z.string(),
    value: z.union([z.string(), z.boolean(), z.number()]).nullable(),
    observedAt: z.string().nullable().optional(),
  })
  .passthrough();
export type LibraryStatusEntry = z.infer<typeof LibraryStatusEntrySchema>;

export const LibraryStatusSchema = z
  .object({
    capture: z.string(),
    statusCaptureError: z.string().nullable().optional(),
    entries: z.array(LibraryStatusEntrySchema),
  })
  .passthrough();
export type LibraryStatus = z.infer<typeof LibraryStatusSchema>;

export const LibraryCredentialSummarySchema = z
  .object({
    name: z.string().nullable().optional(),
    // The short name, such as DFR or DPP. Null when the credential is not a UNTP core type.
    credentialType: z.string().nullable(),
    issuerName: z.string().nullable().optional(),
    issuerDid: z.string(),
    subjectName: z.string().nullable().optional(),
    subjectId: z.string().nullable().optional(),
    validFrom: z.string().nullable().optional(),
    validUntil: z.string().nullable().optional(),
  })
  .passthrough();
export type LibraryCredentialSummary = z.infer<typeof LibraryCredentialSummarySchema>;

export const RiLibraryRecordSchema = z
  .object({
    id: z.string(),
    origin: z.enum(['native', 'external']),
    credential: LibraryCredentialSummarySchema,
    encrypted: z.boolean(),
    hasKey: z.boolean(),
    storageUri: z.string().url().nullable().optional(),
    decryptionKey: z.string().nullable().optional(),
    digestMultibase: z.string().nullable().optional(),
    issuedAt: z.string().optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
    verification: LibraryVerificationSchema,
    status: LibraryStatusSchema.optional(),
    // Not in the real RI v0.7.3's answer; kept for older ones.
    revokedAt: z.string().nullable().optional(),
    warnings: z.array(z.unknown()).optional(),
  })
  .passthrough();
export type RiLibraryRecord = z.infer<typeof RiLibraryRecordSchema>;

// ── Issued-credential envelope (mock only) ─────────────────────────────

/**
 * Legacy pre-F-05f shape returned by the mock RI (full envelope inline).
 * Retained so the mock + its tests still parse; the real RI never returns
 * this shape — it returns {@link RiIssuanceResponse} + requires a library
 * fetch to get the artifact.
 */
export const RiIssuedCredentialSchema = z
  .object({
    id: z.string(),
    tenantId: z.string(),
    issuerDid: z.string(),
    jws: z.string(),
    credentialPayload: z.record(z.string(), z.unknown()),
    createdAt: z.string(),
  })
  .passthrough();
export type RiIssuedCredential = z.infer<typeof RiIssuedCredentialSchema>;
