/** Everything that's particular to a DIA. The rest is shared. */
import type { JsonSchema } from '../model.js';
import type { CredentialType } from './credential-type.js';
import schema from './schemas/untp-dia-0.7.0.json' with { type: 'json' };

export const DIA: CredentialType = {
  credentialType: 'DigitalIdentityAnchor',
  version: '0.7.0',
  title: 'Digital Identity Anchor',
  about: 'Says that a DID belongs to someone on your register, such as a business, a facility or a product.',
  schema: schema as unknown as JsonSchema,
  templateFile: 'untp-dia-v1.html',
  /** Plainer words for the fields people see first. Anything not listed uses the schema's own. */
  wording: {
    id: { label: 'Their DID', help: 'The DID controlled by the person or organisation on your register.', example: 'did:web:example.com' },
    registeredName: { help: 'Their name, as it appears on your register.', example: 'Example Farm Co' },
    registeredId: { label: 'Registration number', help: 'Their number on your register. It has to be unique there.', example: '123456789' },
    registeredDate: { label: 'Date registered', help: 'When they first went on your register.' },
    idScheme: { label: 'Your register', help: 'The numbering scheme the registration number belongs to.' },
    'idScheme.id': { label: 'Register address', help: 'A web address that identifies the register.', example: 'https://register.example.com' },
    'idScheme.name': { label: 'Register name', help: '', example: 'Example Business Register' },
    registerType: { label: 'What the register lists', help: '' },
    publicInformation: { label: 'Public page', help: 'A page about them on your site.', example: 'https://register.example.com/123456789' },
    registrar: { label: 'Who runs the register', help: "Add this if it isn't obvious from the issuer." },
    'registrar.id': { label: 'Their address or DID', help: '', example: 'https://example.com' },
    'registrar.name': { label: 'Their name', help: '', example: 'Example Registry Office' },
    registrationScope: { label: 'What the registration covers', help: 'Links that describe the roles or types of membership.', example: 'https://register.example.com/types/company' },
  },
};
