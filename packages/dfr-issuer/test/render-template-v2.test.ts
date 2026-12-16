import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Handlebars from 'handlebars';
import { DFR_V2_TEMPLATE_DIGEST } from '../src/render-template.js';
import { buildDfrPayload } from '../src/build-dfr-payload.js';

const FILE = fileURLToPath(new URL('../assets/render-templates/dfr-v2.html', import.meta.url));
const html = readFileSync(FILE, 'utf8');

function base58btc(bytes: Buffer): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt('0x' + bytes.toString('hex'));
  let out = '';
  for (; n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
  return out;
}

// What a standard UNTP viewer does: Handlebars over the raw credential.
const render = (credential: unknown) => Handlebars.compile(html)(credential);

const classification = { code: '02111', name: 'Bovine animals, live', schemeId: 'https://example.com/cpc', schemeName: 'CPC' };
const credential = () =>
  buildDfrPayload({
    issuerDid: 'did:web:example.com',
    issuerName: 'Example Farm Co',
    appPublicUrl: 'https://example.com',
    input: {
      internalName: 'not in the credential',
      credentialName: 'Example Farm facility record',
      facility: {
        id: 'https://example.com/facilities/42',
        name: 'Example Farm',
        countryOfOperationCode: 'AU',
        functions: [classification],
        address: { streetAddress: '1 Example Road', postalCode: '2000', addressLocality: 'Sydney', addressRegion: 'NSW', addressCountryCode: 'AU' },
      },
      materials: [{ materialType: classification, materialName: 'Feed barley', originCountryCode: 'AU', massFraction: 0.7 }],
      externalCredentials: [{ linkURL: 'https://example.com/cert/1', linkName: 'Example certificate' }],
    },
  }) as Record<string, unknown> & { credentialSubject: Record<string, unknown> };

describe('DFR render template v2', () => {
  it('digest matches the file, in base58btc', () => {
    const hash = createHash('sha256').update(readFileSync(FILE)).digest();
    expect(DFR_V2_TEMPLATE_DIGEST).toBe('z' + base58btc(Buffer.concat([Buffer.from([0x12, 0x20]), hash])));
  });

  it('fills in from the credential alone', () => {
    const main = render(credential()).split('<details')[0]!;
    expect(main).toContain('<h1>Example Farm</h1>');
    for (const text of ['1 Example Road', 'Bovine animals, live', 'Feed barley', 'Example certificate', 'Example Farm Co']) {
      expect(main).toContain(text);
    }
  });

  it('shows fields it has never heard of in All details', () => {
    const c = credential();
    c.credentialSubject.waterLicence = 'WL-77';
    c.credentialSubject.size = { length: { value: 5, unit: 'MTR' } };
    const details = render(c).split('<details')[1]!;
    for (const text of ['waterLicence', 'WL-77', 'length', 'MTR']) expect(details).toContain(text);
  });

  it('escapes text from the credential', () => {
    const c = credential();
    c.credentialSubject.name = '<img src=x onerror=alert(1)>';
    expect(render(c)).not.toContain('<img src=x');
  });

  it('avoids class names the RI viewer rewrites', () => {
    // It scopes page styles by replacing the words body and html in selectors.
    expect(html).not.toMatch(/\.(body|html)\b/);
  });
});
