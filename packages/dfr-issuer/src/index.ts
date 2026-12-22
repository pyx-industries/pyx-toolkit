/**
 * @pyx-industries/dfr-issuer — UNTP Digital Facility Record issuer.
 *
 * Primary exports grouped by responsibility. Consumers typically use:
 *   - `issueDfr` + `DfrInput` to issue a DFR
 *   - `loadAndVerifyDfr` to load + trust-check a stored DFR
 *   - `ensureCommunityDid` + `buildDidDocument` for the per-user DID flow
 *   - `aliasFor` when constructing DID aliases for the UNTP RI
 *   - `validateDfr070` to validate a payload against the vendored v0.7.0 schema
 *   - `buildDfrRenderMethod` / `DFR_V1_TEMPLATE_URL_PATH` /
 *     `DFR_V1_TEMPLATE_DIGEST` for the UNTP 0.7.0 RenderTemplate2024 contract
 */

// User-DID lifecycle (ADR-001 D1/D2/D3)
export {
  aliasFor,
  buildDidDocument,
  ensureCommunityDid,
  DidOfAnotherMemberError,
  UsernameRequiredError,
  RiUnavailableError,
} from './user-did.js';
export type { DfrIssuerConfig, DidDocument } from './user-did.js';

// Issuance
export {
  issueDfr,
  FacilityNameRequiredError,
  CredentialNameRequiredError,
} from './issue-dfr.js';
export type { IssueDfrDeps, IssueDfrResult } from './issue-dfr.js';

// Verification
export { loadAndVerifyDfr } from './verify-dfr.js';
export type { VerifiedDfr, TrustState } from './verify-dfr.js';

// Payload construction
export { buildDfrPayload } from './build-dfr-payload.js';
export type { DfrInput, DfrPayload, Classification } from './build-dfr-payload.js';

// Render method (UNTP 0.7.0 RenderTemplate2024)
export {
  DFR_V1_TEMPLATE_URL_PATH,
  DFR_V2_TEMPLATE_URL_PATH,
  DFR_V1_TEMPLATE_DIGEST,
  DFR_V2_TEMPLATE_DIGEST,
  buildDfrRenderMethod,
  renderTemplate,
  escapeHtml,
} from './render-template.js';
export type { DfrRenderFields } from './render-template.js';

// Render fields (project a signed DFR VC into template-ready fields)
export { renderFieldsFromVc } from './render-fields.js';

// Schema validation
export { validateDfr070 } from './schema-validate.js';
export type { SchemaValidationResult } from './schema-validate.js';

// Credential kinds: issuing and verifying other UNTP types (DPP, DCC, DIA, DTE, and the DCR on the UNTP 1.0 draft) the
// same way as the DFR. DFRs keep the entry points above.
export {
  CREDENTIAL_KINDS,
  DFR_KIND,
  DPP_KIND,
  DPP_V1_TEMPLATE_URL_PATH,
  DPP_V1_TEMPLATE_DIGEST,
  DPP_V2_TEMPLATE_URL_PATH,
  DPP_V2_TEMPLATE_DIGEST,
  DCC_KIND,
  DCC_V1_TEMPLATE_URL_PATH,
  DCC_V1_TEMPLATE_DIGEST,
  DCC_V2_TEMPLATE_URL_PATH,
  DCC_V2_TEMPLATE_DIGEST,
  dccSelfDeclarationRules,
  DIA_KIND,
  DIA_V1_TEMPLATE_URL_PATH,
  DIA_V1_TEMPLATE_DIGEST,
  DTE_KIND,
  DTE_V1_TEMPLATE_URL_PATH,
  DTE_V1_TEMPLATE_DIGEST,
  DTE_V2_TEMPLATE_URL_PATH,
  DTE_V2_TEMPLATE_DIGEST,
  DCR_KIND,
  DCR_V1_TEMPLATE_URL_PATH,
  DCR_V1_TEMPLATE_DIGEST,
  dcrOwnRecordRules,
  credentialKind,
  renderMethodFor,
  kindTemplates,
  validateCredential,
} from './credential-kinds.js';
export type { CredentialKind, CredentialSubject, KindTemplate, RenderMethod } from './credential-kinds.js';
export {
  issueCredential,
  buildCredentialPayload,
  CredentialSchemaError,
  CredentialRuleError,
  CredentialRefusedError,
  UseIssueDfrError,
} from './issue-credential.js';
export type { IssueCredentialDeps, IssueCredentialResult, CredentialSchemaRef } from './issue-credential.js';
export { loadAndVerifyCredential } from './verify-credential.js';
export type { VerifiedCredential } from './verify-credential.js';
export { validateAgainst } from './schema-validate.js';
