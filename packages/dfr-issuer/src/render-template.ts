/**
 * Pyx DFR render template v1 (ADR-001).
 *
 * The template is a static HTML file hosted by the ta-dash web stack at
 * {@link DFR_V1_TEMPLATE_URL_PATH}. DFR credentials reference it via
 * `renderMethod.url` + `renderMethod.digestMultibase`. The digest is a
 * SHA-256 multihash (0x12 0x20 + 32 bytes) encoded as `u` + base64url
 * per the multibase spec.
 *
 * File location: `apps/web/public/.well-known/render-templates/dfr-v1.html`
 * (lives in the web workspace so Caddy's static file server picks it up
 * in prod and Vite serves it in dev).
 *
 * If the template file changes, the test in
 * `apps/api/test/render-template.test.ts` will fail with the new digest
 * — paste it into {@link DFR_V1_TEMPLATE_DIGEST}.
 *
 * Template field placeholders (verifiers substitute at render time):
 *   {{facilityName}}        credentialSubject.name
 *   {{facilityAddress}}     credentialSubject.address
 *   {{facilityDescription}} credentialSubject.description
 *   {{issuerDid}}           issuer.id
 *   {{issuanceDate}}        issuanceDate (ISO)
 *   {{trustClass}}          verifier-computed: 'verified' | 'unverified'
 *   {{trustLabel}}          verifier-computed label text
 *   {{credentialUrl}}       public view URL of this credential
 */

export const DFR_V1_TEMPLATE_ID = 'dfr-v1';

export const DFR_V1_TEMPLATE_URL_PATH = '/.well-known/render-templates/dfr-v1.html';

/** Multibase (base64url) + multihash (SHA-256) digest of the template file. */
export const DFR_V1_TEMPLATE_DIGEST = 'uEiBsm4jpyOTKGRAw8rKDoP1A0Yu70NPFo19A40fm0UK8Qw';

/**
 * DFR template v2. Reads the signed credential directly, so any UNTP viewer
 * can fill it in (v1 needs fields only our server makes). Plain Handlebars,
 * built-in helpers only. "All details" lists every field in the subject, so
 * fields added by an extension show without a new template.
 *
 * NOT the default yet: our own credential page has to render with Handlebars
 * first. The file must also be served with `Access-Control-Allow-Origin: *`,
 * or viewers on other sites can't load it.
 */
export const DFR_V2_TEMPLATE_URL_PATH = '/.well-known/render-templates/dfr-v2.html';

/**
 * SHA-256 multihash of dfr-v2.html in base58btc (`z...`). The UNTP Reference
 * Implementation's viewer compares the text of the digest and only writes
 * base58btc, so a base64url digest (`u...`, as v1 uses) never matches there.
 */
export const DFR_V2_TEMPLATE_DIGEST = 'zQmWL3eimFhDbZnRuvVH6jmaxgthrtGpi4nbrcQLYyxUmxj';

/**
 * Fields the verifier substitutes into the template HTML.
 *
 * Templates use two placeholder syntaxes:
 *   - `{{text}}`    — HTML-escaped. Safe for arbitrary user strings.
 *   - `{{{raw}}}`   — unescaped. Used for pre-built HTML blocks the
 *                     server assembles from arrays (functions, materials,
 *                     address rows, external credential links).
 *
 * A row's HTML field is an empty string when the source array is empty,
 * which lets the template conditionally show a section simply by rendering
 * an empty string there.
 */
export interface DfrRenderFields {
  credentialName: string;
  facilityName: string;
  facilityId: string;
  facilityDescription: string;
  countryOfOperation: string;
  issuerDid: string;
  issuerName: string;
  issuanceDate: string;
  validUntil: string;
  trustClass: 'verified' | 'unverified';
  trustLabel: string;
  credentialUrl: string;
  /** HTML — the multi-line postal address block. */
  addressHtml: string;
  /** HTML — list of facility functions (process categories). */
  functionsHtml: string;
  /** HTML — mined materials section (heading + list, or empty). */
  materialsMinedHtml: string;
  /** HTML — secondary (recycled) materials section (heading + list). */
  materialsSecondaryHtml: string;
  /** HTML — external conformity credential link list. */
  externalCredentialsHtml: string;
}

/**
 * Build a renderMethod[] entry for a DFR credential per UNTP 0.7.0
 * (RenderTemplate2024 shape — `type` is an array; `id` is not permitted;
 * see the schema's $defs.RenderTemplate2024).
 *
 * `appPublicUrl` should be the host-level base (no trailing slash).
 */
export function buildDfrRenderMethod(appPublicUrl: string): {
  type: ['RenderTemplate2024'];
  name: string;
  url: string;
  digestMultibase: string;
  mediaType: 'text/html';
} {
  const base = appPublicUrl.replace(/\/$/, '');
  return {
    type: ['RenderTemplate2024'],
    name: 'Pyx DFR v1',
    url: `${base}${DFR_V1_TEMPLATE_URL_PATH}`,
    digestMultibase: DFR_V1_TEMPLATE_DIGEST,
    mediaType: 'text/html',
  };
}

/**
 * Mustache-flavoured substitution:
 *   - `{{{key}}}` emits `fields[key]` verbatim (raw HTML).
 *   - `{{key}}`   HTML-escapes `fields[key]`.
 * Order matters — the triple-brace pass runs first so the
 * double-brace pass doesn't accidentally see `{key}}` artefacts.
 */
export function renderTemplate(html: string, fields: DfrRenderFields): string {
  const dict = fields as unknown as Record<string, string>;
  return html
    .replace(/\{\{\{(\w+)\}\}\}/g, (_, key: string) => dict[key] ?? '')
    .replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      const value = dict[key];
      return value === undefined ? '' : escapeHtml(value);
    });
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
