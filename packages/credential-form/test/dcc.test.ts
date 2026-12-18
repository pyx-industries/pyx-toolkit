import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCredential, check, emptyValue, readSchema, toCredential, type Group } from '../src/index.js';
import { checkType, credentialFor, leftOverWords, render, withoutWords } from './helpers.js';
import { ASSESSORS, ATTESTATIONS, BACKING, DCC, DCC_SELF_DECLARATION, SELF_DECLARED, selfDeclarationProblems } from '../src/types/dcc.js';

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

describe('the DCC as a self-declaration', () => {
  const self = readSchema(DCC_SELF_DECLARATION.schema, DCC_SELF_DECLARATION.wording);
  const issuer = { id: 'did:web:example.com', name: 'Example Wool Mill' };
  const declaration: Group = {
    ...(emptyValue(self) as Group),
    name: 'Declaration of recycled wool content',
    issuedToParty: { name: issuer.name, id: issuer.id },
    referenceScheme: { name: 'Example Wool Scheme', id: 'https://example.com/schemes/wool' },
  };
  const made = (v: Group) => buildCredential({ schema: DCC_SELF_DECLARATION.schema, id: 'urn:uuid:x', name: 'Test', issuer, subject: toCredential(self, v) });

  it("doesn't ask what kind it is, who assessed it or who backs that", () => {
    const keys = self.fields().map((f) => f.key);
    for (const key of Object.keys(SELF_DECLARED)) expect(keys).not.toContain(key);
    expect(self.fields().filter((f) => f.required).map((f) => f.key)).toEqual(['name', 'issuedToParty', 'referenceScheme']);
  });
  it('fills in a first-party declaration, which is a valid DCC', () => {
    const credential = made(declaration);
    expect(credential.credentialSubject).toMatchObject({ attestationType: 'declaration', assessorLevel: 'self', assessmentLevel: 'no-endorsement' });
    expect(check(DCC_SELF_DECLARATION.schema, credential)).toEqual({});
    expect(check(DCC.schema, credential)).toEqual({});
    expect(selfDeclarationProblems(credential)).toEqual({});
  });
  it("can't be made to say it is a certificate, or that someone else checked it", () => {
    for (const [key, value] of [['attestationType', 'certification'], ['assessorLevel', '3rdParty'], ['assessmentLevel', 'authority-globalmra']]) {
      const credential = made(declaration) as { credentialSubject: Record<string, unknown> };
      credential.credentialSubject[key!] = value;
      expect(Object.keys(check(DCC_SELF_DECLARATION.schema, credential)), key).toEqual([`credentialSubject/${key}`]);
    }
  });
  it('has to be issued to the issuer itself', () => {
    expect(selfDeclarationProblems(made({ ...declaration, issuedToParty: { name: 'Someone else', id: 'did:web:someone.example.com' } }))).toEqual({
      'credentialSubject/issuedToParty/id': "For a self-declaration this has to be your own ID, the same as the issuer's.",
    });
  });
  it('shows on the DCC page as a declaration by the organisation itself', () => {
    const { main } = render(DCC, made(declaration));
    expect(main).toContain('Declaration');
    expect(main).toContain('The organisation itself');
    expect(main).not.toMatch(/Certificate\b/);
  });
  it('leaves the plain DCC as it was', () => {
    expect(form.fields().map((f) => f.key)).toContain('attestationType');
    expect(DCC.schema.$defs!.ConformityAttestation!.properties!.attestationType).not.toHaveProperty('const');
  });
  it('has our own words for every field, and no words for fields that are not there', () => {
    expect(withoutWords(DCC_SELF_DECLARATION)).toEqual([]);
    expect(leftOverWords(DCC_SELF_DECLARATION)).toEqual([]);
  });
});
