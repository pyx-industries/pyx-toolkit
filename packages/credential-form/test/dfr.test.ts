import { describe, expect, it } from 'vitest';
import { buildCredential, check, emptyValue, readSchema, toCredential, type Group } from '../src/index.js';
import { leftOverWords, withoutWords } from './helpers.js';
import { DFR } from '../src/types/dfr.js';
import { COUNTRIES } from '../src/types/index.js';

const form = readSchema(DFR.schema, DFR.wording);
const problems = (v: Group) =>
  check(
    DFR.schema,
    buildCredential({
      schema: DFR.schema,
      id: 'urn:uuid:x',
      name: 'Test',
      issuer: { id: 'did:web:example.com', name: 'Example' },
      subject: { ...(toCredential(form, v) as object), id: 'https://example.com/facilities/1' },
    }),
    form,
  );
const farm: Group = {
  name: 'Example Farm',
  countryOfOperation: 'Australia',
  processCategory: [{ name: 'Farming', code: 'FARM', schemeName: 'Example activity list', schemeId: 'https://example.com/lists/activities' }],
  locationInformation: {},
  address: { streetAddress: '1 Example Road', postalCode: '2000', addressLocality: 'Sydney', addressRegion: 'NSW', addressCountry: 'Australia' },
};

describe('the DFR on the shared form', () => {
  it('asks for five things and leaves the facility ID to the app', () => {
    expect(form.fields().filter((f) => f.required).map((f) => f.key)).toEqual(['name', 'countryOfOperation', 'processCategory', 'locationInformation', 'address']);
    expect(form.fields().map((f) => f.key)).not.toContain('id');
  });
  it('turns a picked country and a typed activity into everything the credential needs', () => {
    expect(problems(farm)).toEqual({});
    expect(toCredential(form, farm)).toMatchObject({
      countryOfOperation: { countryCode: 'AU', countryName: 'Australia' },
      processCategory: [{ code: 'FARM', schemeId: 'https://example.com/lists/activities' }],
    });
  });
  it('points at each part when nothing is filled in', () => {
    expect(Object.keys(problems(emptyValue(form) as Group))).toEqual(
      expect.arrayContaining(['credentialSubject/countryOfOperation', 'credentialSubject/processCategory/0/code', 'credentialSubject/address/addressCountry']),
    );
  });
  it('can add materials, with lists inside lists', () => {
    const material = { name: 'Feed barley', originCountry: 'New Zealand', materialType: { name: 'Barley', code: 'BARLEY', schemeName: 'Example product list', schemeId: 'https://example.com/lists/products' }, massFraction: '70' };
    expect(problems({ ...farm, materialUsage: { materialConsumed: [material] } })).toEqual({});
    const share = (massFraction: string) => problems({ ...farm, materialUsage: { materialConsumed: [{ ...material, massFraction }] } });
    const at = 'credentialSubject/materialUsage/materialConsumed/0/massFraction';
    expect(share('101')).toEqual({ [at]: "This can't be more than 100%." });
    expect(share('-1')).toEqual({ [at]: "This can't be less than 0%." });
  });
  it('has our own words for every field, and no words for fields that are not there', () => {
    expect(withoutWords(DFR)).toEqual([]);
    expect(leftOverWords(DFR)).toEqual([]);
  });
  it('lists all 249 countries once', () => {
    expect(COUNTRIES).toHaveLength(249);
    expect(new Set(COUNTRIES.map((c) => c.label)).size).toBe(249);
  });
});
