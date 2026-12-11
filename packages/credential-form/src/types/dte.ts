/** Everything that's particular to a DTE. The rest is shared. */
import type { JsonSchema, Wording } from '../model.js';
import type { CredentialType } from './credential-type.js';
import { GRANULARITY } from './lists.js';
import { classification, LINK, MEASURE, named, PRODUCT_REF, RELATED_PARTY, under } from './words.js';
import schema from './schemas/untp-dte-0.7.0.json' with { type: 'json' };

const linkFirst = ['linkName', 'linkURL'];

const STEP = classification('Kind of step', 'A code from a published list of steps.', 'Spinning', { short: "GS1's", name: 'GS1 CBV Business Step', id: 'https://ref.gs1.org/cbv/BizStep' });

/** UNTP's own codes for how a product is afterwards (https://vocabulary.uncefact.org/untp/, ProductStatus). */
export const STATES = Object.entries({
  new: 'New',
  inTransit: 'On its way',
  active: 'In use',
  repaired: 'Repaired',
  recalled: 'Recalled',
  expired: 'Expired',
  consumed: 'Used up',
  recycled: 'Recycled',
  disposed: 'Thrown away',
}).map(([value, label]) => ({ label, value }));

/** A product in an event, with how much of it. */
const products = (label: string, help: string): Wording => ({
  '': { label, help, another: 'Add another product' },
  ...under('product', {
    ...PRODUCT_REF,
    '': { label: 'Which product', help: '', order: ['name', 'idGranularity', 'id'] },
    idGranularity: { label: 'What that ID covers', help: '', pick: GRANULARITY },
  }),
  ...under('quantity', { ...MEASURE, '': { label: 'How much', help: '', show: true } }),
  disposition: { label: 'State afterwards', help: 'How the product was once this had happened.', pick: STATES },
});

const facility = (path: string, label: string, name: string): Wording => ({
  [path]: { label, help: '', order: ['name', 'id'] },
  [`${path}.name`]: { label: 'Facility name', help: '', example: name },
  [`${path}.id`]: { label: 'Facility ID', help: 'For example the ID on its Digital Facility Record.', example: 'https://example.com/facilities/1' },
});

/** What all three kinds of event ask for. */
const event = (label: string, help: string, example: string, parts: string[]): Wording => ({
  '': { label, help, order: ['name', 'eventDate', 'activityType', ...parts, 'description'] },
  id: { auto: 'uuid' },
  name: { label: 'What happened', help: 'In a few words.', example },
  eventDate: { label: 'When', help: 'Your local time.' },
  ...under('activityType', STEP),
  description: { help: '', example: 'Scoured, carded and spun at the mill.' },
  ...under('relatedParty', { ...RELATED_PARTY, '': { label: 'People and organisations', help: 'For example the carrier.' } }),
  ...under('relatedDocument', { ...LINK, '': { label: 'Documents', help: 'Links to what backs it up, such as a delivery note.', order: linkFirst } }),
  ...under('sensorData', {
    '': { label: 'Sensor readings', help: 'For example the temperature in the truck.', order: ['metric', 'measure'] },
    ...named('metric', 'What was measured', '', 'Temperature'),
    ...under('measure', { ...MEASURE, '': { label: 'Readings', help: '' } }),
    ...under('rawData', { ...LINK, '': { label: 'Full data', help: 'Links to the files it came from.', order: linkFirst } }),
    ...named('sensor', 'Sensor', 'The device that took the reading.', 'Example thermometer'),
    geoLocation: { label: 'Coordinates', help: 'Where the reading was taken.' },
    'geoLocation.latitude': { label: 'Latitude', help: '', example: '-33.87' },
    'geoLocation.longitude': { label: 'Longitude', help: '', example: '151.21' },
  }),
});

export const DTE: CredentialType = {
  credentialType: 'DigitalTraceabilityEvent',
  version: '0.7.0',
  title: 'Digital Traceability Event',
  about: 'Says what happened to a product along the way: it was made, moved or changed.',
  schema: schema as unknown as JsonSchema,
  templateFile: 'untp-dte-v1.html',
  wording: {
    '': { label: 'What kind of event was it?', help: '', another: 'Add another event' },
    ...under('MakeEvent', {
      ...event('Made', 'Something new was made from something else.', 'Wool spun into yarn', ['madeAtFacility', 'inputProduct', 'outputProduct']),
      ...facility('madeAtFacility', 'Where', 'Example Wool Mill'),
      ...under('inputProduct', products('What went in', 'The products that were used.')),
      ...under('outputProduct', products('What came out', 'The products that were made.')),
    }),
    ...under('MoveEvent', {
      ...event('Moved', 'A product went from one place to another.', 'Wool sent to the mill', ['fromFacility', 'toFacility', 'movedProduct', 'consignmentId']),
      ...facility('fromFacility', 'From', 'Example Farm'),
      ...facility('toFacility', 'To', 'Example Wool Mill'),
      ...under('movedProduct', products('What was moved', '')),
      consignmentId: { label: 'Consignment number', help: "The carrier's web address for it, or its number written as a URN.", example: 'urn:example-carrier:abc1234567' },
    }),
    ...under('ModifyEvent', {
      ...event('Changed or checked', 'The same product, after a repair or an inspection.', 'Yarn inspected', ['modifiedAtFacility', 'modifiedProduct']),
      ...facility('modifiedAtFacility', 'Where', 'Example Wool Mill'),
      ...under('modifiedProduct', products('Which products', '')),
    }),
  },
};
