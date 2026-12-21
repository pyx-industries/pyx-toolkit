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
 * templates are copies from `packages/credential-form` in pyx-toolkit #13 (the
 * DCC template from #51, where its ID is labelled "ID", not "Certificate ID"). The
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
import dcrSchema from './schema/untp-dcr-0.8.0-draft.json' with { type: 'json' };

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

/** A display template a kind signs with, or signed with before. */
export interface KindTemplate {
  /** Where it's served, relative to the app's public address. */
  path: string;
  /** SHA-256 multihash of the file, base58btc (`z...`). */
  digest: string;
  /** Its name in `renderMethod`. */
  name: string;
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
  /** Set when the schema is a draft that can still change, saying so in words. */
  draft?: string;
  /** The UNTP JSON Schema a payload of this kind has to meet. */
  schema: object;
  /** Where the display template is served, relative to the app's public address. */
  templatePath: string;
  /** SHA-256 multihash of the template, base58btc (`z...`), as the RI's viewer compares it. */
  templateDigest: string;
  /** The template's name in `renderMethod`. */
  templateName: string;
  /**
   * Templates this kind signed with before, oldest first. Credentials already
   * issued name one of them and carry its fingerprint, so an app keeps hosting
   * every one, byte for byte, next to the current template.
   */
  earlierTemplates?: readonly KindTemplate[];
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

/**
 * Where the app serves the DPP display template v2 (`assets/render-templates/untp-dpp-v2.html`,
 * from `@pyx-industries/credential-form`): as v1, with quantities in short units ("500 kg", not "500 KGM").
 */
export const DPP_V2_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dpp-v2.html';

/** SHA-256 multihash of untp-dpp-v2.html in base58btc. A test fails, with the new value, if the file changes. */
export const DPP_V2_TEMPLATE_DIGEST = 'zQmSodieJhAxBkGARfDC2AUVPkmYYPriJWgUxTjCFQcX51F';

export const DPP_KIND: CredentialKind = {
  key: 'dpp',
  credentialType: 'DigitalProductPassport',
  version: '0.7.0',
  title: 'Digital Product Passport',
  schema: dppSchema,
  templatePath: DPP_V2_TEMPLATE_URL_PATH,
  templateDigest: DPP_V2_TEMPLATE_DIGEST,
  templateName: 'Pyx DPP v2',
  earlierTemplates: [{ path: DPP_V1_TEMPLATE_URL_PATH, digest: DPP_V1_TEMPLATE_DIGEST, name: 'Pyx DPP v1' }],
};

/** Where the app serves the DCC display template (`assets/render-templates/untp-dcc-v1.html`). */
export const DCC_V1_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dcc-v1.html';

/** SHA-256 multihash of untp-dcc-v1.html in base58btc. A test fails, with the new value, if the file changes. */
export const DCC_V1_TEMPLATE_DIGEST = 'zQmTtMYXgwMjXw2pGZcPn22jHoXSysayqsxDLDYWoWoqvWP';

/**
 * Where the app serves the DCC display template v2 (`assets/render-templates/untp-dcc-v2.html`,
 * from `@pyx-industries/credential-form`): as v1, with quantities in short units ("500 kg", not "500 KGM").
 */
export const DCC_V2_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dcc-v2.html';

/** SHA-256 multihash of untp-dcc-v2.html in base58btc. A test fails, with the new value, if the file changes. */
export const DCC_V2_TEMPLATE_DIGEST = 'zQmQWS1GY8Rnb2mcyf4SoARRyiUgZkzTtvDytJdcaoz3UAr';

/**
 * A member can only declare conformity themselves. UNTP allows a DCC as a
 * first-party declaration (`attestationType: declaration`, `assessorLevel:
 * self`), and that's the only kind a member's own DID can honestly sign: a
 * certificate or a test report has to come from the body that did the
 * assessing, under that body's DID. For the same reason a declaration can't
 * claim anyone's backing: `assessmentLevel` is `no-endorsement`, and it has no
 * `authorisation`, `conformityCertificate`, `trustmark` or assessor's
 * confirmation (`idVerifiedByCAB`). It's issued to the member themselves:
 * `issuedToParty` has the issuer's DID and the issuer's name and nothing else
 * (no registration number, scheme or description), since nothing here can
 * check those. An organisation it assesses (`assessedOrganisation`) has to be
 * the member in the same way, so a member can't declare that someone else
 * does or doesn't conform.
 * The issuer's DID and name are the ones the server put into the payload
 * (`issueCredential` builds `issuer` from the member), never ones the caller
 * sent. These are at least the limits of the self-declaration form in
 * `@pyx-industries/credential-form` (pyx-toolkit #51), so the server is never
 * looser than the form. Products and facilities it assesses aren't tied to
 * the member here; that's left to the app.
 * The schema leaves the subject and each assessment open to other keys, and
 * the template's "All details" box prints them all, so a member's DCC may
 * only use the keys the schema lists there. Otherwise another party could
 * ride along under a key UNTP doesn't have, such as `assessedOrganization`.
 * For the same reason a `type` is the schema's own one-word list, or left out.
 * That holds all the way down: every object the DCC schema defines inside the
 * subject takes only the keys the schema lists for it, and its `type` is the
 * schema's own (see `dccShapeProblems`). The two objects the schema leaves
 * open on purpose further down, a product's and a facility's verification
 * wrapper, stay open: whether a member may add to those is an open question.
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
  if (subject.conformityCertificate !== undefined) {
    problems.push(`/credentialSubject/conformityCertificate must be left out: a member's own declaration isn't a certificate`);
  }
  const assessments = Array.isArray(subject.conformityAssessment) ? subject.conformityAssessment : [];
  assessments.forEach((assessment, i) => {
    for (const part of ['assessedProduct', 'assessedFacility'] as const) {
      const list = (assessment as Record<string, unknown> | null)?.[part];
      (Array.isArray(list) ? list : []).forEach((item, j) => {
        if ((item as Record<string, unknown> | null)?.idVerifiedByCAB !== undefined) {
          problems.push(
            `/credentialSubject/conformityAssessment/${i}/${part}/${j}/idVerifiedByCAB must be left out: only an assessor can confirm what it looked at`,
          );
        }
      });
    }
  });
  problems.push(...dccShapeProblems('/credentialSubject', subject, DCC_SUBJECT_SCHEMA));
  const issuer = (payload.issuer ?? {}) as { id?: unknown; name?: unknown };
  problems.push(
    ...memberPartyProblems('/credentialSubject/issuedToParty', subject.issuedToParty ?? {}, issuer, 'a member can only declare for themselves'),
  );
  assessments.forEach((assessment, i) => {
    const org = (assessment as Record<string, unknown> | null)?.assessedOrganisation;
    if (org === undefined) return;
    problems.push(
      ...memberPartyProblems(
        `/credentialSubject/conformityAssessment/${i}/assessedOrganisation`,
        org,
        issuer,
        "a member can only declare their own organisation's conformity",
      ),
    );
  });
  return problems;
}

/**
 * Problems with a party in a member's DCC that has to be the member: it is the
 * issuer by DID and by name, and says nothing else about itself (no
 * registration number, scheme, description or other fields), because nothing
 * here can check those and they'd show on the credential as the member's.
 */
function memberPartyProblems(
  at: string,
  party: unknown,
  issuer: { id?: unknown; name?: unknown },
  why: string,
): string[] {
  const p = (party ?? {}) as Record<string, unknown>;
  const problems: string[] = [];
  if (issuer.id === undefined || p.id !== issuer.id) problems.push(`${at}/id must be the issuer's own DID: ${why}`);
  if (issuer.name === undefined || p.name !== issuer.name) problems.push(`${at}/name must be the issuer's own name: ${why}`);
  if (typeof party === 'object' && party !== null && !Array.isArray(party)) {
    for (const key of Object.keys(p)) {
      if (!['type', 'id', 'name'].includes(key)) {
        problems.push(`${at}/${key} must be left out: nothing here can check it, and it would show as the member's own`);
      }
    }
  }
  problems.push(...exactTypeProblems(at, party, 'Party'));
  return problems;
}

/** The part of a JSON Schema the DCC walk needs. */
interface SchemaNode {
  $ref?: string;
  properties?: Record<string, SchemaNode>;
  additionalProperties?: unknown;
  items?: SchemaNode;
  default?: unknown;
}

const DCC_DEFS = (dccSchema as { $defs?: Record<string, SchemaNode> }).$defs ?? {};
const DCC_SUBJECT_SCHEMA = (dccSchema as { properties: Record<string, SchemaNode> }).properties.credentialSubject!;

/** Follows a `#/$defs/...` reference to the definition, with its name. */
function resolve(node: SchemaNode): { node: SchemaNode; def?: string } {
  if (!node.$ref) return { node };
  const def = node.$ref.replace('#/$defs/', '');
  return { node: DCC_DEFS[def] ?? {}, def };
}

/**
 * Objects the DCC schema marks `additionalProperties: true` but that a
 * member's DCC still closes: the subject and each assessment, whose extra keys
 * the template prints as the member's own. The other objects marked open on
 * purpose (a product's or facility's verification wrapper, an endorsement)
 * stay open.
 */
const CLOSED_THOUGH_OPEN = new Set(['ConformityAttestation', 'ConformityAssessment']);

/** Parties a member's DCC has to fill with the member; `memberPartyProblems` checks those more strictly. */
const MEMBER_PARTIES = new Set(['ConformityAttestation.issuedToParty', 'ConformityAssessment.assessedOrganisation']);

/**
 * What a member's DCC has that its schema doesn't, all the way down. Each
 * object the schema defines takes only the keys the schema lists for it
 * (unless the schema leaves it open on purpose), and its `type` is exactly the
 * schema's default. Read from the schema file, so a new UNTP field is allowed
 * when the schema is updated. Values the schema itself refuses are left to
 * the schema check.
 */
export function dccShapeProblems(at: string, value: unknown, schemaNode: SchemaNode, owner?: string): string[] {
  const { node, def } = resolve(schemaNode);
  if (Array.isArray(value)) {
    return node.items ? value.flatMap((item, i) => dccShapeProblems(`${at}/${i}`, item, node.items!, owner)) : [];
  }
  if (typeof value !== 'object' || value === null || !node.properties) return [];
  const name = def ?? owner ?? '';
  const obj = value as Record<string, unknown>;
  const problems: string[] = [];
  const open = node.additionalProperties === true && !CLOSED_THOUGH_OPEN.has(name);
  for (const key of Object.keys(obj)) {
    const child = Object.hasOwn(node.properties, key) ? node.properties[key] : undefined;
    if (!child) {
      if (!open) problems.push(`${at}/${key} must be left out: UNTP's DCC has no such field here, and it would be signed as the member's own`);
      continue;
    }
    if (key === 'type') {
      const want = child.default;
      if (Array.isArray(want) && want.length === 1 && typeof want[0] === 'string') problems.push(...exactTypeProblems(at, obj, want[0]));
      continue;
    }
    if (MEMBER_PARTIES.has(`${name}.${key}`)) continue;
    problems.push(...dccShapeProblems(`${at}/${key}`, obj[key], child, `${name}.${key}`));
  }
  return problems;
}

/** A `type` with anything besides the schema's one name, in a member's DCC. Left out is fine. */
function exactTypeProblems(at: string, obj: unknown, name: string): string[] {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return [];
  const type = (obj as Record<string, unknown>).type;
  if (type === undefined) return [];
  if (Array.isArray(type) && type.length === 1 && type[0] === name) return [];
  return [`${at}/type must be ["${name}"]: anything more would be signed as the member's own`];
}

export const DCC_KIND: CredentialKind = {
  key: 'dcc',
  credentialType: 'DigitalConformityCredential',
  version: '0.7.0',
  title: 'Digital Conformity Credential',
  schema: dccSchema,
  templatePath: DCC_V2_TEMPLATE_URL_PATH,
  templateDigest: DCC_V2_TEMPLATE_DIGEST,
  templateName: 'Pyx DCC v2',
  earlierTemplates: [{ path: DCC_V1_TEMPLATE_URL_PATH, digest: DCC_V1_TEMPLATE_DIGEST, name: 'Pyx DCC v1' }],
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
 * Where the app serves the DTE display template v2 (`assets/render-templates/untp-dte-v2.html`,
 * from `@pyx-industries/credential-form`): as v1, with quantities in short units ("500 kg", not "500 KGM").
 */
export const DTE_V2_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dte-v2.html';

/** SHA-256 multihash of untp-dte-v2.html in base58btc. A test fails, with the new value, if the file changes. */
export const DTE_V2_TEMPLATE_DIGEST = 'zQmNgbY74Aqx6mArS4XjwGBSicJFxEqTUSaXtnNrqzyf7hW';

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
  templatePath: DTE_V2_TEMPLATE_URL_PATH,
  templateDigest: DTE_V2_TEMPLATE_DIGEST,
  templateName: 'Pyx DTE v2',
  earlierTemplates: [{ path: DTE_V1_TEMPLATE_URL_PATH, digest: DTE_V1_TEMPLATE_DIGEST, name: 'Pyx DTE v1' }],
  rules: (payload) =>
    Array.isArray(payload.credentialSubject) && payload.credentialSubject.length > 0
      ? []
      : ['/credentialSubject must hold at least one event'],
};

/** Where the app serves the DCR display template (`assets/render-templates/untp-dcr-v1.html`). */
export const DCR_V1_TEMPLATE_URL_PATH = '/.well-known/render-templates/untp-dcr-v1.html';

/** SHA-256 multihash of untp-dcr-v1.html in base58btc. A test fails, with the new value, if the file changes. */
export const DCR_V1_TEMPLATE_DIGEST = 'zQmWmkhfYRdtFCwu9zL4hiwnwVXLrv58tHvepECqEmT8LAL';

/**
 * A Digital Corporate Record: an organisation says who it is (its name, its
 * number on a business register, where it's registered). UNTP 0.7.0 has no
 * DCR. The schema is the UNTP 1.0 working draft, which UNTP keeps in its
 * `v0.8.0` folder (spec-untp `artefacts/schema/v0.8.0/dcr/DigitalCorporateRecord.json`,
 * copied byte for byte from `@pyx-industries/credential-form` in pyx-toolkit #51)
 * and calls "a working draft pending working group review". A DCR signed now
 * may not match the 1.0 that gets released.
 */
/**
 * A member's DCR can only be about the member themselves. A DCR is normally a
 * register's statement about an organisation, so signed under a member's DID
 * it must not say anything a register would: the subject is the member
 * (`credentialSubject.id` is the issuer's DID), and there's no
 * `recognitionScope`, `immediateParent`, `ultimateParent` or
 * `subsidiaryRecords`. The issuer's DID is the one the server put into the
 * payload (`issueCredential` builds `issuer` from the member's own DID), never
 * one the caller sent.
 */
export function dcrOwnRecordRules(payload: Record<string, unknown>): string[] {
  const subject = (payload.credentialSubject ?? {}) as Record<string, unknown>;
  const problems: string[] = [];
  const issuerId = (payload.issuer as { id?: unknown } | undefined)?.id;
  if (issuerId === undefined || subject.id !== issuerId) {
    problems.push(`/credentialSubject/id must be the issuer's own DID: a member can only describe themselves`);
  }
  for (const key of ['recognitionScope', 'immediateParent', 'ultimateParent', 'subsidiaryRecords']) {
    if (subject[key] !== undefined) {
      problems.push(`/credentialSubject/${key} must be left out: only a register can state that`);
    }
  }
  return problems;
}

export const DCR_KIND: CredentialKind = {
  key: 'dcr',
  credentialType: 'DigitalCorporateRecord',
  version: '0.8.0',
  title: 'Digital Corporate Record (draft)',
  draft: 'Built on the UNTP 1.0 working draft of the DCR schema. It can change before UNTP 1.0 is released.',
  schema: dcrSchema,
  templatePath: DCR_V1_TEMPLATE_URL_PATH,
  templateDigest: DCR_V1_TEMPLATE_DIGEST,
  templateName: 'Pyx DCR v1 (draft)',
  rules: dcrOwnRecordRules,
};

/** Every kind this package knows, by key. */
export const CREDENTIAL_KINDS: Readonly<Record<string, CredentialKind>> = Object.freeze({
  dfr: DFR_KIND,
  dpp: DPP_KIND,
  dcc: DCC_KIND,
  dia: DIA_KIND,
  dte: DTE_KIND,
  dcr: DCR_KIND,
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

/**
 * Every template a kind's credentials can name: the current one first, then
 * the earlier ones. An app serves each of these, byte for byte, at its path.
 */
export function kindTemplates(kind: CredentialKind): KindTemplate[] {
  return [{ path: kind.templatePath, digest: kind.templateDigest, name: kind.templateName }, ...(kind.earlierTemplates ?? [])];
}

/** Checks a payload against this kind's schema. Non-throwing. */
export function validateCredential(kind: CredentialKind, payload: unknown): SchemaValidationResult {
  return validateAgainst(kind.schema, payload);
}
