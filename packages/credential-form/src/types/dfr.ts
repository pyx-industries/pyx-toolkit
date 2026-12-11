/** Everything that's particular to a DFR. The rest is shared. */
import type { JsonSchema } from '../model.js';
import type { CredentialType } from './credential-type.js';
import schema from './schemas/untp-dfr-0.7.0.json' with { type: 'json' };
import { COUNTRIES } from './lists.js';
import { ACTIVITY_CODE, CLAIM, LINK, MATERIAL, RELATED_PARTY, under } from './words.js';

export const DFR: CredentialType = {
  credentialType: 'DigitalFacilityRecord',
  version: '0.7.0',
  title: 'Digital Facility Record',
  about: 'Describes a place where things are grown, made or processed.',
  schema: schema as unknown as JsonSchema,
  templateFile: 'untp-dfr-v1.html',
  wording: {
    id: { auto: true },
    name: { label: 'Facility name', help: '', example: 'Example Farm' },
    description: { help: 'What happens there.', example: 'Family-run macadamia farm.' },
    countryOfOperation: { label: 'Country', help: '', pick: COUNTRIES },
    ...under('processCategory', { ...ACTIVITY_CODE, '': { ...ACTIVITY_CODE[''], label: 'What happens there' } }),
    address: { label: 'Address', help: '' },
    'address.streetAddress': { label: 'Street address', help: '', example: '1 Example Road' },
    'address.postalCode': { label: 'Postcode', help: '', example: '2000' },
    'address.addressLocality': { label: 'Town or city', help: '', example: 'Sydney' },
    'address.addressRegion': { label: 'State or region', help: '', example: 'NSW' },
    'address.addressCountry': { label: 'Country', help: '', pick: COUNTRIES },
    locationInformation: { label: 'Map location', help: 'Optional. Add a Plus Code or coordinates.' },
    'locationInformation.plusCode': { label: 'Plus Code', help: 'Its plus.codes link.', example: 'https://plus.codes/4RRH46J5+22' },
    'locationInformation.geoLocation': { label: 'Coordinates', help: '' },
    'locationInformation.geoLocation.latitude': { help: '', example: '-33.87' },
    'locationInformation.geoLocation.longitude': { help: '', example: '151.21' },
    'locationInformation.geoBoundary': { label: 'Boundary', help: 'The corners of the site, in order.' },
    'locationInformation.geoBoundary.latitude': { help: '', example: '-33.87' },
    'locationInformation.geoBoundary.longitude': { help: '', example: '151.21' },
    registeredId: { label: 'Registration number', help: 'Its number on an official register.' },
    idScheme: { label: 'That register', help: 'The register the number belongs to.', order: ['name', 'id'] },
    'idScheme.name': { label: 'Register name', help: '', example: 'Example Land Register' },
    'idScheme.id': { label: 'Register address', help: '', example: 'https://register.example.com' },
    ...under('relatedParty', { ...RELATED_PARTY, '': { label: 'People and organisations', help: 'For example the owner or operator.' } }),
    ...under('relatedDocument', { ...LINK, '': { label: 'Documents and certificates', help: 'Links to certificates or other credentials.', order: ['linkName', 'linkURL'] } }),
    facilityAlsoKnownAs: { label: 'Other names', help: 'Other records of the same place.', order: ['name', 'id'] },
    'facilityAlsoKnownAs.name': { label: 'Name', help: '', example: 'Example Farm North' },
    'facilityAlsoKnownAs.id': { label: 'Its ID there', help: '', example: 'https://example.com/facilities/1' },
    'facilityAlsoKnownAs.registeredId': { label: 'Registration number', help: '', example: '1234567' },
    materialUsage: { label: 'Materials used', help: 'What goes in, and where it comes from.', order: ['materialConsumed'] },
    'materialUsage.applicablePeriod': { label: 'Period', help: 'The time it covers.' },
    'materialUsage.applicablePeriod.startDate': { label: 'From', help: '' },
    'materialUsage.applicablePeriod.endDate': { label: 'To', help: '' },
    'materialUsage.applicablePeriod.periodInformation': { label: 'About this period', help: '', example: 'Financial year 2026' },
    ...under('materialUsage.materialConsumed', {
      ...MATERIAL,
      '': { label: 'Materials', help: '' },
      name: { label: 'Material', help: '', example: 'Feed barley' },
    }),
    ...under('performanceClaim', { ...CLAIM, '': { ...CLAIM[''], help: 'A measured result, such as emissions or water use, against a standard.' } }),
  },
};
