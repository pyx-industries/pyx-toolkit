/**
 * Everything that's particular to a DCR. The rest is shared.
 *
 * DRAFT. UNTP 0.7.0 has no Digital Corporate Record. This schema is the UNTP 1.0 working draft, which UNTP
 * keeps in its `v0.8.0` folder and calls "a working draft pending working group review". It can still change
 * before 1.0 is tagged, so a credential made from it may not match the final 1.0 DCR.
 */
import type { JsonSchema, Wording } from '../model.js';
import type { CredentialType } from './credential-type.js';
import { COUNTRIES } from './lists.js';
import { ADDRESS, under } from './words.js';
import schema from './schemas/untp-dcr-0.8.0-draft.json' with { type: 'json' };

/** A register and its web address. The 1.0 draft uses this shape for every identifier scheme. */
const register = (example: string): Wording => ({
  '': { label: 'Register', help: 'The register the number belongs to.', order: ['name', 'id'] },
  name: { label: 'Register name', help: '', example },
  id: { label: 'Register address', help: 'A web address that identifies the register.', example: 'https://register.example.com' },
});

/** Another organisation or a facility, by its ID, its name and its number on a register. */
const other = (label: string, help: string, name: string): Wording => ({
  '': { label, help, order: ['name', 'id', 'registeredId', 'idScheme'] },
  name: { label: 'Name', help: '', example: name },
  id: { label: 'Their ID', help: 'Their DID, or their web address on a register.', example: 'did:web:example.com' },
  registeredId: { label: 'Registration number', help: '', example: '123456789' },
  ...under('idScheme', register('Example Business Register')),
});

export const DCR: CredentialType = {
  credentialType: 'DigitalCorporateRecord',
  version: '0.8.0',
  draft: 'Built on the UNTP 1.0 working draft of the DCR schema. It can change before UNTP 1.0 is released.',
  title: 'Digital Corporate Record (draft)',
  about: 'Says who your organisation is: its name, its number on a business register and where it is registered.',
  schema: schema as unknown as JsonSchema,
  templateFile: 'untp-dcr-v1.html',
  wording: {
    '': { order: ['name', 'registeredId', 'idScheme', 'registrationCountry', 'id'] },
    name: { label: 'Registered name', help: 'Your legal name, as the register has it.', example: 'Example Wool Mill Pty Ltd' },
    registeredId: { label: 'Registration number', help: 'Your number on that register, such as an ABN.', example: '51824753556' },
    ...under('idScheme', register('Australian Business Register')),
    registrationCountry: { label: 'Registered in', help: '', pick: COUNTRIES },
    id: { label: 'Your ID', help: 'Your DID, or your web address on the register.', example: 'did:web:example.com' },
    description: { help: 'What your organisation does, in a sentence or two.', example: 'Spins wool into yarn.' },
    ...under('partyAddress', ADDRESS),
    organisationWebsite: { label: 'Website', help: '', example: 'https://example.com' },
    foundingDate: { label: 'Date founded', help: 'When it was incorporated or first registered.' },
    industryCategory: { label: 'What you do', help: "A code from a published list of activities. UNTP's examples use the UN's ISIC.", order: ['name', 'code', 'idScheme'] },
    'industryCategory.name': { label: 'Name', help: 'As the list has it.', example: 'Wool spinning' },
    'industryCategory.code': { label: 'Code', help: 'Its code in that list.', example: '1311' },
    'industryCategory.id': { label: 'Web address of the code', help: '', example: 'https://example.com/lists/activities/1311' },
    'industryCategory.definition': { label: 'What the code means', help: '' },
    'industryCategory.idScheme': { label: 'Which list', help: '', order: ['name', 'id'] },
    'industryCategory.idScheme.name': { label: 'Name of the list', help: '', example: 'UN ISIC' },
    'industryCategory.idScheme.id': { label: 'Address of the list', help: "For the UN's ISIC it's https://unstats.un.org/unsd/classifications/Econ/isic", example: 'https://example.com/lists/activities' },
    ...under('alsoKnownAs', other('Other registrations', 'Other registers that list you, such as for tax.', 'Example Wool Mill')),
    recognitionScope: { label: 'What the register recognises you as', help: 'Your legal form or licence class, as the register names it.', order: ['name', 'id'] },
    'recognitionScope.name': { label: 'As the register says it', help: '', example: 'Proprietary company' },
    'recognitionScope.id': { label: "The register's definition", help: 'A web address the register publishes.', example: 'https://register.example.com/types/proprietary-company' },
    ...under('immediateParent', other('Parent company', 'The organisation that directly owns or controls yours.', 'Example Holdings Pty Ltd')),
    ...under('ultimateParent', other('Ultimate parent', 'The organisation at the top of the chain of ownership.', 'Example Group Ltd')),
    ...under('subsidiaryRecords', other('Subsidiaries', 'Organisations yours owns or controls.', 'Example Yarns Pty Ltd')),
    ...under('relatedFacility', {
      ...other('Facilities', 'Places you own or run. Use the ID on each one\'s Digital Facility Record.', 'Example Mill'),
      id: { label: 'Facility ID', help: 'For example the ID on its Digital Facility Record.', example: 'https://example.com/facilities/1' },
    }),
    // Corporate-level claims use a claim shape that is new in the 1.0 draft and still moving. A member says
    // what they meet with a Digital Conformity Credential for now, so the form leaves this out.
    performanceClaim: { auto: true },
  },
};
