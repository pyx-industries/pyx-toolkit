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
 * The DPP, DCC, DIA and DTE schemas (UNTP 0.7.0, CC BY 4.0) and their display
 * templates are copies from `packages/credential-form` in pyx-toolkit #13. The
 * schemas match the RI's own (tests-untp `untp-utils/artefacts/schema/untp/0.7.0`)
 * except for two `example` strings.
 */

import { validateAgainst, type SchemaValidationResult } from './schema-validate.js';
import { DFR_V2_TEMPLATE_DIGEST, DFR_V2_TEMPLATE_URL_PATH } from './render-template.js';
import dfrSchema from './schema/untp-dfr-0.7.0.json' with { type: 'json' };
import dppSchema from './schema/untp-dpp-0.7.0.json' with { type: 'json' };
import dccSchema from './schema/untp-dcc-0.7.0.json' with { type: 'json' };
import diaSchema from './schema/untp-dia-0.7.0.json' with { type: 'json' };
import dteSchema from './schema/untp-dte-0.7.0.json' with { type: 'json' };

/** A credential's subject: one object, or (for a DTE) a list of events. */
export type CredentialSubject = Record<string, unknown> | Array<Record<string, unknown>>;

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
  /** What the stored row calls the subject. Default: its `name` (the first one's, for a list). */
  subjectName?: (subject: CredentialSubject) => string | null;
  /**
   * Rules of our own on top of the schema, checked before anything is signed.
   * Each problem comes back as a sentence; none means the payload may be signed.
   */
  rules?: (payload: Record<string, unknown>) => string[];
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

/** Where the app serves the DCC display template (`assets/render-templates/untp-dcc-v1.html`). */
export const DCC_V1_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dcc-v1.html';

/** SHA-256 multihash of untp-dcc-v1.html in base58btc. A test fails, with the new value, if the file changes. */
export const DCC_V1_TEMPLATE_DIGEST = 'zQmdYFKFgBqymgQQ9RYjKpJEZkJEavztwDTH3GVppLPLnuP';

/**
 * A member can only declare conformity themselves. UNTP allows a DCC as a
 * first-party declaration (`attestationType: declaration`, `assessorLevel:
 * self`), and that's the only kind a member's own DID can honestly sign: a
 * certificate or a test report has to come from the body that did the
 * assessing, under that body's DID. For the same reason a declaration can't
 * claim anyone's backing: `assessmentLevel` is `no-endorsement`, and there's no
 * `authorisation` and no `trustmark` (a scheme's or certifier's badge).
 */
export function dccSelfDeclarationRules(payload: Record<string, unknown>): string[] {
  const subject = (payload.credentialSubject ?? {}) as Record<string, unknown>;
  const problems: string[] = [];
  if (subject.attestationType !== 'declaration') {
    problems.push(`/credentialSubject/attestationType must be "declaration": a member can only declare conformity themselves`);
  }
  if (subject.assessorLevel !== 'self') {
    problems.push(`/credentialSubject/assessorLevel must be "self": the member is the one making the claim`);
  }
  if (subject.assessmentLevel !== 'no-endorsement') {
    problems.push(`/credentialSubject/assessmentLevel must be "no-endorsement": nobody else backs a member's own declaration`);
  }
  if (Array.isArray(subject.authorisation) ? subject.authorisation.length > 0 : subject.authorisation !== undefined) {
    problems.push(`/credentialSubject/authorisation must be left out: a member's own declaration has no accreditation behind it`);
  }
  if (subject.trustmark !== undefined) {
    problems.push(`/credentialSubject/trustmark must be left out: a trust mark is a scheme's or a certifier's, not a member's own`);
  }
  return problems;
}

export const DCC_KIND: CredentialKind = {
  key: 'dcc',
  credentialType: 'DigitalConformityCredential',
  version: '0.7.0',
  title: 'Digital Conformity Credential',
  schema: dccSchema,
  templatePath: DCC_V1_TEMPLATE_URL_PATH,
  templateDigest: DCC_V1_TEMPLATE_DIGEST,
  templateName: 'Pyx DCC v1',
  rules: dccSelfDeclarationRules,
};

/** Where the app serves the DIA display template (`assets/render-templates/untp-dia-v1.html`). */
export const DIA_V1_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dia-v1.html';

/** SHA-256 multihash of untp-dia-v1.html in base58btc. A test fails, with the new value, if the file changes. */
export const DIA_V1_TEMPLATE_DIGEST = 'zQmY4RmoCak6zNUP2bL1rFYrCmYz4KFFNAQjXghXbr3oM8q';

/**
 * A Digital Identity Anchor: a register vouches that a DID belongs to the
 * entity it registered. UNTP has the register issue it ("MUST verify DID
 * ownership"). This package signs one when asked and checks nothing about DID
 * control. An app must not offer it to members until it has decided whether it
 * acts as a register and does that check first: keep `dia` out of the kinds the
 * app lets members pick.
 */
export const DIA_KIND: CredentialKind = {
  key: 'dia',
  credentialType: 'DigitalIdentityAnchor',
  version: '0.7.0',
  title: 'Digital Identity Anchor',
  schema: diaSchema,
  templatePath: DIA_V1_TEMPLATE_URL_PATH,
  templateDigest: DIA_V1_TEMPLATE_DIGEST,
  templateName: 'Pyx DIA v1',
  subjectName: (subject) => {
    const name = Array.isArray(subject) ? undefined : subject.registeredName;
    return typeof name === 'string' ? name.trim() || null : null;
  },
};

/** Where the app serves the DTE display template (`assets/render-templates/untp-dte-v1.html`). */
export const DTE_V1_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dte-v1.html';

/** SHA-256 multihash of untp-dte-v1.html in base58btc. A test fails, with the new value, if the file changes. */
export const DTE_V1_TEMPLATE_DIGEST = 'zQmQZBND3amjafshp87BF228sqSMcYxMyRAR8S9sqmhKk72';

/**
 * A Digital Traceability Event, UNTP 0.7.0: the subject is a list of make,
 * move or modify events. UNTP 1.0 replaces this format with GS1 EPCIS 2.0
 * events, so this kind will need a rewrite, not just a new schema, when 1.0 is
 * tagged. The schema allows an empty list; we don't sign one.
 */
export const DTE_KIND: CredentialKind = {
  key: 'dte',
  credentialType: 'DigitalTraceabilityEvent',
  version: '0.7.0',
  title: 'Digital Traceability Event',
  schema: dteSchema,
  templatePath: DTE_V1_TEMPLATE_URL_PATH,
  templateDigest: DTE_V1_TEMPLATE_DIGEST,
  templateName: 'Pyx DTE v1',
  rules: (payload) =>
    Array.isArray(payload.credentialSubject) && payload.credentialSubject.length > 0
      ? []
      : ['/credentialSubject must hold at least one event'],
};

/** Every kind this package knows, by key. */
export const CREDENTIAL_KINDS: Readonly<Record<string, CredentialKind>> = Object.freeze({
  dfr: DFR_KIND,
  dpp: DPP_KIND,
  dcc: DCC_KIND,
  dia: DIA_KIND,
  dte: DTE_KIND,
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
