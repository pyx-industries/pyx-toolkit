import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { check, emptyValue, readSchema, toCredential, type Group } from '../src/index.js';
import { checkType, credentialFor, render } from './helpers.js';
import { ASSESSORS, ATTESTATIONS, BACKING, DCC } from '../src/types/dcc.js';

const form = readSchema(DCC.schema, DCC.wording);
const problems = (v: Group) => check(DCC.schema, credentialFor(DCC, v));
const blank = emptyValue(form) as Group;
const certificate: Group = {
  ...blank,
  name: 'Responsible wool certificate',
  attestationType: 'Certificate',
  issuedToParty: { name: 'Example Wool Mill', id: 'did:web:example.com' },
  referenceScheme: { name: 'Example Wool Scheme', id: 'https://example.com/schemes/wool' },
  assessorLevel: 'An independent third party',
  assessmentLevel: 'Accreditation, under the global arrangement',
};
const assessment: Group = {
  name: 'Recycled wool check',
  assessmentDate: '2026-11-18',
  conformance: 'yes',
  conformityTopic: ['Recycled Material Integration'],
  assessmentCriteria: [{ name: 'Example criterion', id: 'https://example.com/criteria/1' }],
  assessedPerformance: [{}],
};
const withAssessment = (more: Group = {}) => {
  const [empty] = emptyValue(form.fields().find((f) => f.key === 'conformityAssessment')!) as Group[];
  return { ...certificate, conformityAssessment: [{ ...empty, ...assessment, ...more }] };
};

describe('the DCC on the shared form', () => {
  it('asks for six things and makes the ID itself', () => {
    expect(form.fields().filter((f) => f.required).map((f) => f.key)).toEqual(['name', 'attestationType', 'issuedToParty', 'referenceScheme', 'assessorLevel', 'assessmentLevel']);
    expect(problems(certificate)).toEqual({});
    expect((toCredential(form, certificate) as any).id).toMatch(/^urn:uuid:/);
  });
  it('has plain words for every code the schema allows, and no others', () => {
    const codes = (key: string) => DCC.schema.$defs!.ConformityAttestation!.properties![key]!.enum!;
    for (const [list, key] of [[ATTESTATIONS, 'attestationType'], [ASSESSORS, 'assessorLevel'], [BACKING, 'assessmentLevel']] as const) {
      expect(list.map((x) => x.value).sort()).toEqual([...codes(key)].sort());
    }
  });
  it('can say what was assessed, and whether it passed', () => {
    expect(problems(withAssessment())).toEqual({});
    expect(Object.keys(problems(withAssessment({ assessmentDate: '' })))).toEqual(['credentialSubject/conformityAssessment/0/assessmentDate']);
    const shown = (conformance: string) => render(DCC, credentialFor(DCC, withAssessment({ conformance }))).main;
    expect(shown('yes')).toContain('Passed');
    expect(shown('no')).toContain('Did not pass');
    expect(shown('')).not.toMatch(/Passed|Did not pass/);
  });
  it('says the same words in the template as in the form', () => {
    const html = readFileSync(new URL('../assets/render-templates/untp-dcc-v1.html', import.meta.url), 'utf8');
    for (const { value, label } of [...ATTESTATIONS, ...ASSESSORS, ...BACKING]) expect(html.includes(` ${value}="${label}"`) || html.includes(`[${value}]="${label}"`), value).toBe(true);
  });
  checkType(DCC, /\/(unit|attestationType|assessorLevel|assessmentLevel|conformance|idVerifiedByCAB)$/);
});
