// The web server: which address does what, who may use it, and what the browser is allowed to do with the pages.
import http from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildDfrPayload, DFR_V1_TEMPLATE_URL_PATH, DFR_V2_TEMPLATE_URL_PATH, ensureCommunityDid, issueDfr, loadAndVerifyDfr, validateDfr070 } from '@pyx-industries/dfr-issuer';
import { LoginError } from './login.js';
import { explain, outcome, RiProblem } from './ri.js';
import { fetchRecord, FetchRefused, MAX_BYTES } from './fetch-guard.js';
import { details, didPage, NotARecord, readRecord, unlock } from './record.js';
import { readForm, toInput } from './form.js';
import { createRenderer, NoTemplate } from './render.js';
import * as pages from './pages.js';

const asset = (name, type) => ({ body: readFileSync(new URL(`../public/${name}`, import.meta.url)), type });
const maybe = (name, type) => { try { return asset(name, type); } catch { return undefined; } }; // the footer's logo, which may be taken out
const template = (name) => ({ body: readFileSync(new URL(import.meta.resolve(`@pyx-industries/dfr-issuer/templates/${name}`))), type: 'text/html; charset=utf-8' });
const ASSETS = { '/style.css': asset('style.css', 'text/css; charset=utf-8'), '/app.js': asset('app.js', 'text/javascript; charset=utf-8'), '/icon.svg': asset('icon.svg', 'image/svg+xml') };
const logo = maybe('pyx-logo.svg', 'image/svg+xml');
if (logo) ASSETS['/pyx-logo.svg'] = logo;
// Signed into every record: viewers on other sites load this to show the record, so it's open to all.
const TEMPLATES = { [DFR_V1_TEMPLATE_URL_PATH]: template('dfr-v1.html'), [DFR_V2_TEMPLATE_URL_PATH]: template('dfr-v2.html') };
// A record shown with its own template is a page from somewhere else: it gets no scripts, nothing from other sites, and only this app may frame it.
const VIEW = { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; sandbox allow-popups allow-popups-to-escape-sandbox", 'x-frame-options': 'SAMEORIGIN' };
const NEXT = /^\/(library|issue|bring|did|records\/[\w-]{1,64})?$/, ID = /^[\w-]{1,64}$/;
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref());

class Stop extends Error { constructor(status, title, text, back, action) { super(title); Object.assign(this, { status, title, text, back, action }); } }

export function createApp(config, { store, login, ri, log = console.log }) {
  const own = new URL(config.publicUrl), secure = own.protocol === 'https:', local = /(^|\.)localhost$|^127\./.test(own.hostname);
  const COOKIE = 'dfr_issuer', LOGIN = 'dfr_issuer_login';
  const headers = {
    'content-security-policy': `default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; frame-src 'self'; connect-src 'self'; form-action 'self' ${new URL(config.oidcIssuer).origin}; base-uri 'none'; frame-ancestors 'none'`,
    'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin', 'permissions-policy': 'camera=(), geolocation=(), microphone=()', 'cache-control': 'no-store',
    ...(secure ? { 'strict-transport-security': 'max-age=31536000' } : {}),
  };
  const secrets = [config.riClientSecret, config.oidcClientSecret, config.sessionSecret];
  const clean = (t) => secrets.reduce((s, x) => s.replaceAll(x, '[secret]'), String(t)).replace(/eyJ[\w.-]+/g, '[token]');
  const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
  const running = new Map(); // what's being made right now, so a second press waits for the first one
  const once = (key, make) => { let p = running.get(key); if (!p) { p = make().finally(() => running.delete(key)); running.set(key, p); } return p; };
  const inTime = (p, ms, text) => Promise.race([p, sleep(ms).then(() => { throw new RiProblem(text); })]);

  const renderer = createRenderer({ own: Object.values(TEMPLATES).map((t) => t.body), storageUrl: config.storageUrl });
  /** The record filled in by the template it names, or NoTemplate with the reason. */
  async function shown(claims, trust, credentialUrl) {
    const t = await renderer.templateFor(claims);
    return { html: await renderer.fill(t.body, claims, { trust, credentialUrl }), name: t.name, where: t.where };
  }
  const look = (src, p) => p.then((v) => ({ src, name: v.name, where: v.where }), (e) => ({ problem: e instanceof NoTemplate ? e.message : "The record's template couldn't be used." }));
  const notShown = (e) => { if (e instanceof NoTemplate) return `<!doctype html><meta charset="utf-8"><title>Not shown</title><p style="font-family:system-ui,sans-serif">${pages.esc(e.message)}</p>`; throw e; };

  const user = () => { const o = store.organisation(); return { id: 'this-server', username: o.slug, displayName: o.name }; };
  const didConfig = { didHost: config.didHost, aliasSlugPrefix: null };
  const ownDids = async () => (await ri.client.listDids()).filter((d) => d.type === 'MANAGED');

  async function makeDid(name) {
    if (!(await ownDids()).length) {
      const base = name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-$/, '') || 'organisation';
      const make = (alias) => ri.client.createManagedDid({ alias, name, description: `DID of ${name}` });
      // The signer can still know a name from before, for instance after a first try that failed halfway.
      try { await make(base); } catch (e) { if (!/^RI 409/.test(e.message)) throw e; await make(`${base}-${randomBytes(3).toString('hex')}`); }
      store.saveOrganisation(name, base);
    } else store.saveOrganisation(name, 'this-server');
    await ensureCommunityDid({ prisma: store.prisma, riClient: ri.client, user: user(), config: didConfig });
  }

  async function issue(values, key) {
    const input = toInput(values, store.did().did), organisation = user();
    const check = validateDfr070(buildDfrPayload({ issuerDid: store.did().did, issuerName: organisation.displayName, appPublicUrl: config.publicUrl, input }));
    if (!check.valid) throw new RiProblem(`This doesn't fit the UN's rules for a facility record: ${check.errors.slice(0, 3).map((e) => `${e.instancePath} ${e.message}`).join('; ')}`);
    const { credentialId } = await issueDfr({ prisma: store.prisma, riClient: ri.client, user: organisation, appPublicUrl: config.publicUrl, config: didConfig, input, retryKey: key });
    store.savePress(key, credentialId);
    await ri.startCheck(credentialId).catch((e) => log(`the first check didn't start: ${clean(e.message)}`));
    return credentialId;
  }

  async function bringOver({ file, link }) {
    let bytes, source;
    if (file) { bytes = file.bytes; source = file.name; } else { bytes = (await fetchRecord(link, config.storageUrl)).body; source = link; }
    const { claims, type, file: opened } = readRecord(bytes);
    const signedId = String(claims.id ?? '').split('/').pop(), issued = store.issuedBySignedId(signedId);
    if (issued?.credentialId) {
      const mine = await ri.record(issued.credentialId).then((r) => ri.file(r.storageUri)).then(readRecord).catch(() => null);
      if (mine?.file.id === opened.id) return { id: issued.credentialId, notice: 'own' };
    }
    const body = Buffer.from(JSON.stringify(opened)), sha = sha256(opened.id);
    let row = store.broughtBySha(sha);
    if (row?.recordId && await ri.record(row.recordId).then(() => true, (e) => { if (e.status === 404) return false; throw e; })) return { id: row.recordId, notice: 'already' };
    if (!row) { store.saveBrought({ id: randomUUID(), sha256: sha, body, source: source.slice(0, 2000) }); row = store.broughtBySha(sha); }
    const name = String(claims.name || [claims.credentialSubject].flat()[0]?.name || 'Record without a name').trim().slice(0, 200);
    try {
      const made = await ri.register({ sourceUrl: `${config.internalUrl}/brought/${row.id}`, annotations: { displayName: name, declaredCredentialType: type, dateReceived: new Date().toISOString().slice(0, 10), notes: `Brought over from ${source}`.slice(0, 2000) }, tags: ['brought-over'] }, row.id);
      store.setBroughtRecord(row.id, made.id);
      return { id: made.id, notice: 'new' };
    } catch (e) {
      const there = e.body?.code === 'DUPLICATE_CREDENTIAL' && e.location?.split('/').pop();
      if (there) { store.setBroughtRecord(row.id, there); return { id: there, notice: 'already' }; }
      if (e.body?.code === 'IDEMPOTENCY_KEY_IN_FLIGHT') throw new RiProblem('This record is being brought over right now. Look in your library in a moment.');
      throw e;
    }
  }

  const NOTICE = { issued: 'The record is signed and in your library', new: 'The record is in your library', already: 'This record was already in your library, so nothing was added', own: 'You issued this record here, so it was already in your library' };
  const row = (r) => ({ id: r.id, own: r.origin === 'native', name: r.annotations?.displayName || r.credential?.name || 'Record without a name', type: r.credential?.credentialType, facility: r.credential?.subjectName, issuer: r.credential?.issuerName, issuerDid: r.credential?.issuerDid, date: r.issuedAt ?? r.createdAt, outcome: outcome(r) });

  async function recordPage(who, id, notice) {
    const r = await ri.record(id), b = row(r), issued = store.issuedByCredentialId(id), brought = store.broughtByRecord(id);
    let d = null, unread = '', claims = null;
    if (!r.storageUri) unread = "Your RI has no readable copy of this record, so there's nothing to show.";
    else try { claims = await claimsOf(r); d = details(claims); } catch (e) { unread = e instanceof RiProblem || e instanceof NotARecord ? e.message : "The stored copy of this record can't be opened."; }
    const from = /^https?:/.test(brought?.source ?? '') ? brought.source : null;
    const fileUrl = b.own ? (r.encrypted ? null : r.storageUri) : from;
    const shareUrl = issued ? `${config.publicUrl}/credentials/dfr/${issued.signedId}` : fileUrl;
    const signer = didPage(d?.issuerDid ?? r.credential?.issuerDid);
    return pages.record({
      ...b, who, notice: NOTICE[notice], unread, rows: d?.rows ?? [], look: claims ? await look(`/records/${id}/view`, shown(claims, trustOf(b.outcome))) : null, shareUrl, fileUrl, local: b.own && local, playgroundUrl: config.playgroundUrl,
      technical: d ? technical(d) : [],
      depends: b.own ? [] : [signer && ['The DID page, with the public key', signer], ...(d?.statusLists ?? []).map((s) => ['The status list, which says whether it has been cancelled', s])].filter(Boolean),
    });
  }
  const claimsOf = async (r) => readRecord(unlock(await ri.file(r.storageUri), r.decryptionKey)).claims;
  const trustOf = (o) => ({ class: o.kind === 'ok' ? 'verified' : 'unverified', label: o.label });
  const technical = (d) => [['Signed by', d.issuerName], ["The signer's DID", d.issuerDid], ['Valid from', d.validFrom], ['Valid until', d.validUntil], ["The record's ID", d.id], ...d.statusLists.map((s) => ['Status list', s])].filter(([, v]) => v);

  const recent = new Map(); // the open page asks the RI at most once every ten seconds for one record
  async function sharedPage(signedId) {
    const row = store.issuedBySignedId(signedId);
    if (!row?.credentialId) throw new Stop(404, 'There is no record here', 'Check the link. It has to be copied completely.', '/', 'To the front page');
    const had = recent.get(signedId);
    if (had && Date.now() - had.at < 10_000) return had.page;
    const page = loadAndVerifyDfr(store.prisma, signedId, config.publicUrl, ri.client).then(async (v) => {
      const d = details(v.claims), credentialUrl = `${config.publicUrl}/credentials/dfr/${signedId}`;
      const own = shown(v.claims, { class: v.trust.status === 'verified' ? 'verified' : 'unverified', label: v.trust.label }, credentialUrl);
      own.catch(() => {});
      return { name: row.credentialName, own, body: pages.shared({ name: row.credentialName, trust: v.trust, at: new Date().toISOString(), rows: d.rows, technical: technical(d), look: await look(`${new URL(credentialUrl).pathname}/view`, own) }) };
    });
    recent.set(signedId, { at: Date.now(), page }); page.catch(() => recent.delete(signedId));
    if (recent.size > 500) recent.delete(recent.keys().next().value);
    return page;
  }

  async function readBody(req, max) {
    const parts = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > max) throw new Stop(413, 'That file is too large', 'A record is much smaller than 1 MB, so this is probably another file.', req.url, 'Go back'); parts.push(c); }
    const type = req.headers['content-type'] ?? '';
    if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type)) throw new Stop(415, "This form can't be read", 'Open the page again and use the form on it.');
    try { return await new Response(Buffer.concat(parts), { headers: { 'content-type': type } }).formData(); } catch { throw new Stop(400, "This form can't be read", 'Open the page again and send the form once more.'); }
  }

  async function handle(req, res) {
    const url = new URL(req.url, own), path = url.pathname, get = req.method === 'GET' || req.method === 'HEAD';
    const send = (status, body, type = 'text/html; charset=utf-8', more = {}) => { res.writeHead(status, { ...headers, 'content-type': type, ...more }); res.end(req.method === 'HEAD' ? undefined : body); };
    const go = (to, cookies) => { res.writeHead(303, { ...headers, location: to, ...(cookies ? { 'set-cookie': cookies } : {}) }); res.end(); };
    if (get && path === '/healthz') return send(200, 'ok', 'text/plain');

    const cookies = Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter((c) => c.length === 2));
    let who = null;
    const page = (title, body, { status = 200, refresh } = {}) => send(status, pages.layout({ title, who, here: path, body, refresh }));
    try {
      // Only the RI comes for these, over the kit's own network.
      if (req.headers.host === new URL(config.internalUrl).host && config.internalUrl !== config.publicUrl) {
        const b = get && path.startsWith('/brought/') && store.brought(path.slice(9));
        return b ? send(200, Buffer.from(b.body), 'application/json') : send(404, 'Not found', 'text/plain');
      }
      // Any other name for this server is turned away, so another site can't point its own name at it.
      if (req.headers.host !== own.host) return get ? go(config.publicUrl + (NEXT.test(path) ? path : '/')) : send(421, 'Wrong address', 'text/plain');

      const open = ASSETS[path] ?? TEMPLATES[path];
      if (get && open) return send(200, open.body, open.type, { 'cache-control': 'no-cache', ...(TEMPLATES[path] ? { 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}) });

      who = login.who(cookies[COOKIE]);
      if (get && path === '/sign-in') {
        const next = url.searchParams.get('next') ?? '/', l = await login.start(NEXT.test(next) ? next : '/');
        return go(l.url, [cookie(LOGIN, l.cookie, 600)]);
      }
      if (get && path === '/auth/callback') {
        const s = await login.finish(url.searchParams, cookies[LOGIN]);
        return go(s.next, [cookie(COOKIE, s.token, s.seconds), cookie(LOGIN, '', 0)]);
      }
      if (get && path === '/signed-out') return page('Signed out', pages.signedOut({ noAnswer: url.searchParams.has('login-server') }));
      const shared = /^\/credentials\/dfr\/([\w-]{1,64})(\/view)?$/.exec(path);
      if (get && shared && shared[2]) { const s = await sharedPage(shared[1]); return send(200, await s.own.then((v) => v.html, notShown), 'text/html; charset=utf-8', VIEW); }
      if (get && shared) { const s = await sharedPage(shared[1]); return page(s.name, s.body); }

      // From here on only for the owners.
      if (!who) {
        if (get && path.endsWith('/result')) return send(401, '', 'text/plain');
        const lost = "You were signed out in the meantime. Sign in and send the form again.";
        return page('Sign in', pages.signIn({ next: NEXT.test(path) ? path : '/', problem: get ? '' : lost }), { status: get && path === '/' ? 200 : 401 });
      }
      let form = null;
      if (!get) {
        if (req.method !== 'POST') throw new Stop(405, "That doesn't work here", 'Use the buttons on the pages.');
        if (req.headers.origin !== own.origin) throw new Stop(403, 'This came from another page', "Forms only work from this app's own pages. Nothing was done.");
        form = await readBody(req, path === '/bring' ? MAX_BYTES + 10_000 : 100_000);
        if (!login.sameForm(who, form.get('csrf'))) throw new Stop(403, 'This form is out of date', 'You signed in again after you opened it. Open the page again. Nothing was done.');
        if (path === '/sign-out') { const to = await login.end(cookies[COOKIE]); return go(to, [cookie(COOKIE, '', 0)]); }
      }
      if (!who.allowed) return page("This account can't issue records", pages.wrongGroup({ who, group: config.ownerGroup }), { status: 403 });

      if (get && path === '/') return go(store.did() ? '/library' : '/did');

      if (path === '/did') {
        const d = store.did(), o = store.organisation();
        if (d && o) return get ? page('Your DID', pages.did({ organisation: o.name, did: d, page: didPage(d.did), fresh: url.searchParams.has('new') })) : go('/did');
        const name = String(form?.get('organisation') ?? '').trim().replace(/\s+/g, ' ');
        const error = get ? undefined : !name ? "Fill in your organisation's name." : name.length > 100 ? 'This is too long: at most 100 characters.' : undefined;
        let existing, failed;
        try {
          if (!get && !error) { await once('did', () => makeDid(name)); return go('/did?new'); }
          existing = (await ownDids())[0]?.did;
        } catch (e) { const p = explain(e); if (!p) throw e; failed = p.message; log(`making the DID failed: ${clean(p.message)}`); }
        return page('Make your own DID', pages.makeDid({ who, name, error, existing, failed, first: url.searchParams.has('first') }), { status: failed ? 502 : error ? 422 : 200 });
      }

      if (path === '/issue') {
        const d = store.did();
        if (!d) return go('/did?first');
        const base = { who, organisation: store.organisation().name, did: d.did };
        if (get) return page('Issue a facility record', pages.issue({ ...base, press: randomUUID(), values: {} }));
        const { values, errors } = readForm(Object.fromEntries(form)), press = String(form.get('press') ?? '');
        if (Object.keys(errors).length || !/^[\w-]{36}$/.test(press)) return page('Issue a facility record', pages.issue({ ...base, press: /^[\w-]{36}$/.test(press) ? press : randomUUID(), values, errors }), { status: 422 });
        // The same press with the same contents is the same record, however often it arrives.
        const key = sha256(JSON.stringify([press, values])), done = store.pressed(key);
        if (done) return go(`/records/${done}?done=issued`);
        try {
          const id = await inTime(once(key, () => issue(values, key)), 60_000, "Your RI didn't finish within a minute. Press the button again: if the record was signed after all, you get that same one and not a second.");
          return go(`/records/${id}?done=issued`);
        } catch (e) {
          const p = explain(e); if (!p) throw e;
          log(`issuing failed: ${clean(p.message)}`);
          return page('Issue a facility record', pages.issue({ ...base, press, values, failed: `${p.message}${/[.!?]$/.test(p.message) ? '' : '.'} What you typed is still here.` }), { status: 502 });
        }
      }

      if (get && path === '/library') {
        const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100), low = q.toLowerCase();
        try {
          const l = await ri.library(), all = l.records.map(row);
          const rows = low ? all.filter((r) => [r.name, r.facility, r.issuer, r.issuerDid].some((t) => t?.toLowerCase().includes(low))) : all;
          return page('Library', pages.library({ rows, total: all.length, q, unreadable: l.unreadable, more: l.more }));
        } catch (e) { const p = explain(e); if (!p) throw e; return page('Library', pages.library({ rows: [], total: 0, q, problem: p.message }), { status: 502 }); }
      }

      const one = /^\/records\/([^/]+)(\/(result|check|download|view))?$/.exec(path);
      if (one && ID.test(one[1])) {
        const [, id, , what] = one;
        if (get && !what) { const body = await recordPage(who, id, url.searchParams.get('done')); return page('Record', body, { refresh: String(body).includes('data-every=') ? 10 : String(body).includes('data-poll=') ? 3 : 0 }); }
        if (get && what === 'result') { const r = await ri.record(id); return send(200, String(pages.result({ id, outcome: outcome(r) }))); }
        if (!get && what === 'check') { await ri.startCheck(id); return go(`/records/${id}`); }
        if (get && what === 'view') {
          const r = await ri.record(id);
          if (!r.storageUri) throw new Stop(404, "There's nothing to show", 'Your RI has no copy of this record.', `/records/${id}`, 'Back to the record');
          return send(200, await shown(await claimsOf(r), trustOf(outcome(r))).then((v) => v.html, notShown), 'text/html; charset=utf-8', VIEW);
        }
        if (get && what === 'download') {
          const r = await ri.record(id);
          if (!r.storageUri) throw new Stop(404, "There's no file to download", 'Your RI has no copy of this record.', `/records/${id}`, 'Back to the record');
          const name = (row(r).name.normalize('NFKD').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'record').toLowerCase();
          return send(200, unlock(await ri.file(r.storageUri), r.decryptionKey), 'application/json', { 'content-disposition': `attachment; filename="${name}.json"` });
        }
      }

      if (path === '/bring') {
        if (get) return page('Bring over a record', pages.bring({ who }));
        const given = form.get('file'), link = String(form.get('link') ?? '').trim(), hasFile = given && typeof given !== 'string' && given.size > 0;
        let failed;
        if (hasFile && link) failed = 'You chose a file and typed a link too. Use one of the two.';
        else if (!hasFile && !link) failed = 'Choose a file, or paste a link.';
        else try {
          const file = hasFile ? { bytes: Buffer.from(await given.arrayBuffer()), name: given.name } : null;
          const r = await once(`bring:${file ? sha256(file.bytes) : link}`, () => bringOver({ file, link }));
          return go(`/records/${r.id}?done=${r.notice}`);
        } catch (e) { const p = e instanceof FetchRefused || e instanceof NotARecord ? e : explain(e); if (!p) throw e; failed = p.message; }
        return page('Bring over a record', pages.bring({ who, link, failed }), { status: 422 });
      }
      throw new Stop(404, "This page doesn't exist", 'Check the address, or go back to the library.');
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (e instanceof LoginError) return page('Sign in', pages.signIn({ next: '/', problem: e.message }), { status: 502 });
      const p = e instanceof Stop ? e : explain(e);
      if (p) return page(p.title ?? "That didn't work", pages.problem({ title: p.title ?? "That didn't work", text: p.text ?? p.message, back: p.back, action: p.action }), { status: p.title ? p.status : p.status === 404 ? 404 : 502 });
      log(`error on ${req.method} ${path}: ${clean(e?.stack ?? e)}`);
      return page('Something went wrong', pages.problem({ title: 'Something went wrong in this app', text: 'It may not have done what you asked. Look in your library first, and then try again.' }), { status: 500 });
    }
  }

  const server = http.createServer({ requestTimeout: 60_000, headersTimeout: 20_000, maxHeaderSize: 32_768 }, (req, res) => handle(req, res).catch((e) => { log(`error: ${clean(e?.stack ?? e)}`); res.destroy(); }));
  // setup-run.js makes the DID and the first records with these, from the command line. No address of the server leads to them.
  return Object.assign(server, { makeDid, issue });
}
