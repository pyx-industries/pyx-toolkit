/** The codes this package has no list for: kinds of product, activity and step, and units. */
import { describe, expect, it } from 'vitest';
import { check, emptyValue, readSchema, toCredential, type Field, type Group, type Value } from '../src/index.js';
import { DRAFT_TYPES, TYPES, type CredentialType } from '../src/types/index.js';
import { credentialFor, everyField, fillEverything } from './helpers.js';

const kind = (code: string, name: string) => ({ label: name, value: { code, name, schemeId: 'https://example.com/lists/kinds', schemeName: 'Example list' } });
const KINDS = [kind('A', 'First kind'), kind('B', 'Second kind')];
/** The UNTP 1.0 draft names the list in an `idScheme` instead. */
const draftKind = (code: string, name: string) => ({ label: name, value: { code, name, idScheme: { type: ['IdentifierScheme'], id: 'https://example.com/lists/kinds', name: 'Example list' } } });
const DRAFT_KINDS = [draftKind('A', 'First kind'), draftKind('B', 'Second kind')];
const isDraft = (type: CredentialType) => type.draft !== undefined;
const UNITS = [{ label: 'Kilogram', value: 'KGM' }];
const NEEDS_A_LIST = /(^|\.)(productCategory|materialType|processCategory|industryCategory|activityType)$/;

const withLists = (type: CredentialType): CredentialType => ({
  ...type,
  wording: Object.fromEntries(Object.entries(type.wording).map(([path, words]) => [path, NEEDS_A_LIST.test(path) ? { ...words, pick: isDraft(type) ? DRAFT_KINDS : KINDS } : path.endsWith('.unit') ? { ...words, pick: UNITS } : words])),
});
const fieldsOf = (type: CredentialType) => [...everyField(readSchema(type.schema, type.wording)).values()];
/** A list of picks shows up as a list. What counts is what each entry is. */
const entry = (f: Field) => (f.kind === 'list' ? f.item()! : f);

describe.each(Object.entries({ ...TYPES, ...DRAFT_TYPES }).filter(([key]) => key !== 'dia'))('%s without the lists', (_key, type) => {
  const open = (t: CredentialType) => fieldsOf(t).filter((f) => NEEDS_A_LIST.test(f.path) || f.path.endsWith('.unit')).map(entry);
  it('asks people to type the name, the code and the list they are from', () => {
    expect(open(type).length).toBeGreaterThan(0);
    for (const f of open(type)) {
      if (f.path.endsWith('.unit')) expect([f.kind, f.help]).toEqual(['text', expect.stringContaining('KGM')]);
      else expect(f.fields().filter((x) => x.required).map((x) => x.key), f.path).toEqual(isDraft(type) ? ['name', 'code', 'idScheme'] : ['name', 'code', 'schemeName', 'schemeId']);
    }
  });
  it("offers the app's own list instead, if it brings one", () => {
    for (const f of open(withLists(type))) expect([f.kind, f.choices], f.path).toEqual(['pick', f.path.endsWith('.unit') ? ['Kilogram'] : ['First kind', 'Second kind']]);
  });
  it('makes a valid credential both ways', () => {
    for (const t of [type, withLists(type)]) {
      const credential = credentialFor(t, fillEverything(readSchema(t.schema, t.wording)));
      // A facility's ID is the app's to fill in.
      if (t.credentialType === 'DigitalFacilityRecord') Object.assign(credential.credentialSubject as object, { id: 'https://example.com/facilities/1' });
      expect(check(t.schema, credential)).toEqual({});
    }
  });
});

it('puts the same thing in the credential, typed or picked', () => {
  const { dpp } = TYPES;
  const made = (type: CredentialType, productCategory: Value[]) => {
    const form = readSchema(type.schema, type.wording);
    return (toCredential(form, { ...(emptyValue(form) as Group), productCategory }) as { productCategory: unknown }).productCategory;
  };
  expect(made(dpp, [KINDS[0]!.value])).toEqual([KINDS[0]!.value]);
  expect(made(withLists(dpp), ['First kind'])).toEqual([KINDS[0]!.value]);
});
