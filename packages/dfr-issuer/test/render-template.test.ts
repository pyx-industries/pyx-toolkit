import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  DFR_V1_TEMPLATE_DIGEST,
  DFR_V2_TEMPLATE_DIGEST,
  DFR_V2_TEMPLATE_URL_PATH,
  buildDfrRenderMethod,
  renderTemplate,
  type DfrRenderFields,
} from '../src/render-template.js';

const TEMPLATE_FILE = fileURLToPath(
  new URL('../assets/render-templates/dfr-v1.html', import.meta.url),
);

/** Mirror of the ts module's computation — kept local so a drift is visible. */
function computeMultibaseDigest(path: string): string {
  const bytes = readFileSync(path);
  const hash = createHash('sha256').update(bytes).digest();
  const multihash = Buffer.concat([Buffer.from([0x12, 0x20]), hash]);
  return 'u' + multihash.toString('base64url');
}

describe('DFR render template v1', () => {
  it('template file exists at the documented path', () => {
    const bytes = readFileSync(TEMPLATE_FILE);
    expect(bytes.length).toBeGreaterThan(0);
  });

  it('apps can find the template through the package', () => {
    const exported = createRequire(import.meta.url).resolve('@pyx-industries/dfr-issuer/templates/dfr-v1.html');
    expect(computeMultibaseDigest(exported)).toBe(DFR_V1_TEMPLATE_DIGEST);
  });

  it('DFR_V1_TEMPLATE_DIGEST matches the on-disk file', () => {
    const actual = computeMultibaseDigest(TEMPLATE_FILE);
    // If this fails, copy `actual` into DFR_V1_TEMPLATE_DIGEST and re-run.
    expect(DFR_V1_TEMPLATE_DIGEST).toBe(actual);
  });

  it('template contains the expected placeholders', () => {
    const html = readFileSync(TEMPLATE_FILE, 'utf8');
    for (const key of [
      'credentialName',
      'facilityName',
      'facilityId',
      'facilityDescription',
      'countryOfOperation',
      'issuerDid',
      'issuerName',
      'issuanceDate',
      'trustClass',
      'trustLabel',
      'credentialUrl',
    ]) {
      expect(html, `template missing {{${key}}}`).toContain(`{{${key}}}`);
    }
    for (const key of [
      'addressHtml',
      'functionsHtml',
      'materialsMinedHtml',
      'materialsSecondaryHtml',
      'externalCredentialsHtml',
    ]) {
      expect(html, `template missing {{{${key}}}}`).toContain(`{{{${key}}}}`);
    }
  });

  it('buildDfrRenderMethod composes url + digest correctly', () => {
    const rm = buildDfrRenderMethod('https://community.pyx.io');
    expect(rm.url).toBe(`https://community.pyx.io${DFR_V2_TEMPLATE_URL_PATH}`);
    expect(rm.digestMultibase).toBe(DFR_V2_TEMPLATE_DIGEST);
    expect(rm.mediaType).toBe('text/html');
  });

  it('buildDfrRenderMethod strips a trailing slash on APP_PUBLIC_URL', () => {
    const rm = buildDfrRenderMethod('http://localhost:3000/');
    expect(rm.url).toBe(`http://localhost:3000${DFR_V2_TEMPLATE_URL_PATH}`);
  });

  function emptyFields(overrides: Partial<DfrRenderFields> = {}): DfrRenderFields {
    return {
      credentialName: '',
      facilityName: '',
      facilityId: '',
      facilityDescription: '',
      countryOfOperation: '',
      issuerDid: '',
      issuerName: '',
      issuanceDate: '',
      validUntil: '',
      trustClass: 'unverified',
      trustLabel: '',
      credentialUrl: '',
      addressHtml: '',
      functionsHtml: '',
      materialsMinedHtml: '',
      materialsSecondaryHtml: '',
      externalCredentialsHtml: '',
      ...overrides,
    };
  }

  it('renderTemplate escapes {{text}} and emits {{{raw}}} verbatim', () => {
    const html = '<p>{{facilityName}}</p><div>{{{addressHtml}}}</div>';
    const fields = emptyFields({
      facilityName: "Alice's <farm>",
      addressHtml: '<address>1 Rural Rd<br/>Byron Bay</address>',
    });
    const rendered = renderTemplate(html, fields);
    expect(rendered).toBe(
      "<p>Alice&#39;s &lt;farm&gt;</p><div><address>1 Rural Rd<br/>Byron Bay</address></div>",
    );
  });

  it('renderTemplate leaves unknown placeholders empty (both brace flavours)', () => {
    const html = '<p>{{known}}+{{unknown}}|{{{knownRaw}}}+{{{unknownRaw}}}</p>';
    const fields = emptyFields({ facilityName: '' });
    const dict = { ...fields, known: 'yes', knownRaw: '<em>yes</em>' } as unknown as DfrRenderFields;
    expect(renderTemplate(html, dict)).toBe('<p>yes+|<em>yes</em>+</p>');
  });
});
