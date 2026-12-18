// Showing a record the way its issuer meant it: with the render template the record itself names in `renderMethod`
// (UNTP's RenderTemplate2024), not with a layout of our own. The template is found by its digest among the copies this
// app has, else fetched from the address in the record. A template whose digest doesn't match is never used.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { DFR_V1_TEMPLATE_DIGEST } from '@pyx-industries/dfr-issuer';
import { fetchRecord } from './fetch-guard.js';

const list = (v) => (v === undefined || v === null ? [] : [v].flat());
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  let n = BigInt(`0x${Buffer.from(bytes).toString('hex') || '0'}`), out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b) break; out = `1${out}`; }
  return out;
}
/** The SHA-256 multihash of a file, in both ways records write it: base58btc (`z...`) and base64url (`u...`). */
export function digests(bytes) {
  const mh = Buffer.concat([Buffer.from([0x12, 0x20]), createHash('sha256').update(bytes).digest()]);
  return [`z${base58(mh)}`, `u${mh.toString('base64url')}`];
}

export class NoTemplate extends Error {}

/** The first render method in a record that this app can show: an HTML template, at an address or written out. */
export function renderMethodOf(claims) {
  return list(claims?.renderMethod).find((m) => list(m?.type).includes('RenderTemplate2024') && (!m.mediaType || m.mediaType === 'text/html') && (typeof m.url === 'string' || typeof m.template === 'string')) ?? null;
}

// Pyx's DFR v1 template (known by its digest) has its own placeholders, filled from fields that Pyx's package works
// out. Every other template, v2 included, is plain Handlebars over the signed record itself, as any UNTP viewer does.
const isPyxV1 = (body) => digests(Buffer.from(body)).includes(DFR_V1_TEMPLATE_DIGEST);
// What a template may do to the frame it's shown in: no moving it elsewhere, and links open in a tab of their own.
// Every <meta and <base becomes an element that does nothing, except a plain charset or viewport tag. Nothing is
// taken out, so no new tag can form from what's left around it.
const SAFE_META = /^<meta\s+(charset="[\w-]+"|name="viewport"\s+content="[^"<>]*")\s*\/?>/i;
const tame = (page) => page.replace(/<(?=(meta|base)[\s/>])/gi, (lt, name, at) => (SAFE_META.test(page.slice(at, at + 300)) ? lt : '<x-'));
const linksOut = (page) => { const at = [/<head\b[^>]*>/i, /^\s*<!doctype[^>]*>/i].find((r) => r.test(page)); return at ? page.replace(at, '$&<base target="_blank">') : `<base target="_blank">${page}`; };
const FILL_MS = 2_000, FILL_MAX = 2_000_000, KEEP_MS = 10 * 60_000, FAILED_MS = 60_000;

export function createRenderer({ own, storageUrl, folder = new URL('../templates/', import.meta.url) }) {
  const known = new Map(); // digest -> template, for the copies this app has: its own and those in templates/
  const keep = (body) => { for (const d of digests(body)) known.set(d, body.toString('utf8')); };
  for (const t of own) keep(t);
  for (const name of readdirSync(folder).filter((n) => n.endsWith('.html'))) keep(readFileSync(new URL(name, folder)));
  const fetched = new Map(); // address and digest -> { at, p, failed }: for ten minutes, or one after a failure

  /** The template a record names, or NoTemplate with the reason in plain words. */
  async function templateFor(claims) {
    const m = renderMethodOf(claims);
    if (!m) throw new NoTemplate("The record doesn't name a template to show it with.");
    const where = typeof m.url === 'string' ? m.url : 'the record itself';
    const about = { name: typeof m.name === 'string' && m.name ? m.name : 'its template', where };
    if (typeof m.template === 'string') {
      if (m.digestMultibase && !digests(Buffer.from(m.template)).includes(m.digestMultibase)) throw new NoTemplate("The template written in the record doesn't match its own digest.");
      return { body: m.template, ...about };
    }
    if (typeof m.digestMultibase === 'string' && known.has(m.digestMultibase)) return { body: known.get(m.digestMultibase), ...about };
    const key = `${m.url} ${m.digestMultibase ?? ''}`;
    const had = fetched.get(key);
    if (!had || Date.now() - had.at > (had.failed ? FAILED_MS : KEEP_MS)) {
      const entry = { at: Date.now() };
      const p = fetchRecord(m.url, storageUrl).then(({ body }) => {
        if (m.digestMultibase && !digests(body).includes(m.digestMultibase)) throw new NoTemplate(`The template at ${m.url} has changed since the record was signed, so it isn't used.`);
        return body.toString('utf8');
      }, (e) => { throw e instanceof NoTemplate ? e : new NoTemplate(`The template at ${m.url} couldn't be loaded.`); });
      entry.p = p; p.catch(() => { entry.failed = true; });
      fetched.delete(key); fetched.set(key, entry);
      if (fetched.size > 100) fetched.delete(fetched.keys().next().value);
    }
    return { body: await fetched.get(key).p, ...about };
  }

  /** The record as a whole HTML page, filled in by its own template. `trust` is only for Pyx's v1 template. */
  function fill(body, claims, { trust, credentialUrl = '' } = {}) {
    return new Promise((ok, no) => {
      const w = new Worker(new URL('./render-worker.js', import.meta.url), { workerData: { body, claims, v1: isPyxV1(body), trust, credentialUrl, max: FILL_MAX }, resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16 } });
      const done = (f) => { clearTimeout(timer); w.terminate(); f(); };
      const timer = setTimeout(() => done(() => no(new NoTemplate("The record's template took too long to fill in, so it isn't used."))), FILL_MS);
      w.once('message', (m) => done(() => (m.html !== undefined ? ok(linksOut(tame(m.html))) : no(new NoTemplate(m.problem === 'big' ? "The record's template made a page that's far too large, so it isn't used." : "The record's template couldn't be filled in.")))));
      w.once('error', () => done(() => no(new NoTemplate("The record's template couldn't be filled in."))));
    });
  }

  return { templateFor, fill };
}
