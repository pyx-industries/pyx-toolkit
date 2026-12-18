import { describe, expect, it } from 'vitest';
import { check, emptyValue, readSchema, type Group } from '../src/index.js';
import { DIA } from '../src/types/dia.js';
import { checkType, credentialFor, render } from './helpers.js';

const form = readSchema(DIA.schema, DIA.wording);
const member: Group = {
  ...(emptyValue(form) as Group),
  id: 'did:web:example.com',
  registeredName: 'Example Farm Co',
  registeredId: '123456789',
  idScheme: { name: 'Example Business Register', id: 'https://register.example.com' },
  registerType: 'business',
};

describe('the DIA on the shared form', () => {
  it('asks for what UNTP requires', () => {
    const required = DIA.schema.$defs!.RegisteredIdentity!.required!.filter((k) => k !== 'type');
    expect(form.fields().filter((f) => f.required).map((f) => f.key).sort()).toEqual([...required].sort());
  });
  it('makes a valid credential, and shows it', () => {
    const filled = { ...member, registeredDate: '2026-01-02' };
    const missing = Object.keys(check(DIA.schema, credentialFor(DIA, filled)));
    expect(missing).toEqual([]);
    expect(render(DIA, credentialFor(DIA, filled)).main).toContain('Example Farm Co');
  });
  // A DIA is short: every field it has, filled in, comes to 14 values.
  checkType(DIA, /^$/, 12);
});
