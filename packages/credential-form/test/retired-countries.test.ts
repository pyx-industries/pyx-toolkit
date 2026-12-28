import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Firefox's Intl.DisplayNames still names nine retired ISO 3166-1 codes, each after a country that is
 * still listed. Chromium, WebKit and Node name none of them. This stands in for Firefox.
 */
const RETIRED: Record<string, string> = {
  FQ: 'Antarctica',
  NQ: 'Antarctica',
  CT: 'Kiribati',
  PC: 'Micronesia',
  JT: 'U.S. Outlying Islands',
  MI: 'U.S. Outlying Islands',
  PU: 'U.S. Outlying Islands',
  WK: 'U.S. Outlying Islands',
  PZ: 'Panama',
};

const RealDisplayNames = Intl.DisplayNames;
class FirefoxLikeDisplayNames extends RealDisplayNames {
  override of(code: string) {
    return RETIRED[code] ?? super.of(code);
  }
}

const countriesIn = async (displayNames: typeof Intl.DisplayNames) => {
  vi.stubGlobal('Intl', { ...Intl, DisplayNames: displayNames });
  vi.resetModules();
  return (await import('../src/types/lists.js')).COUNTRIES;
};
/** The form keeps the label, so a name stands for its first entry. */
const codeFor = (list: Awaited<ReturnType<typeof countriesIn>>, label: string) => list.find((c) => c.label === label)?.value.countryCode;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('the country list in a browser that still names retired codes', () => {
  it('leaves the retired codes out, so each country is listed once with its current code', async () => {
    const list = await countriesIn(FirefoxLikeDisplayNames);
    expect(codeFor(list, 'Kiribati')).toBe('KI');
    expect(codeFor(list, 'U.S. Outlying Islands')).toBe('UM');
    const codes = list.map((c) => c.value.countryCode);
    for (const code of Object.keys(RETIRED)) expect(codes).not.toContain(code);
    expect(new Set(list.map((c) => c.label)).size).toBe(list.length);
    expect(codeFor(list, 'Panama')).toBe('PA');
    expect(codeFor(list, 'Antarctica')).toBe('AQ');
    expect(codeFor(list, 'Micronesia')).toBe('FM');
  });
  it('is the same list a browser without them gives', async () => {
    const plain = await countriesIn(RealDisplayNames);
    const firefox = await countriesIn(FirefoxLikeDisplayNames);
    expect(firefox).toEqual(plain);
  });
});
