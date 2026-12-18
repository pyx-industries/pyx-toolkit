import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { COUNTRIES, DPP, METRICS, ROLES, TOPICS } from '../src/types/index.js';

const templates = ['untp-dpp-v1.html', 'untp-dte-v1.html', 'untp-dpp-v2.html', 'untp-dte-v2.html'].map((f) => [f, readFileSync(new URL(`../assets/render-templates/${f}`, import.meta.url), 'utf8')] as const);

describe('the pick lists', () => {
  it('have each label once, since the label is what the form remembers', () => {
    for (const list of [COUNTRIES, METRICS, ROLES, TOPICS]) expect(new Set(list.map((x) => x.label)).size).toBe(list.length);
  });
  it('are as long as the official ones', () => {
    expect([TOPICS, METRICS].map((l) => l.length)).toEqual([90, 69]);
  });
  it('has every role the schema allows', () => {
    expect(ROLES.map((r) => r.value)).toEqual(DPP.schema.$defs!.PartyRole!.properties!.role!.enum);
  });
  it.each(templates)('%s has words for every role', (_name, html) => {
    for (const { value } of ROLES) expect(html).toContain(` ${value}="`);
  });
});
