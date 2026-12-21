/** What every display template has to get right. */
import { describe, expect, it } from 'vitest';
import { DRAFT_TYPES, TYPES, type CredentialType } from '../src/types/index.js';
import { render, said } from './helpers.js';

const page = (type: CredentialType, credential: object) => {
  const { html, main } = render(type, credential);
  return { html, text: main.replace(/\s+/g, ' ') };
};
const everyDay = Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(2028, 0, 1 + i)).toISOString());

describe.each(Object.entries({ ...TYPES, ...DRAFT_TYPES }))('%s', (_key, type) => {
  it('puts every day of the year in words', () => {
    for (const validFrom of everyDay) expect(page(type, { validFrom, issuer: {} }).text).toContain(`Valid from ${said('', validFrom)} at 00:00 UTC `);
  });
  it('says which time zone a time is in', () => {
    const at = (validFrom: string) => page(type, { validFrom, issuer: {} }).text;
    expect(at('2026-12-11T09:05:00+11:00')).toContain('11 December 2026 at 09:05 UTC+11:00 ');
    expect(at('2026-12-11T09:05:00.123-03:30')).toContain('11 December 2026 at 09:05 UTC-03:30 ');
    expect(at('2026-12-11T09:05:00Z')).toContain('11 December 2026 at 09:05 UTC ');
  });
  it('names nobody but the issuer, so any site can use it', () => {
    expect(page(type, { issuer: {} }).html).not.toMatch(/pyx|https?:/i);
  });
  it('shows no raw date outside "All details", and has no long dashes', () => {
    const { html, text } = page(type, { validFrom: '2026-12-11T09:05:00Z', validUntil: '2027-01-02T00:00:00Z', issuer: {} });
    expect(text).toContain('Valid until 2 January 2027 at 00:00 UTC');
    expect(text).not.toMatch(/\d{4}-\d\d-\d\d/);
    expect(html).not.toMatch(/[–—]/);
  });
});

describe.each([
  ['dpp', TYPES.dpp, (m: object) => ({ materialProvenance: [m] })],
  ['dfr', TYPES.dfr, (m: object) => ({ materialUsage: { materialConsumed: [m] } })],
] as const)('a share in the %s', (_key, type, subject) => {
  const share = (massFraction: number) => page(type, { issuer: {}, credentialSubject: subject({ name: 'Wool', massFraction }) }).text;
  it('shows in percent, to a tenth', () => {
    for (let i = 0; i <= 1000; i += 1) expect(share(Number(`${i}e-3`))).toContain(` ${i / 10}% `);
  });
  it('shows as it is when it is finer than that, and not at all when there is none', () => {
    expect(share(0.33333)).toContain(' 0.33333 of 1 ');
    expect(share(undefined as never)).not.toMatch(/%|of 1 /);
  });
  it('sits under a plain heading', () => expect(share(0.7)).toContain(' Share by weight '));
});
