/** Plain words for the parts that turn up in more than one UNTP credential. */
import type { Wording } from '../model.js';
import { COUNTRIES, IMAGE_TYPES, MEDIA_TYPES, METRICS, ROLES, TOPICS } from './lists.js';

/** Puts a part's words at a place in the form: `under('partyAddress', ADDRESS)`. */
export const under = (path: string, words: Wording): Wording => Object.fromEntries(Object.entries(words).map(([k, w]) => [k ? `${path}.${k}` : path, w]));

/**
 * A code from a published list, such as a kind of product. People type it, unless the app brings the list
 * with `pick`. `scheme` is the list UNTP's own schemas point to.
 */
export const classification = (label: string, help: string, example: string, scheme: { short: string; name: string; id: string }): Wording => ({
  '': { label, help: `${help} UNTP's examples use ${scheme.short}.`, order: ['name', 'code', 'schemeName', 'schemeId'] },
  name: { label: 'Name', help: 'As the list has it.', example },
  code: { label: 'Code', help: 'Its code in that list.' },
  definition: { label: 'What the code means', help: '' },
  schemeName: { label: 'Which list', help: '', example: scheme.name },
  schemeId: { label: 'Address of the list', help: `For ${scheme.short} it's ${scheme.id}`, example: 'https://example.com/lists/products' },
});
export const PRODUCT_CODE = classification('Product category', 'A code from a published list of products.', 'Wool yarn', {
  short: "the UN's CPC",
  name: 'UN Central Product Classification (CPC)',
  id: 'https://unstats.un.org/unsd/classifications/Econ/cpc',
});
export const ACTIVITY_CODE = classification('What they do', 'A code from a published list of activities.', 'Wool spinning', {
  short: "the UN's ISIC",
  name: 'UN ISIC',
  id: 'https://unstats.un.org/unsd/classifications/Econ/isic',
});

export const ADDRESS: Wording = {
  '': { label: 'Address', help: '' },
  streetAddress: { label: 'Street address', help: '', example: '1 Example Road' },
  postalCode: { label: 'Postcode', help: '', example: '2000' },
  addressLocality: { label: 'Town or city', help: '', example: 'Sydney' },
  addressRegion: { label: 'State or region', help: '', example: 'NSW' },
  addressCountry: { label: 'Country', help: '', pick: COUNTRIES },
};

/** An organisation by its ID and name. */
export const PARTY_REF: Wording = {
  '': { order: ['name', 'id'] },
  id: { label: 'Their ID', help: 'Their DID, or their web address on a register.', example: 'did:web:example.com' },
  name: { label: 'Name', help: '', example: 'Example Wool Mill' },
  registeredId: { label: 'Registration number', help: '', example: '123456789' },
};

/** A product by its ID and name. */
export const PRODUCT_REF: Wording = {
  '': { label: 'Which product', help: '', order: ['name', 'id'] },
  name: { label: 'Product name', help: '', example: 'Merino wool yarn' },
  id: { label: 'Product ID', help: 'For example the ID on its Digital Product Passport.', example: 'https://example.com/products/1234' },
  modelNumber: { label: 'Model number', help: '', example: 'YARN-2' },
  batchNumber: { label: 'Batch number', help: '', example: '6789' },
  itemNumber: { label: 'Serial number', help: '', example: '12345678' },
};

export const PARTY: Wording = {
  ...PARTY_REF,
  '': { label: 'Who', help: '', order: ['name', 'id'] },
  description: { help: '', example: 'Spins wool into yarn.' },
  idScheme: { label: 'That register', help: 'The register the number belongs to.', order: ['name', 'id'] },
  'idScheme.id': { label: 'Register address', help: '', example: 'https://register.example.com' },
  'idScheme.name': { label: 'Register name', help: '', example: 'Example Business Register' },
  registrationCountry: { label: 'Registered in', help: '', pick: COUNTRIES },
  ...under('partyAddress', ADDRESS),
  organisationWebsite: { label: 'Website', help: '', example: 'https://example.com' },
  ...under('industryCategory', ACTIVITY_CODE),
  ...under('partyAlsoKnownAs', { ...PARTY_REF, '': { label: 'Other registrations', help: 'Other registers that list them.', order: ['name', 'id'] } }),
};

export const RELATED_PARTY: Wording = {
  '': { label: 'People and organisations', help: 'For example the owner, maker or importer.' },
  role: { label: 'Role', help: '', pick: ROLES },
  ...under('party', PARTY),
};

export const LINK: Wording = {
  '': { order: ['linkName', 'linkURL'] },
  linkName: { label: 'Name', help: '', example: 'Wool test report' },
  linkURL: { label: 'Link', help: '', example: 'https://example.com/report.pdf' },
  mediaType: { label: 'Kind of file', help: '', pick: MEDIA_TYPES },
  linkType: { label: 'Kind of document', help: 'A web address that says what kind of document it is.', example: 'https://example.com/types/test-report' },
  digestMultibase: { label: 'Fingerprint', help: "Proves the file hasn't changed since. A hash in multibase form.", example: 'zQm...' },
};

export const MEASURE: Wording = {
  value: { label: 'Amount', help: '', example: '10' },
  unit: { label: 'Unit', help: 'A UN/CEFACT unit code. For kilograms it is KGM.', example: 'KGM' },
  upperTolerance: { label: 'Could be over by', help: 'In the same unit.', example: '0.1' },
  lowerTolerance: { label: 'Could be under by', help: 'In the same unit.', example: '0.1' },
};
const measure = (path: string, label: string, more = {}) => under(path, { ...MEASURE, '': { label, help: '', ...more } });

export const DIMENSIONS: Wording = {
  ...measure('weight', 'Weight', { show: true }),
  ...measure('length', 'Length'),
  ...measure('width', 'Width'),
  ...measure('height', 'Height'),
  ...measure('volume', 'Volume'),
};

export const IMAGE: Wording = {
  name: { label: 'Name', help: '', example: 'Example Wool Mark' },
  description: { help: '', example: 'Pure new wool.' },
  imageData: { label: 'Image', help: 'A small one. It goes inside the credential.' },
  mediaType: { label: 'Kind of image', help: '', pick: IMAGE_TYPES },
};

export const MATERIAL: Wording = {
  name: { label: 'Material', help: '', example: 'Merino wool' },
  originCountry: { label: 'Comes from', help: '', pick: COUNTRIES },
  ...under('materialType', { ...PRODUCT_CODE, '': { ...PRODUCT_CODE[''], label: 'Type' } }),
  massFraction: { label: 'Share by weight', help: 'From 0 to 100.', example: '50', percent: true },
  recycledMassFraction: { label: 'Recycled share', help: 'From 0 to 100.', example: '50', percent: true },
  ...measure('mass', 'Weight'),
  hazardous: { label: 'Hazardous', help: 'If yes, add the safety information too.' },
  ...under('symbol', { ...IMAGE, '': { label: 'Symbol', help: 'A small picture that stands for this material.' } }),
  ...under('materialSafetyInformation', { ...LINK, '': { label: 'Safety information', help: 'How to handle it safely.', order: ['linkName', 'linkURL'] } }),
};

export const PERFORMANCE: Wording = {
  metric: { label: 'What was measured', help: "From UNTP's list of metrics.", pick: METRICS, show: true },
  ...measure('measure', 'How much', { show: true }),
  score: { label: 'Rating', help: 'A grade instead of a number, or as well as one.' },
  'score.code': { label: 'Rating', help: '', example: 'AA' },
  'score.rank': { label: 'Place in the ranking', help: '1 is the highest.', example: '1' },
  'score.definition': { label: 'What it means', help: '', example: 'Among the best in its class.' },
};

/** Something with a name and a web address, such as a standard. */
export const named = (path: string, label: string, help: string, example: string): Wording => ({
  [path]: { label, help, order: ['name', 'id'] },
  [`${path}.name`]: { label: 'Name', help: '', example },
  [`${path}.id`]: { label: 'Web address', help: '', example: `https://example.com/${example.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` },
});

export const CLAIM: Wording = {
  '': {
    label: 'Claims',
    help: 'A measured result, such as emissions or recycled content, against a standard.',
    order: ['name', 'claimDate', 'conformityTopic', 'referenceCriteria', 'claimedPerformance'],
  },
  id: { auto: 'uuid' },
  name: { label: 'Claim', help: 'In a few words.', example: 'Low carbon yarn' },
  description: { help: '', example: 'Emissions for each kilogram of yarn, from farm to mill.' },
  claimDate: { label: 'Date', help: 'When it was true.' },
  conformityTopic: { label: 'What it is about', help: "From UNTP's list of topics.", pick: TOPICS },
  ...named('referenceCriteria', 'Measured against', 'The rule or criterion it was held up to.', 'Example carbon criterion'),
  ...named('referenceStandard', 'Standards', 'The standards behind it.', 'Example carbon standard'),
  ...named('referenceRegulation', 'Regulations', 'The laws behind it.', 'Example carbon law'),
  applicablePeriod: { label: 'Period', help: 'The time it covers.' },
  'applicablePeriod.startDate': { label: 'From', help: '' },
  'applicablePeriod.endDate': { label: 'To', help: '' },
  'applicablePeriod.periodInformation': { label: 'About this period', help: '', example: 'Financial year 2026' },
  ...under('claimedPerformance', { ...PERFORMANCE, '': { label: 'Result', help: '' } }),
  ...under('evidence', { ...LINK, '': { label: 'Evidence', help: 'Links to what backs it up, such as a conformity credential.', order: ['linkName', 'linkURL'] } }),
};
