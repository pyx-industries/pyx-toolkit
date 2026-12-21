/** Everything that's particular to a DCC. The rest is shared. */
import type { JsonSchema, Wording } from '../model.js';
import type { CredentialType } from './credential-type.js';
import { TOPICS } from './lists.js';
import { CLAIM, IMAGE, LINK, named, PARTY_REF, PERFORMANCE, PRODUCT_REF, under } from './words.js';
import schema from './schemas/untp-dcc-0.7.0.json' with { type: 'json' };

const linkFirst = ['linkName', 'linkURL'];
const nameFirst = ['name', 'id'];
const facility = 'https://example.com/facilities/1';

/** The schema's own codes, put plainly. What each one means is from https://vocabulary.uncefact.org/untp/ (AssessorLevel, AssessmentLevel, AttestationType). */
const words = (entries: Record<string, string>) => Object.entries(entries).map(([value, label]) => ({ label, value }));
export const ATTESTATIONS = words({
  certification: 'Certificate',
  declaration: 'Declaration',
  inspection: 'Inspection report',
  testing: 'Test report',
  verification: 'Verification report',
  validation: 'Validation report',
  calibration: 'Calibration report',
});
export const ASSESSORS = words({
  '3rdParty': 'An independent third party',
  self: 'The organisation itself',
  commercial: 'A related or paid party',
  buyer: 'A buyer',
  membership: 'An industry or membership body',
  hybrid: 'An outside party, using what it was told',
  unspecified: 'Not stated',
});
export const BACKING = words({
  'authority-globalmra': 'Accreditation, under the global arrangement',
  'authority-extended-mra': 'Accreditation, plus a peer review',
  'authority-mandate': 'A government mandate',
  'authority-peer': 'A government peer review',
  'authority-benchmark': 'A benchmarking body, by UNIDO rules',
  'scheme-cab': 'The scheme, which approved the assessor',
  'scheme-self': 'The scheme, which did the assessing',
  'no-endorsement': 'Nobody, or not stated',
});

const organisation = (label: string, help: string): Wording => ({ ...PARTY_REF, '': { label, help, order: nameFirst } });

export const DCC: CredentialType = {
  credentialType: 'DigitalConformityCredential',
  version: '0.7.0',
  title: 'Digital Conformity Credential',
  about: 'Says that a product, place or organisation was checked against a set of rules, such as a certificate or a test report.',
  schema: schema as unknown as JsonSchema,
  templateFile: 'untp-dcc-v2.html',
  wording: {
    '': {
      order: [
        ...['name', 'attestationType', 'issuedToParty', 'referenceScheme', 'assessorLevel', 'assessmentLevel'],
        ...['description', 'conformityAssessment', 'referenceProfile', 'profileScore', 'authorisation', 'conformityCertificate', 'auditableEvidence', 'trustmark'],
      ],
    },
    id: { auto: 'uuid' },
    name: { label: 'Title', help: 'What the certificate or report is called.', example: 'Responsible wool certificate' },
    attestationType: { label: 'Kind', help: '', pick: ATTESTATIONS },
    ...under('issuedToParty', { ...organisation('Issued to', 'Who holds it.'), description: { help: '', example: 'Spins wool into yarn.' } }),
    ...named('referenceScheme', 'Scheme', 'The set of rules it was checked against.', 'Example Wool Scheme'),
    assessorLevel: { label: 'Who did the assessment', help: '', pick: ASSESSORS },
    assessmentLevel: { label: 'Who backs the assessor', help: '', pick: BACKING },
    description: { help: 'What it says, in a sentence or two.', example: 'The mill meets the rules for recycled wool.' },
    ...named('referenceProfile', 'Version of the rules', 'The exact version, if the scheme has more than one.', 'Example Wool Scheme 2.0'),
    ...under('profileScore', {
      '': { label: 'Overall rating', help: 'The grade the scheme gave.' },
      code: PERFORMANCE['score.code']!,
      rank: PERFORMANCE['score.rank']!,
      definition: PERFORMANCE['score.definition']!,
    }),
    ...under('authorisation', {
      '': { label: 'Who authorised the issuer', help: 'For example the body that accredited the lab.', order: ['name', 'issuingAuthority'] },
      name: { label: 'Name of the authorisation', help: '', example: 'Example accreditation 123' },
      ...under('issuingAuthority', organisation('Given by', '')),
      ...under('trustmark', { ...IMAGE, '': { label: 'Their mark', help: '' } }),
      ...under('endorsementEvidence', { ...LINK, '': { label: 'Proof', help: 'For example an accreditation certificate.', order: linkFirst } }),
    }),
    ...under('conformityCertificate', { ...LINK, '': { label: 'Printable certificate', help: 'A link to the version people read, often a PDF.', order: linkFirst } }),
    ...under('auditableEvidence', { ...LINK, '': { label: 'Evidence', help: 'What backs it up. Usually private.', order: linkFirst } }),
    ...under('trustmark', { ...IMAGE, '': { label: 'Trust mark', help: 'A small image to show on the credential.' } }),
    ...under('conformityAssessment', {
      '': {
        label: 'What was assessed',
        help: 'Each thing that was checked, and how it did.',
        order: ['name', 'assessmentDate', 'conformance', 'conformityTopic', 'assessmentCriteria', 'assessedPerformance', 'assessedProduct', 'assessedFacility', 'assessedOrganisation'],
      },
      id: { auto: 'uuid' },
      name: { label: 'Assessment', help: 'In a few words.', example: 'Recycled wool check' },
      description: { help: '', example: 'Visit to the mill and a look at its records.' },
      assessmentDate: { label: 'Date', help: 'When it was checked.' },
      conformance: { label: 'Passed', help: '', show: true },
      conformityTopic: { label: 'What it is about', help: "From UNTP's list of topics.", pick: TOPICS },
      ...named('assessmentCriteria', 'Checked against', 'The rule or criterion.', 'Example recycled rule'),
      ...under('assessedPerformance', { ...PERFORMANCE, '': { label: 'Result', help: '' } }),
      assessedProduct: { label: 'Product', help: 'The product that was checked.' },
      ...under('assessedProduct.product', PRODUCT_REF),
      'assessedProduct.idVerifiedByCAB': { label: 'Assessor confirmed which product it was', help: '' },
      assessedFacility: { label: 'Facility', help: 'The place that was checked.' },
      'assessedFacility.facility': { label: 'Which facility', help: '', order: nameFirst },
      'assessedFacility.facility.name': { label: 'Facility name', help: '', example: 'Example Farm' },
      'assessedFacility.facility.id': { label: 'Facility ID', help: 'For example the ID on its Digital Facility Record.', example: facility },
      'assessedFacility.facility.registeredId': { label: 'Registration number', help: '', example: '1234567' },
      'assessedFacility.idVerifiedByCAB': { label: 'Assessor confirmed which facility it was', help: '' },
      assessedOrganisation: { label: 'Organisation', help: 'The organisation that was checked.', order: nameFirst },
      'assessedOrganisation.name': PARTY_REF.name!,
      'assessedOrganisation.id': PARTY_REF.id!,
      ...named('referenceStandard', 'Standards', 'The standards behind it.', 'Example recycled content standard'),
      ...named('referenceRegulation', 'Regulations', 'The laws behind it.', 'Example labelling law'),
      specifiedCondition: { label: 'Conditions', help: 'Limits on the result, such as one country or one test method.', example: 'Australian farms only' },
      ...under('evidence', { ...LINK, '': { ...CLAIM.evidence, help: 'Links to what backs it up.' } }),
    }),
  },
};

/**
 * What a self-declaration fixes. UNTP calls it a first-party declaration (ConformityCredential.md, "From
 * Self-Declaration to Certification"); `self` is the 0.7.0 schema's code for a first-party assessor. Nobody
 * backs the assessor, so there's no endorsement.
 */
export const SELF_DECLARED = { attestationType: 'declaration', assessorLevel: 'self', assessmentLevel: 'no-endorsement' } as const;

/**
 * Parts that only an outside party can stand behind: who authorised the assessor, a certificate, a trust
 * mark and the assessor's confirmation of what it looked at. A self-declaration has none of them.
 */
export const NOT_SELF_DECLARED = {
  ConformityAttestation: ['authorisation', 'conformityCertificate', 'trustmark'],
  ProductVerification: ['idVerifiedByCAB'],
  FacilityVerification: ['idVerifiedByCAB'],
} as const;

/**
 * The DCC schema with the self-declaration's three codes fixed, so the form fills them in and the check
 * refuses any other, and without the parts in NOT_SELF_DECLARED. Those parts are closed to extra fields,
 * so the check refuses them too.
 */
function lockedSchema(): JsonSchema {
  const locked = structuredClone(DCC.schema);
  const subject = locked.$defs!.ConformityAttestation!.properties!;
  for (const [key, value] of Object.entries(SELF_DECLARED)) subject[key] = { ...subject[key], const: value, default: value, readOnly: true } as JsonSchema;
  for (const [def, keys] of Object.entries(NOT_SELF_DECLARED)) {
    const part = locked.$defs![def]!;
    for (const key of keys) delete part.properties![key];
    part.additionalProperties = false;
  }
  return locked;
}

const leftOut = (path: string) =>
  path in SELF_DECLARED ||
  NOT_SELF_DECLARED.ConformityAttestation.some((key) => path === key || path.startsWith(`${key}.`)) ||
  path.endsWith('.idVerifiedByCAB');

/**
 * A DCC in which an organisation states for itself that it meets a set of rules. It can't be made to look
 * like a certificate or a third party's report: the kind, who assessed it and who backs that are fixed, and
 * it has no place for an authorisation, a certificate, a trust mark or an assessor's confirmation.
 * The organisation it is issued to has to be the issuer; `selfDeclarationProblems` checks that.
 */
export const DCC_SELF_DECLARATION: CredentialType = {
  ...DCC,
  title: 'Self-declared conformity',
  about: 'Says that your organisation meets a set of rules, in your own words. Nobody else has checked it.',
  schema: lockedSchema(),
  wording: {
    ...Object.fromEntries(Object.entries(DCC.wording).filter(([path]) => !leftOut(path))),
    '': { order: ['name', 'issuedToParty', 'referenceScheme', 'description', 'conformityAssessment', 'referenceProfile', 'auditableEvidence', 'profileScore'] },
    name: { label: 'Title', help: 'What you are declaring.', example: 'Declaration of recycled wool content' },
    issuedToParty: { label: 'Your organisation', help: 'You, as the issuer. The same ID and name.', order: nameFirst },
  },
};

type Named = { id?: unknown; name?: unknown };

/** The parts of a credential `selfDeclarationProblems` looks at: who issued it, and who it is issued to. */
export type SelfDeclarationParts = { issuer?: Named; credentialSubject?: { issuedToParty?: Named } };

/**
 * Problems a self-declaration has on top of what `check` finds: it has to be issued to the issuer itself,
 * by the same ID and the same name. Keyed the same way as `check`'s, so the two can be put together.
 */
export function selfDeclarationProblems(credential: SelfDeclarationParts): Record<string, string> {
  const to = credential.credentialSubject?.issuedToParty ?? {};
  const issuer = credential.issuer ?? {};
  const out: Record<string, string> = {};
  if (to.id === undefined || to.id !== issuer.id) out['credentialSubject/issuedToParty/id'] = "For a self-declaration this has to be your own ID, the same as the issuer's.";
  if (to.name === undefined || to.name !== issuer.name) out['credentialSubject/issuedToParty/name'] = "For a self-declaration this has to be your own name, the same as the issuer's.";
  return out;
}
