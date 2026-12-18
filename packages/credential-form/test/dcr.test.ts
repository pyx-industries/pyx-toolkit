import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { check, emptyValue, readSchema, toCredential, type Group } from '../src/index.js';
import { DCR } from '../src/types/dcr.js';
import { DRAFT_TYPES, TYPES } from '../src/types/index.js';
import { checkType, credentialFor, render } from './helpers.js';

const form = readSchema(DCR.schema, DCR.wording);
const mill: Group = {
  ...(emptyValue(form) as Group),
  name: 'Example Wool Mill Pty Ltd',
  registeredId: '51824753556',
  idScheme: { name: 'Australian Business Register', id: 'https://abr.business.gov.au' },
  registrationCountry: 'Australia',
  id: 'did:web:example.com',
};
const problems = (v: Group) => check(DCR.schema, credentialFor(DCR, v), form);

describe('the DCR on the shared form (UNTP 1.0 draft)', () => {
  it('is the pinned UNTP draft, and says it is a draft', () => {
    // artefacts/schema/v0.8.0/dcr/DigitalCorporateRecord.json, last changed in spec-untp 6d56c9a7 and the same at d3112334.
    const file = readFileSync(new URL('../src/types/schemas/untp-dcr-0.8.0-draft.json', import.meta.url));
    expect(createHash('sha256').update(file).digest('hex')).toBe('976bc9cf0f9f9e76934d9039800bf457ee69613141b4e24c95685ceada886b36');
    expect(DCR.draft).toMatch(/draft/);
    expect(DCR.title).toMatch(/draft/);
  });
  it('asks for the five things UNTP requires, in that order', () => {
    expect(form.fields().filter((f) => f.required).map((f) => f.key)).toEqual(['name', 'registeredId', 'idScheme', 'registrationCountry', 'id']);
  });
  it('makes a valid credential from those five', () => {
    const credential = credentialFor(DCR, mill);
    expect(check(DCR.schema, credential)).toEqual({});
    expect(credential).toMatchObject({
      type: ['DigitalCorporateRecord', 'VerifiableCredential'],
      '@context': ['https://www.w3.org/ns/credentials/v2', 'https://vocabulary.uncefact.org/untp/0.8.0/context/'],
      issuer: { type: ['Party'] },
      credentialSubject: {
        type: ['Party'],
        registrationCountry: { countryCode: 'AU', countryName: 'Australia' },
        idScheme: { type: ['IdentifierScheme'], name: 'Australian Business Register' },
      },
    });
  });
  it('points at what is wrong', () => {
    expect(Object.keys(problems({ ...mill, registeredId: '' }))).toEqual(['credentialSubject/registeredId']);
    expect(problems({ ...mill, id: 'not an address' })).toEqual({ 'credentialSubject/id': 'This needs to be a full address, starting with something like https:// or did:web:' });
    expect(Object.keys(problems({ ...mill, idScheme: { name: 'Australian Business Register', id: '' } }))).toEqual(['credentialSubject/idScheme/id']);
    expect(Object.keys(problems(emptyValue(form) as Group)).sort()).toEqual(
      ['credentialSubject/id', 'credentialSubject/idScheme/id', 'credentialSubject/idScheme/name', 'credentialSubject/name', 'credentialSubject/registeredId', 'credentialSubject/registrationCountry'].sort(),
    );
  });
  it('is refused by the schema if it carries a field the draft does not have', () => {
    const credential = credentialFor(DCR, mill) as { credentialSubject: Record<string, unknown> };
    credential.credentialSubject.registeredName = 'Example';
    expect(check(DCR.schema, credential)).toEqual({ credentialSubject: '"registeredName" can\'t be added here.' });
  });
  it('shows the five fields on its page, with the draft label', () => {
    const { main } = render(DCR, credentialFor(DCR, mill));
    for (const shown of ['Example Wool Mill Pty Ltd', '51824753556', 'Australian Business Register', 'https://abr.business.gov.au', 'Australia', 'AU', 'did:web:example.com']) expect(main).toContain(shown);
    expect(main).toContain('UNTP 1.0 working draft');
  });
  it('leaves corporate claims out of the form for now', () => {
    expect(form.fields().map((f) => f.key)).not.toContain('performanceClaim');
    expect((toCredential(form, mill) as object)).not.toHaveProperty('performanceClaim');
  });
  checkType(DCR, /^$/);
});

it('is kept apart from the released types, so an app has to choose it', () => {
  expect(Object.keys(TYPES)).not.toContain('dcr');
  expect(DRAFT_TYPES.dcr).toBe(DCR);
});
