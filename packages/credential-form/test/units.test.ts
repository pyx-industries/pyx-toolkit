/** Quantities in short readable units, "500 kg" not "500 KGM", on the page only. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readableUnit, UNIT_SYMBOLS } from '../src/index.js';
import { DTE } from '../src/types/dte.js';
import { TYPES } from '../src/types/index.js';
import { credentialFor, render as page } from './helpers.js';

const render = (type: Parameters<typeof page>[0], credential: unknown) => {
  const { html, main } = page(type, credential);
  return { html, main: main.replace(/\s+/g, ' ') };
};

const made = (unit: string, value = '500') =>
  credentialFor(DTE, [{ MakeEvent: {
    name: 'Wool spun into yarn', eventDate: '2026-12-18T09:30',
    activityType: { name: 'Making', code: 'MAKE', schemeName: 'Example list of steps', schemeId: 'https://example.com/lists/steps' },
    madeAtFacility: { name: 'Demo Widgets mill', id: 'https://example.com/facilities/1' },
    inputProduct: [{ product: { name: 'Raw wool', idGranularity: 'One batch', id: 'https://example.com/products/1' }, quantity: { value, unit } }],
    outputProduct: [{ product: { name: 'Wool yarn', idGranularity: 'One batch', id: 'https://example.com/products/2' }, quantity: { value: '480', unit } }],
  } }]);

describe('readable units', () => {
  it('gives the short unit for each listed UN/ECE Rec 20 code', () => {
    expect(UNIT_SYMBOLS).toEqual({ KGM: 'kg', GRM: 'g', TNE: 't', LTR: 'L', MTR: 'm', MTK: 'm²', MTQ: 'm³', H87: 'piece(s)', EA: 'each' });
    for (const [code, unit] of Object.entries(UNIT_SYMBOLS)) expect(readableUnit(code)).toBe(unit);
  });
  it('falls back to the code itself when it is not listed', () => {
    expect(readableUnit('XYZ')).toBe('XYZ');
    expect(readableUnit('kgm')).toBe('kgm');
    expect(readableUnit('toString')).toBe('toString');
    expect(readableUnit('')).toBe('');
  });

  it('shows "500 kg" on the DTE page, keeps the code in the signed data and in "All details"', () => {
    const credential = made('KGM');
    const { html, main } = render(DTE, credential);
    expect(main).toContain('Raw wool: 500 kg');
    expect(main).toContain('Wool yarn: 480 kg');
    expect(main).not.toMatch(/KGM/);
    expect(JSON.stringify(credential)).toContain('"unit":"KGM"');
    expect(html).toContain('KGM');
  });
  it('shows an unlisted unit code as it is', () => {
    expect(render(DTE, made('XYZ', '7')).main).toContain('Raw wool: 7 XYZ');
  });
  // The templates can't import src/units.ts, so each carries the list itself: they must agree.
  it.each(['untp-dcc-v2.html', 'untp-dfr-v2.html', 'untp-dpp-v2.html', 'untp-dte-v2.html'])('%s has the same list as UNIT_SYMBOLS', (file) => {
    const html = readFileSync(new URL(`../assets/render-templates/${file}`, import.meta.url), 'utf8');
    const partial = /\{\{#\*inline "unit"\}\}\{\{> named code=unit (.*?)\}\}\{\{\/inline\}\}/.exec(html);
    expect(partial, `${file} has a "unit" partial`).not.toBeNull();
    const pairs = Object.fromEntries([...partial![1]!.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    expect(pairs).toEqual(UNIT_SYMBOLS);
    expect(html).toContain('{{value}} {{> unit}}');
  });
  it('covers every type whose template shows a quantity', () => {
    const withMeasure = Object.values(TYPES).map((t) => t.templateFile).filter((f) => readFileSync(new URL(`../assets/render-templates/${f}`, import.meta.url), 'utf8').includes('inline "measure"'));
    expect(withMeasure.sort()).toEqual(['untp-dcc-v2.html', 'untp-dfr-v2.html', 'untp-dpp-v2.html', 'untp-dte-v2.html']);
  });
});
