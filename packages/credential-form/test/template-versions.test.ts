/**
 * A credential signs its display template's fingerprint (a SHA-256 hash in
 * `renderMethod.digestMultibase`), so a template, once credentials point at it,
 * never changes. A changed template is a new file with the next number; the
 * old one stays byte for byte, and the types' `templateFile` moves on.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAFT_TYPES, TYPES } from '../src/types/index.js';

const read = (file: string) => readFileSync(new URL(`../assets/render-templates/${file}`, import.meta.url));
const sha256 = (file: string) => createHash('sha256').update(read(file)).digest('hex');

/** As in pyx-toolkit #51 (651e7c9), which credentials and the community app already point at. */
const V1 = {
  'untp-dcc-v1.html': '52699ca31dea1574ed45133e9eee5855f2dd5ffff6cd0781fc1fb3d4b8bcf59c',
  'untp-dcr-v1.html': '7d4bca8fc1632a79aa9dd2def75f52eaa2968fd9a1ee105e373254630a8a1841',
  'untp-dfr-v1.html': '71082283ba73f5505cc267dca5a771ca90045ce9c778a246d25f6ef9bdd6d794',
  'untp-dia-v1.html': '906cf2f9a390f2bb0d5506d4a72fb649ef1a046156541ceec06aa4b17f8c7f06',
  'untp-dpp-v1.html': '43cfb81965885ed6ce11534574d11dd30035a639e1524a08e7463ad5a912d506',
  'untp-dte-v1.html': '20ed01e8f58118fa68c30b4980add55d3ad0a4ca94746dd548059764f98e4639',
};

describe('template versions', () => {
  it.each(Object.entries(V1))('keeps %s byte for byte, so its fingerprint is unchanged', (file, hash) => {
    expect(sha256(file)).toBe(hash);
  });

  it('points each type at its newest template: v2 where quantities read in units, v1 otherwise', () => {
    const current = Object.fromEntries(Object.entries({ ...TYPES, ...DRAFT_TYPES }).map(([key, type]) => [key, type.templateFile]));
    expect(current).toEqual({
      dpp: 'untp-dpp-v2.html', dfr: 'untp-dfr-v2.html', dcc: 'untp-dcc-v2.html', dte: 'untp-dte-v2.html',
      dia: 'untp-dia-v1.html', dcr: 'untp-dcr-v1.html',
    });
  });

  it.each(['dcc', 'dfr', 'dpp', 'dte'])('makes untp-%s-v2 from v1 with only the readable units and its own name added', (key) => {
    const v1 = read(`untp-${key}-v1.html`).toString('utf8');
    const v2 = read(`untp-${key}-v2.html`).toString('utf8');
    const back = v2
      .replace(/\{\{!-- Units in short words[^\n]*\n/, '')
      .replace(/\{\{#\*inline "unit"\}\}[^\n]*\{\{\/inline\}\}\n/, '')
      .replace('{{value}} {{> unit}}', '{{value}} {{unit}}')
      .replace(`Template untp-${key}-v2.`, `Template untp-${key}-v1.`);
    expect(v2).not.toBe(v1);
    expect(back).toBe(v1);
  });
});
