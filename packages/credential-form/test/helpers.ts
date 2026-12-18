/** What the tests of every type share: fill in the whole form, and see what its template shows. */
import Handlebars from 'handlebars';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCredential, check, emptyValue, readSchema, toCredential, type Field } from '../src/index.js';
import type { CredentialType as Type } from '../src/types/index.js';

/** Every field someone can reach, by path. */
export function everyField(f: Field, depth = 0, seen = new Map<string, Field>()): Map<string, Field> {
  if (f.kind === 'list') everyField(f.item()!, depth, seen);
  const inside = f.kind === 'either' ? f.options() : f.kind === 'group' ? f.fields() : [];
  if (depth < 9) for (const c of inside) if (!seen.has(c.path)) everyField(c, depth + 1, seen.set(c.path, c));
  return seen;
}

/** Fields still using the schema's own wording, which is written for developers. */
export const withoutWords = (type: Type) =>
  [...everyField(readSchema(type.schema, type.wording)).keys()].filter((path) => type.wording[path]?.help === undefined);

/** Wording for fields that don't exist, such as after a typo. */
export const leftOverWords = (type: Type) => {
  const inAList = new Set(everyField(readSchema(type.schema, {})).keys());
  return Object.keys(type.wording).filter((path) => path && !inAList.has(path));
};

/** Fills in every field with something different, the way a person would. */
export function fillEverything(f: Field, n = { next: 1 }): any {
  if (f.kind === 'group') return { ...(emptyValue(f) as object), ...Object.fromEntries(f.fields().map((c) => [c.key, fillEverything(c, n)])) };
  // One of each kind, where there's a choice.
  if (f.item()?.kind === 'either') return f.item()!.options().map((o) => ({ [o.key]: fillEverything(o, n) }));
  if (f.kind === 'list') return [fillEverything(f.item()!, n)];
  if (f.kind === 'choice') return f.choices[0];
  const i = n.next++;
  if (f.kind === 'pick') return f.choices[i % f.choices.length];
  if (f.key === 'unit') return `U${i}`; // a code, so no spaces
  return { url: `https://example.com/${f.key}/${i}`, date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, datetime: '2026-12-11T09:00', number: f.key === 'rank' ? String(i) : f.percent ? `${i % 100}.5` : `0.${i + 100}`, yesno: 'yes', file: 'iVBORw0KGgo=' }[f.kind as string] ?? `${f.label} ${i}`;
}

export const credentialFor = (type: Type, value: unknown) =>
  buildCredential({
    schema: type.schema,
    id: 'urn:uuid:x',
    name: 'Test',
    issuer: { id: 'did:web:example.com', name: 'Example' },
    subject: toCredential(readSchema(type.schema, type.wording), value as never),
  });

const compiled = new Map<string, (credential: unknown) => string>();

/** The template filled in: everything above "All details", and the whole page. */
export function render(type: Type, credential: unknown) {
  const file = new URL(`../assets/render-templates/${type.templateFile}`, import.meta.url);
  const fill = compiled.get(file.href) ?? Handlebars.compile(readFileSync(file, 'utf8'));
  compiled.set(file.href, fill);
  const html = fill(credential);
  const text = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<img [^>]*?alt="([^"]*)"[^>]*>/g, '$1').replace(/<[^>]+>/g, '\n').replace(/&#x3D;/g, '=').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
  return { html, main: text(html.split('<details class="all">')[0]!), whole: text(html) };
}

/** Everything in a credential's subject, as [where, value]. */
export function values(v: unknown, at = ''): [string, string][] {
  if (v === null || typeof v !== 'object') return [[at, String(v)]];
  return Object.entries(v).flatMap(([k, x]) => values(x, Array.isArray(v) ? at : `${at}/${k}`));
}

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
/** How a template should put a value: dates in words, shares in percent, the rest as it is. */
export function said(at: string, value: string): string {
  if (/assFraction$/.test(at)) return `${Math.round(Number(value) * 1000) / 10}%`;
  const date = /^(\d{4})-(\d\d)-(\d\d)(?:T|$)/.exec(value);
  return date ? `${Number(date[3])} ${MONTHS[Number(date[2]) - 1]} ${date[1]}` : value;
}

/** Parts that are for machines, or for looking a code up. They stay in "All details". */
const FOR_MACHINES = /\/(type|schemeId|schemeName|mediaType|linkType|digestMultibase|imageData|countryCode)$|\/(metric|conformityTopic)\/id$|\/(performanceClaim|conformityAssessment)\/id$|\/(productCategory|materialType|industryCategory)\/definition$|^\/id$/;

/** The checks every type should pass. `inWords` names the codes its template turns into words. */
export function checkType(type: Type, inWords: RegExp, fewest = 30) {
  it('has our own words for every field, and no words for fields that are not there', () => {
    expect(withoutWords(type)).toEqual([]);
    expect(leftOverWords(type)).toEqual([]);
  });
  describe('with every field filled in', () => {
    const everything = credentialFor(type, fillEverything(readSchema(type.schema, type.wording)));
    const page = render(type, everything);
    const all = values(everything.credentialSubject);
    it('is a valid credential', () => {
      expect(all.length).toBeGreaterThan(fewest);
      expect(check(type.schema, everything)).toEqual({});
    });
    it('shows everything in "All details"', () => expect(all.filter(([, v]) => !page.whole.includes(v))).toEqual([]));
    it('shows what people look for without opening that', () => {
      expect(all.filter(([at, v]) => !FOR_MACHINES.test(at) && !inWords.test(at) && !page.main.includes(said(at, v)))).toEqual([]);
    });
  });
}
