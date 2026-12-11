import type { JsonSchema, Wording } from '../model.js';

/** What makes one credential type different from another. The form and the checks are the same for all of them. */
export interface CredentialType {
  /** UNTP's name for it. A Reference Implementation asks for this when issuing. */
  credentialType: string;
  /** The UNTP version the schema is from. */
  version: string;
  title: string;
  about: string;
  schema: JsonSchema;
  wording: Wording;
  /** Its display template, in `assets/render-templates/`. Import it as `@pyx-industries/credential-form/templates/<file>`. */
  templateFile: string;
}
