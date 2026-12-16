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
