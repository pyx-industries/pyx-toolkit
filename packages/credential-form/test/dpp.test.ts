import { describe, expect, it } from 'vitest';
import { check, emptyValue, readSchema, toCredential, type Group } from '../src/index.js';
import { checkType, credentialFor, render } from './helpers.js';
import { DPP } from '../src/types/dpp.js';

const form = readSchema(DPP.schema, DPP.wording);
const problems = (v: Group) => check(DPP.schema, credentialFor(DPP, v));
const yarn: Group = {
  name: 'Merino wool yarn',
  countryOfProduction: 'Australia',
  productCategory: [{ name: 'Wool yarn', code: 'YARN', schemeName: 'Example product list', schemeId: 'https://example.com/lists/products' }],
  idGranularity: 'One batch',
  id: 'https://example.com/products/1234',
  idScheme: { name: 'Example Wool Mill codes', id: 'https://example.com/products' },
  producedAtFacility: { name: 'Example Wool Mill', id: 'https://example.com/facilities/1' },
};

describe('the DPP on the shared form', () => {
  it('asks for seven things, the product itself first', () => {
    expect(form.fields().filter((f) => f.required).map((f) => f.key)).toEqual(Object.keys(yarn));
  });
  it('turns what was picked and typed into the codes the credential needs', () => {
    expect(problems(yarn)).toEqual({});
    expect(toCredential(form, yarn)).toMatchObject({
      idGranularity: 'batch',
      countryOfProduction: { countryCode: 'AU' },
      productCategory: [{ code: 'YARN', schemeId: 'https://example.com/lists/products' }],
    });
  });
  it('is refused when any one of them is missing', () => {
    for (const key of Object.keys(yarn)) {
      const { [key]: _, ...rest } = yarn;
      expect(Object.keys(problems({ ...rest, [key]: emptyValue(form.fields().find((f) => f.key === key)!) })).some((k) => k.startsWith(`credentialSubject/${key}`)), key).toBe(true);
    }
  });
  it('makes an ID for a claim, and leaves the claim out if nothing is filled in', () => {
    const claim = emptyValue(form.fields().find((f) => f.key === 'performanceClaim')!) as Group[];
    expect(toCredential(form, { ...yarn, performanceClaim: claim })).not.toHaveProperty('performanceClaim');
    const made = toCredential(form, { ...yarn, performanceClaim: [{ ...claim[0]!, name: 'Low carbon yarn' }] }) as any;
    expect(made.performanceClaim[0].id).toMatch(/^urn:uuid:[0-9a-f-]{36}$/);
  });
  checkType(DPP, /\/(unit|role|idGranularity|hazardous)$/);
  it('says codes in words, not as codes', () => {
    const { main } = render(DPP, credentialFor(DPP, { ...yarn, dimensions: { weight: { value: '2', unit: 'KGM' } }, relatedParty: [{ role: 'Brand owner', party: { name: 'Sam Example', id: 'did:web:example.com' } }] }));
    expect(main).toContain('2 kg');
    expect(main).not.toMatch(/KGM/);
    expect(main).toContain('Brand owner');
    expect(main).not.toMatch(/brandOwner/);
  });
});
