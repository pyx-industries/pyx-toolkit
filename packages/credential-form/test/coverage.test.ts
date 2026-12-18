/** What every type has to have: each field UNTP requires is asked for or filled in, and a display template. */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCredential, check, readSchema, type Field } from '../src/index.js';
import { DCC_SELF_DECLARATION, DRAFT_TYPES, TYPES, type CredentialType } from '../src/types/index.js';
import { everyField } from './helpers.js';

/** Required fields the form hides, which the app has to fill in. The README says so for each. */
const APP_FILLS: Record<string, string[]> = { dfr: ['id'] };

describe.each([...Object.entries(TYPES), ...Object.entries(DRAFT_TYPES), ['dcc self-declaration', DCC_SELF_DECLARATION]] as [string, CredentialType][])('%s', (key, type) => {
  const form = readSchema(type.schema, type.wording);
  const plain = readSchema(type.schema, {});
  it('asks for or fills in every field UNTP requires', () => {
    const asked = everyField(form);
    const parentOf = (path: string) => path.split('.').slice(0, -1).join('.');
    // A required field the form leaves out, where its part is asked for. A pick fills in its whole part.
    const hidden = [...everyField(plain).values()]
      .filter((f: Field) => f.required && !asked.has(f.path))
      .filter((f) => {
        const part = parentOf(f.path) === '' ? form : asked.get(parentOf(f.path));
        return (part?.kind === 'list' ? part.item()?.kind : part?.kind) === 'group';
      })
      .map((f) => f.path)
      // `auto: 'uuid'` parts are filled in by the form; the rest by the app.
      .filter((path) => type.wording[path]?.auto !== 'uuid');
    expect(hidden).toEqual(APP_FILLS[key] ?? []);
  });
  it('fills in every top-level part UNTP requires', () => {
    const credential = buildCredential({ schema: type.schema, id: 'urn:uuid:x', name: 'Test', issuer: { id: 'did:web:example.com', name: 'Example' }, subject: {} });
    for (const part of type.schema.required ?? []) expect(credential[part], part).toBeDefined();
    // and what it fills in is what the schema allows: only the subject, which is empty here, is wrong
    expect(Object.keys(check(type.schema, credential)).filter((at) => !at.startsWith('credentialSubject'))).toEqual([]);
  });
  it('has a display template', () => expect(existsSync(new URL(`../assets/render-templates/${type.templateFile}`, import.meta.url))).toBe(true));
});
