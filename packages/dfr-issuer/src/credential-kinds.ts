/**
 * Credential kinds: what differs from one UNTP credential type to the next.
 *
 * Minting the issuer's DID, signing through the RI, keeping a row so a retry
 * finishes the same credential, and checking it again when it's viewed are
 * the same for every type. A kind says the rest: the name the RI expects,
 * the UNTP version, the schema the payload has to meet and the display
 * template the credential points to.
 *
 * The DFR is one kind among others here, but it keeps its own entry points
 * (`issueDfr`, `loadAndVerifyDfr`) and its own table, so nothing changes for
 * the apps that issue DFRs today.
 *
 * The DPP schema (UNTP 0.7.0, CC BY 4.0) and its display template come from
 * `packages/credential-form` in pyx-toolkit #13.
 */

import { validateAgainst, type SchemaValidationResult } from './schema-validate.js';
import { DFR_V2_TEMPLATE_DIGEST, DFR_V2_TEMPLATE_URL_PATH } from './render-template.js';
import dfrSchema from './schema/untp-dfr-0.7.0.json' with { type: 'json' };
import dppSchema from './schema/untp-dpp-0.7.0.json' with { type: 'json' };

/** A UNTP 0.7.0 RenderTemplate2024 entry, as it goes into `renderMethod[]`. */
export interface RenderMethod {
  type: ['RenderTemplate2024'];
  name: string;
  url: string;
  digestMultibase: string;
  mediaType: 'text/html';
}

export interface CredentialKind {
  /** Short name, as used in addresses: `dfr`, `dpp`. */
  key: string;
  /** UNTP's name for the type. The RI asks for it when signing, and it is the first entry of the payload's `type`. */
  credentialType: string;
  /** The UNTP version the schema is from. */
  version: string;
  /** For people: "Digital Product Passport". */
  title: string;
  /** The UNTP JSON Schema a payload of this kind has to meet. */
  schema: object;
  /** Where the display template is served, relative to the app's public address. */
  templatePath: string;
  /** SHA-256 multihash of the template, base58btc (`z...`), as the RI's viewer compares it. */
  templateDigest: string;
  /** The template's name in `renderMethod`. */
  templateName: string;
}

export const DFR_KIND: CredentialKind = {
  key: 'dfr',
  credentialType: 'DigitalFacilityRecord',
  version: '0.7.0',
  title: 'Digital Facility Record',
  schema: dfrSchema,
  templatePath: DFR_V2_TEMPLATE_URL_PATH,
  templateDigest: DFR_V2_TEMPLATE_DIGEST,
  templateName: 'Pyx DFR v2',
};

/** Where the app serves the DPP display template (`assets/render-templates/untp-dpp-v1.html`). */
export const DPP_V1_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dpp-v1.html';

/** SHA-256 multihash of untp-dpp-v1.html in base58btc. A test fails, with the new value, if the file changes. */
export const DPP_V1_TEMPLATE_DIGEST = 'zQmSuMjUZF1Y2smWC7fYFtMH8YRqPqGHiSaBcJ8tEK7zztm';

export const DPP_KIND: CredentialKind = {
  key: 'dpp',
  credentialType: 'DigitalProductPassport',
  version: '0.7.0',
  title: 'Digital Product Passport',
  schema: dppSchema,
  templatePath: DPP_V1_TEMPLATE_URL_PATH,
  templateDigest: DPP_V1_TEMPLATE_DIGEST,
  templateName: 'Pyx DPP v1',
};

/** Every kind this package knows, by key. */
export const CREDENTIAL_KINDS: Readonly<Record<string, CredentialKind>> = Object.freeze({
  dfr: DFR_KIND,
  dpp: DPP_KIND,
});

/** The kind for a key such as `dpp`, or null when there's none. */
export function credentialKind(key: string): CredentialKind | null {
  return Object.hasOwn(CREDENTIAL_KINDS, key) ? CREDENTIAL_KINDS[key]! : null;
}

/** The `renderMethod[]` entry for a credential of this kind. */
export function renderMethodFor(kind: CredentialKind, appPublicUrl: string): RenderMethod {
  const base = appPublicUrl.replace(/\/$/, '');
  return {
    type: ['RenderTemplate2024'],
    name: kind.templateName,
    url: `${base}${kind.templatePath}`,
    digestMultibase: kind.templateDigest,
    mediaType: 'text/html',
  };
}

/** Checks a payload against this kind's schema. Non-throwing. */
export function validateCredential(kind: CredentialKind, payload: unknown): SchemaValidationResult {
  return validateAgainst(kind.schema, payload);
}
