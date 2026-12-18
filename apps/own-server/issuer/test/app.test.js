import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openStore } from '../src/store.js';
import { readConfig } from '../src/config.js';
import { createLogin } from '../src/login.js';
import { createRi } from '../src/ri.js';
import { createApp } from '../src/server.js';
import { example } from '../src/form.js';
import { isPublicAddress } from '../src/fetch-guard.js';
import { standIn } from './stand-in.js';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

let s, store, server, base, port, logs;
before(() => { assert.ok(process.versions.node.startsWith('24'), 'these tests need Node 24'); });
async function start(env = {}) {
  s = await standIn(); logs = [];
  const free = http.createServer(); await new Promise((r) => free.listen(0, '127.0.0.1', r)); port = free.address().port; await new Promise((r) => free.close(r));
  base = `http://localhost:${port}`;
  const config = readConfig({ PORT: String(port), APP_PUBLIC_URL: base, APP_INTERNAL_URL: `http://127.0.0.1:${port}`, STORAGE_PUBLIC_URL: s.url, RI_BASE_URL: s.url, RI_PUBLIC_URL: s.url, PLAYGROUND_URL: 'http://localhost:4000', OIDC_ISSUER: `${s.url}/realm`, OIDC_CLIENT_ID: 'dfr-issuer', OIDC_CLIENT_SECRET: 'login-secret', RI_CLIENT_ID: 'ri-service-account', RI_CLIENT_SECRET: 'ri-secret', SESSION_SECRET: 'x'.repeat(40), OWNER_GROUP: 'owners', DID_HOST: 'did.localhost:8443', ...env });
  store = openStore(':memory:'); const login = createLogin(config, store);
  server = createApp(config, { store, login, ri: createRi(config, login), log: (l) => logs.push(l) });
  await new Promise((r) => server.listen(port, r));
}
const stop = () => { server?.closeAllConnections(); server?.close(); s?.close(); server = s = null; };
beforeEach(async () => { stop(); await start(); });
after(stop);

// A small browser: keeps cookies and follows redirects by hand.
function browser() {
  const jar = new Map();
  const b = {
    jar,
    async go(path, { method = 'GET', body, headers = {}, follow = true } = {}) {
      let url = new URL(path, base), r;
      for (let i = 0; i < 10; i++) {
        const mine = url.origin === base;
        r = await fetch(url, { method, body, redirect: 'manual', headers: { ...(mine ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(method === 'POST' ? { origin: base } : {}), ...headers } });
        if (mine) for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar.set(k, v); else jar.delete(k); }
        if (!follow || ![302, 303].includes(r.status)) break;
        url = new URL(r.headers.get('location'), url); method = 'GET'; body = undefined; headers = {};
      }
      return { status: r.status, at: url.pathname + url.search, headers: r.headers, text: await r.text() };
    },
    async post(page, path, values, options = {}) {
      const form = await b.go(page), hidden = Object.fromEntries([...form.text.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      return b.go(path, { method: 'POST', body: new URLSearchParams({ ...hidden, ...values }), ...options });
    },
    signIn: () => b.go('/sign-in?next=/'),
  };
  return b;
}
async function ready() { const b = browser(); await b.signIn(); await b.post('/did', '/did', { organisation: 'River & Sons' }); return b; }
const upload = async (b, bytes, name = 'record.json') => {
  const csrf = /name="csrf" value="([^"]+)"/.exec((await b.go('/bring')).text)[1], f = new FormData();
  f.set('csrf', csrf); f.set('link', ''); f.set('file', new Blob([bytes]), name);
  return b.go('/bring', { method: 'POST', body: f });
};
const old = (more = {}) => ({ type: ['DigitalFacilityRecord', 'VerifiableCredential'], id: 'https://pyx.example/credentials/dfr/1', name: 'Old record', issuer: { id: 'did:web:pyx.example:users:robin', name: 'Robin at Pyx' }, validFrom: '2026-01-02T00:00:00Z', credentialStatus: [{ statusListCredential: 'https://pyx.example/status/1' }], credentialSubject: { name: 'Old mill', id: 'https://pyx.example/f/1' }, ...more });
const natives = () => [...s.records.values()].filter((r) => r.origin === 'native').length;

test('not signed in: no page and no form works', async () => {
  const b = browser();
  for (const p of ['/library', '/issue', '/bring', '/did', '/records/rec1', '/records/rec1/download', '/records/rec1/result']) assert.equal((await b.go(p)).status, 401, p);
  for (const p of ['/issue', '/did', '/bring', '/records/rec1/check']) assert.equal((await b.go(p, { method: 'POST', body: new URLSearchParams(example) })).status, 401, p);
  assert.deepEqual(s.calls, []);
});

test('the wrong group can sign in but do nothing, and can sign out', async () => {
  s.groups = ['/visitors', '/other/owners'];
  const b = browser(), r = await b.signIn();
  assert.equal(r.status, 403); assert.match(r.text, /isn't in the group "owners"/);
  for (const p of ['/library', '/issue', '/bring', '/did']) assert.equal((await b.go(p)).status, 403, p);
  const csrf = /name="csrf" value="([^"]+)"/.exec(r.text)[1];
  assert.equal((await b.go('/issue', { method: 'POST', body: new URLSearchParams({ csrf, ...example }) })).status, 403);
  assert.deepEqual(s.calls, []);
  assert.equal((await b.go('/sign-out', { method: 'POST', body: new URLSearchParams({ csrf }) })).at, '/signed-out'); assert.equal(s.ended, 1);
});

test('signing in: state, nonce and the browser it started in are checked', async () => {
  const b = browser(), a = await b.go('/sign-in', { follow: false }), back = await fetch(a.headers.get('location'), { redirect: 'manual' }), to = new URL(back.headers.get('location'));
  const asked = new URL(a.headers.get('location')).searchParams; assert.equal(asked.get('code_challenge_method'), 'S256'); assert.ok(asked.get('nonce'));
  assert.equal((await browser().go(to.href)).status, 502, 'another browser');
  const other = new URL(to); other.searchParams.set('state', 'wrong'); assert.equal((await b.go(other.href)).status, 502, 'wrong state'); assert.ok(!b.jar.has('dfr_issuer'));
  assert.equal((await b.go(to.href)).status, 502, 'a sign-in works only once');
  s.nonce = 'wrong'; assert.match((await b.signIn()).text, /belong to this sign-in/); assert.ok(!b.jar.has('dfr_issuer'));
  assert.equal((await b.go('/sign-in?next=//evil.example', { follow: false })).status, 303); s.nonce = null;
  assert.equal((await b.go('/sign-in?next=//evil.example')).at, '/did');
});

test('the session cookie, the headers, the form key and the origin', async () => {
  const b = await ready(), page = await b.go('/issue');
  for (const [k, v] of [['x-frame-options', 'DENY'], ['x-content-type-options', 'nosniff'], ['cache-control', 'no-store']]) assert.equal(page.headers.get(k), v);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/);
  const a = await b.go('/sign-in', { follow: false }); assert.match(a.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.equal((await b.go('/issue', { method: 'POST', body: new URLSearchParams(example) })).status, 403, 'no form key');
  assert.equal((await b.post('/issue', '/issue', example, { headers: { origin: 'https://evil.example' } })).status, 403, 'another origin');
  assert.equal((await b.post('/issue', '/issue', example, { headers: { origin: 'null' } })).status, 403);
  assert.equal(natives(), 0);
});

test('signing out ends both sessions', async () => {
  const b = await ready(), cookie = b.jar.get('dfr_issuer');
  assert.equal((await b.post('/library', '/sign-out', {})).at, '/signed-out'); assert.equal(s.ended, 1);
  b.jar.set('dfr_issuer', cookie); assert.equal((await b.go('/library')).status, 401);
});

test('first a DID, then a record, then the library', async () => {
  const b = browser(); const start = await b.signIn(); assert.equal(start.at, '/did'); assert.ok(!start.text.includes('You need a DID before'));
  const sent = await b.go('/issue'); assert.equal(sent.at, '/did?first'); assert.match(sent.text, /You need a DID before you can issue a record/);
  assert.equal((await b.post('/did', '/did', { organisation: ' ' })).status, 422);
  const made = await b.post('/did', '/did', { organisation: 'Müller <b>& Sons</b>' });
  assert.match(made.text, /did:web:did\.localhost%3A8443:muller-b-sons-b/); assert.match(made.text, /Müller &#60;b&#62;&#38; Sons/); assert.ok(!made.text.includes('<b>'));
  assert.match(made.text, /This is a new DID, on your own server\. You can only keep using your old one from Pyx if Pyx helps with that\./);
  assert.match((await b.go('/library')).text, /no records on this server yet/);
  const r = await b.post('/issue', '/issue', example); assert.match(r.at, /^\/records\/rec1\?done=issued$/);
  assert.match(r.text, /class="verdict">Passed</); assert.match(r.text, /<iframe class="record" src="\/records\/rec1\/view"/);
  assert.match(r.text, /This link is for people\. The playground needs the other address/); assert.match((await b.go('/records/rec1/view')).text, /Pine logs/);
  const l = await b.go('/library'); assert.match(l.text, /EXAMPLE facility record/); assert.match(l.text, /last added first/); assert.match(l.text, /Issued here/);
  assert.match((await b.go('/library?q=sawmill')).text, /1 of 1/); assert.match((await b.go('/library?q=nothing<')).text, /0 of 1 record with "nothing&#60;"/);
  const f = await b.go('/records/rec1/download'); assert.match(f.headers.get('content-disposition'), /attachment/); assert.match(f.text, /EnvelopedVerifiableCredential/);
  const share = /value="(http:\/\/localhost:\d+\/credentials\/dfr\/[^"]+)"/.exec(r.text)[1], open = await browser().go(share);
  assert.equal(open.status, 200); assert.match(open.text, /River Bend Sawmill/); assert.ok(!open.text.includes('csrf'));
});

test("a name that's taken at the signer, and a DID that's there already", async () => {
  s.taken = 'river'; const b = browser(); await b.signIn();
  assert.match((await b.post('/did', '/did', { organisation: 'River' })).text, /8443:river-[0-9a-f]{6}</);
  stop(); await start(); s.dids.push({ id: 'd', did: 'did:web:did.localhost%3A8443:before', type: 'MANAGED', method: 'DID_WEB', keyId: 'k', isDefault: false, status: 'ACTIVE', createdAt: new Date().toISOString() });
  const c = browser(); assert.match((await c.signIn()).text, /already has a DID/);
  assert.match((await c.post('/did', '/did', { organisation: 'River' })).text, /8443:before/); assert.equal(s.dids.length, 1);
});

test('pressing Issue twice makes one record', async () => {
  const b = await ready(), form = await b.go('/issue'), hidden = Object.fromEntries([...form.text.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const send = (more = {}) => b.go('/issue', { method: 'POST', body: new URLSearchParams({ ...hidden, ...example, ...more }) }); s.slow = 200;
  const two = await Promise.all([send(), send()]); assert.equal(two[0].at, two[1].at); assert.equal(natives(), 1);
  assert.equal((await send()).at, two[0].at); assert.equal(natives(), 1);
  await send({ credentialName: 'Something else' }); assert.equal(natives(), 2, 'going back and changing it is a new record');
});

test('signed, but the answer got lost: the next press gives that same record', async () => {
  const b = await ready(), form = await b.go('/issue'), hidden = Object.fromEntries([...form.text.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const send = () => b.go('/issue', { method: 'POST', body: new URLSearchParams({ ...hidden, ...example }) });
  s.loseAnswer = true; const a = await send(); assert.equal(a.status, 502); assert.match(a.text, /What you typed is still here/); assert.match(a.text, /value="12 Example Road"/);
  assert.equal((await send()).status, 200); assert.equal(natives(), 1);
});

test('wrong input: says which box, keeps what was typed, issues nothing', async () => {
  const b = await ready();
  const r = await b.post('/issue', '/issue', { ...example, facilityName: '', latitude: '200', country: 'XX', materialShare: 'a lot', documentLink: 'javascript:alert(1)', street: '"><script>' });
  assert.equal(r.status, 422); assert.match(r.text, /5 boxes need/); assert.match(r.text, /#f-facilityName/); assert.match(r.text, /between -90 and 90/); assert.ok(!r.text.includes('"><script>')); assert.equal(natives(), 0);
  assert.equal((await b.post('/issue', '/issue', { ...example, latitude: '', documentName: '' })).status, 422);
  const few = Object.fromEntries(Object.entries(example).filter(([k]) => !/^(material|document|latitude|longitude|description)/.test(k))); assert.equal((await b.post('/issue', '/issue', few)).status, 200); assert.equal(natives(), 1);
  for (const [typed, want] of [['95%', /<td>0\.95<\/td>/], ['95 %', /<td>0\.95<\/td>/], ['12,5%', /<td>0\.125<\/td>/]]) assert.match((await b.go(`${(await b.post('/issue', '/issue', { ...example, credentialName: `Share ${typed}`, materialShare: typed, materialRecycled: '5%' })).at.split('?')[0]}/view`)).text, want);
  for (const x of [{ materialShare: '%' }, { materialShare: '101%' }, { materialShare: '95%%' }, { latitude: '37%' }]) assert.equal((await b.post('/issue', '/issue', { ...example, ...x })).status, 422, JSON.stringify(x));
  assert.equal(natives(), 4);
});

test("the RI doesn't answer: every page says so and nothing is called passed", async () => {
  const b = await ready(); await b.post('/issue', '/issue', example); const form = await b.go('/issue'); assert.equal(form.status, 200); s.down = true;
  for (const p of ['/library', '/records/rec1']) { const r = await b.go(p); assert.equal(r.status, 502, p); assert.match(r.text, /Your RI doesn&#39;t answer/); assert.ok(!r.text.includes('Passed')); }
  const r = await b.post('/issue', '/issue', { ...example, credentialName: 'Another' }); assert.equal(r.status, 502); assert.match(r.text, /value="Another"/);
  assert.equal((await upload(b, s.signed(old()))).status, 422); assert.equal((await b.go('/healthz')).status, 200);
});

test('a record issued here is not called checked until somebody checked it', async () => {
  const b = await ready(); await b.post('/issue', '/issue', example); s.records.get('rec1').verification.generation = 1;
  assert.match((await b.go('/library')).text, /Not checked yet/); const r = await b.go('/records/rec1'); assert.match(r.text, /Not checked yet/); assert.ok(!r.text.includes('>Passed<'));
  const v = s.records.get('rec1').verification; Object.assign(v, { generation: 3, summary: 'verified' }); v.checks.status = 'not_run'; assert.match((await b.go('/records/rec1')).text, /Passed, but one point not checked/);
  Object.assign(v, { summary: 'not_conformant' }); v.checks.proof = 'not_run'; assert.match((await b.go('/records/rec1')).text, /class="verdict">No result</); v.checks.proof = 'pass';
  Object.assign(v, { state: 'failed', summary: 'failed', failure: { message: 'no signer', code: 'X', retryable: true } }); assert.match((await b.go('/records/rec1')).text, /says nothing about the record/);
  Object.assign(v, { state: 'pending' }); assert.match((await b.go('/records/rec1')).text, /Checking now/); v.requestedAt = new Date(Date.now() - 300_000).toISOString(); let t = (await b.go('/records/rec1')).text; assert.match(t, /Still checking/); assert.match(t, /tries again by itself/); assert.match(t, /data-every="10000"/);
  assert.ok(!t.includes('start.sh')); assert.ok(!t.includes('No result')); assert.ok(!t.includes('What the RI said'));
  v.requestedAt = new Date(Date.now() - 3_700_000).toISOString(); t = (await b.go('/records/rec1')).text; assert.match(t, /No result yet/); assert.match(t, /in an hour/); assert.match(t, /\.\/start\.sh/); assert.ok(!t.includes('data-poll'));
});

test('bringing over a file, twice, and one with a changed byte', async () => {
  const b = await ready(), bytes = s.signed(old()), one = await upload(b, bytes);
  assert.equal(one.at, '/records/rec1?done=new'); assert.match(one.text, /class="verdict">Passed</); assert.match(one.text, /Brought over/);
  assert.match(one.text, /https:\/\/pyx\.example\/users\/robin\/did\.json/); assert.match(one.text, /https:\/\/pyx\.example\/status\/1/);
  const two = await upload(b, bytes); assert.equal(two.at, '/records/rec1?done=already'); assert.equal(s.records.size, 1);
  const d = JSON.parse(bytes), i = d.id.length - 20; d.id = d.id.slice(0, i) + (d.id[i] === 'A' ? 'B' : 'A') + d.id.slice(i + 1);
  const bad = await upload(b, JSON.stringify(d)); assert.equal(bad.at, '/records/rec2?done=new'); assert.match(bad.text, /class="verdict">Failed</); assert.match(bad.text, /signature couldn&#39;t be confirmed/); assert.match((await b.go('/library')).text, /class="result bad">Failed/);
});

test('a product passport you bring over is called a product', async () => {
  const b = await ready(), r = await upload(b, s.signed(old({ type: ['DigitalProductPassport', 'VerifiableCredential'] })));
  assert.match(r.text, /<dt>Product<\/dt>/); assert.match(r.text, /The product&#39;s own ID/); assert.ok(!r.text.includes('<dt>Facility')); assert.ok(!r.text.includes('This link is for people'));
});

test('bringing over your own record: the same one is there already, a changed one is checked', async () => {
  const b = await ready(); await b.post('/issue', '/issue', example); const own = (await b.go('/records/rec1/download')).text;
  assert.equal((await upload(b, own)).at, '/records/rec1?done=own'); const d = JSON.parse(own); d.id = d.id.slice(0, -6) + (d.id.at(-6) === 'A' ? 'B' : 'A') + d.id.slice(-5);
  assert.match((await upload(b, JSON.stringify(d))).text, /class="verdict">Failed</);
});

test('bringing over by link: the own storage works, addresses inside the network do not', async () => {
  const b = await ready(); s.files.set('x', s.signed(old())); assert.equal((await b.post('/bring', '/bring', { link: `${s.url}/files/x`, file: '' })).at, '/records/rec1?done=new');
  let asked = 0; const inside = http.createServer((q, a) => { asked++; a.end(s.signed(old())); }); await new Promise((r) => inside.listen(0, '127.0.0.1', r)); const p = inside.address().port;
  for (const link of [`http://127.0.0.1:${p}/`, `http://localhost:${p}/`, `http://[::1]:${p}/`, `http://[::ffff:127.0.0.1]:${p}/`, `http://2130706433:${p}/`, `http://0x7f.1:${p}/`, 'http://169.254.169.254/latest', 'http://10.0.0.1/', 'file:///etc/hostname', 'ftp://example.com/', 'nonsense', `http://me:pw@127.0.0.1:${p}/`, `${base}/library`]) {
    const r = await b.post('/bring', '/bring', { link, file: '' }); assert.equal(r.status, 422, link); assert.equal(r.at, '/bring', link);
  }
  assert.equal(asked, 0); inside.close(); assert.equal(s.records.size, 1);
  for (const a of ['8.8.8.8', '2606:4700::1111']) assert.ok(isPublicAddress(a), a); for (const a of ['0.0.0.0', '100.64.1.1', 'fd00::1', 'fe80::1', '::', '64:ff9b::a00:1', '2002:a00:1::', 'x']) assert.ok(!isPublicAddress(a), a);
});

test("files that aren't records", async () => {
  const b = await ready();
  for (const [bytes, says] of [['<!doctype html><p>', /a web page, not the record/], ['hello', /a JSON file/], ['{"a":1}', /a signed record/], ['null', /a signed record/], ['{"cipherText":"x"}', /locked with a key/], [s.signed(old({ type: ['Other'] })), /record types/], ['{"id":"data:application/vc+jwt,a.b.c"}', /damaged/], ['x'.repeat(1_100_000), /too large/]]) { const r = await upload(b, bytes); assert.ok([413, 422].includes(r.status)); assert.match(r.text, says); }
  assert.match((await upload(b, '')).text, /Choose a file, or paste a link/); assert.equal(s.records.size, 0);
});

test('other names for this server, and the files for the RI', async () => {
  const b = await ready(), raw = (path, host) => new Promise((ok) => http.get({ port, host: '127.0.0.1', path, headers: { host } }, (r) => { r.resume(); ok(r); }));
  assert.equal((await raw('/library', 'evil.example')).headers.location, `${base}/library`);
  await upload(b, s.signed(old())); const id = store.broughtByRecord('rec1').id;
  assert.equal((await raw(`/brought/${id}`, `127.0.0.1:${port}`)).statusCode, 200); assert.equal((await raw('/library', `127.0.0.1:${port}`)).statusCode, 404); assert.equal((await b.go(`/brought/${id}`)).status, 404);
  const t = await b.go('/.well-known/render-templates/dfr-v2.html'); assert.equal(t.headers.get('access-control-allow-origin'), '*');
});

test('no secrets in pages or logs', async () => {
  const b = await ready(); s.down = true; const r = await b.post('/issue', '/issue', example); s.down = false;
  const all = r.text + logs.join('\n') + (await b.go('/did')).text; for (const x of ['ri-secret', 'login-secret', 'x'.repeat(40), 'eyJ']) assert.ok(!all.includes(x), x);
  assert.throws(() => readConfig({}), /APP_PUBLIC_URL/);
});

test('the issue page shows no example button or link', async () => {
  const t = (await (await ready()).go('/issue')).text;
  assert.doesNotMatch(t, /data-fill[\s>=]/); for (const x of ['Fill in an example', '?example=1', 'data-undo', '<dialog', '<noscript']) assert.ok(!t.includes(x), x);
  assert.match(t, /<span role="status" data-filled><\/span>/); assert.match(t, /name="street"[^>]* data-example="12 Example Road"/);
});

// public/app.js runs here against a few stand-in boxes, the way a browser would run it.
test('Alt+Shift+D fills the empty boxes and keeps what was typed', async () => {
  const box = (value, example) => ({ value, dataset: { example } }), boxes = [box('', 'EXAMPLE River Bend Sawmill'), box('My street', '12 Example Road'), box('  ', 'Victoria'), box('', 'AU')];
  const said = { textContent: '' }, keys = [];
  const document = { querySelectorAll: (q) => (q === '[data-example]' ? boxes : []), querySelector: (q) => (q === '[data-filled]' ? said : null) };
  vm.runInNewContext(await readFile(new URL('../public/app.js', import.meta.url), 'utf8'), { document, addEventListener: (type, f) => { if (type === 'keydown') keys.push(f); }, setTimeout });
  assert.equal(keys.length, 1);
  const press = (more) => { const e = { code: 'KeyD', altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, stopped: false, preventDefault() { e.stopped = true; }, ...more }; keys[0](e); return e; };
  for (const other of [{ code: 'KeyE' }, { shiftKey: false }, { altKey: false }, { ctrlKey: true }, { metaKey: true }]) assert.equal(press(other).stopped, false, JSON.stringify(other));
  assert.deepEqual(boxes.map((b) => b.value), ['', 'My street', '  ', '']); assert.equal(said.textContent, '');
  assert.equal(press({}).stopped, true);
  assert.deepEqual(boxes.map((b) => b.value), ['EXAMPLE River Bend Sawmill', 'My street', 'Victoria', 'AU']);
  assert.equal(said.textContent, 'The example is filled in. Look it over, then press "Issue the record".');
});

// ---- showing a record with the template it names
const OWN_V2 = 'zQmTXERWMejJBywpTgnPPqm37HSfdF3Ks5QNj4rk7EfHhVC', COMMUNITY_V2 = 'zQmVsh8sbb21Bj8ikkvTtYgs8ggzCajbG4z8jEykH5w4Hmk';
const templateFile = async (name) => readFile(new URL(name.includes('/') ? name : `../templates/${name}`, import.meta.url), 'utf8');
const ownV2 = () => readFile(new URL(import.meta.resolve('@pyx-industries/dfr-issuer/templates/dfr-v2.html')), 'utf8');
const style = (t) => /<style>[\s\S]*?<\/style>/.exec(t)[0]; // the template's own styles: no page of ours has them
const v2 = (url, digest) => ({ renderMethod: [{ type: ['RenderTemplate2024'], name: 'Pyx DFR v2', url, digestMultibase: digest, mediaType: 'text/html' }] });

test('a record issued here is shown with the template it names, in a frame that can do nothing', async () => {
  const b = await ready(), r = await b.post('/issue', '/issue', example), tpl = await ownV2();
  assert.match(r.text, /Shown with the template the record names: Pyx DFR v2, <span class="code">http:\/\/localhost:\d+\/\.well-known\/render-templates\/dfr-v2\.html</);
  assert.ok(!r.text.includes('<dt>Facility</dt>'), 'not our own list as well');
  const v = await b.go('/records/rec1/view');
  assert.equal(v.status, 200); assert.ok(v.text.includes(style(tpl)), 'the styles of dfr-v2.html');
  assert.match(v.text, /<title>EXAMPLE River Bend Sawmill - Digital Facility Record<\/title>/);
  assert.ok(!v.text.includes('{{'), 'every placeholder filled in');
  assert.match(v.headers.get('content-security-policy'), /^default-src 'none'; .*frame-ancestors 'self'; sandbox/); assert.equal(v.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.match((await b.go('/records/rec1')).headers.get('content-security-policy'), /frame-src 'self'/);
  assert.equal((await browser().go('/records/rec1/view')).status, 401, 'only for the owners');
  const share = /value="(http:\/\/localhost:\d+\/credentials\/dfr\/[^"]+)"/.exec(r.text)[1], open = await browser().go(share);
  assert.match(open.text, new RegExp(`<iframe class="record" src="${new URL(share).pathname}/view"`));
  const pub = await browser().go(`${share}/view`);
  assert.equal(pub.status, 200); assert.ok(pub.text.includes(style(tpl))); assert.match(pub.text, /EXAMPLE River Bend Sawmill/); assert.match(pub.headers.get('content-security-policy'), /sandbox/);
});

test('a record brought over from the Pyx community is shown with its own template, without the internet', async () => {
  const b = await ready(), tpl = await templateFile('pyx-dfr-v2-community.html');
  assert.notEqual(tpl, await ownV2(), 'a different file from our own v2');
  const r = await upload(b, s.signed(old({ credentialSubject: { name: 'Old <mill>', id: 'https://pyx.example/f/1' }, ...v2('http://localhost:13000/.well-known/render-templates/dfr-v2.html', COMMUNITY_V2) })));
  assert.match(r.text, /Brought over/); assert.match(r.text, /<iframe class="record" src="\/records\/rec1\/view"/);
  const v = await b.go('/records/rec1/view');
  assert.ok(v.text.includes(style(tpl))); assert.match(v.text, /Old &lt;mill&gt;/); assert.ok(!v.text.includes('<mill>'), 'what the record says is escaped');
});

test("a record that names Pyx's first template (v1) is filled in the way v1 is", async () => {
  const b = await ready(), tpl = await readFile(new URL(import.meta.resolve('@pyx-industries/dfr-issuer/templates/dfr-v1.html')), 'utf8');
  await upload(b, s.signed(old({ renderMethod: [{ type: ['RenderTemplate2024'], name: 'Pyx DFR v1', url: 'https://pyx.example/.well-known/render-templates/dfr-v1.html', digestMultibase: 'uEiBsm4jpyOTKGRAw8rKDoP1A0Yu70NPFo19A40fm0UK8Qw', mediaType: 'text/html' }] })));
  const v = await b.go('/records/rec1/view');
  assert.ok(v.text.includes(style(tpl))); assert.match(v.text, /Old mill/); assert.match(v.text, /Passed/); assert.ok(!v.text.includes('{{'));
});

test("no template, an unknown one that can't be fetched, or one that changed: our own list, saying why", async () => {
  const b = await ready();
  let r = await upload(b, s.signed(old()));
  assert.match(r.text, /The record doesn&#39;t name a template to show it with\. So it's shown here in plain words\./); assert.match(r.text, /<dt>Facility<\/dt>/); assert.ok(!r.text.includes('<iframe'));
  assert.match((await b.go('/records/rec1/view')).text, /doesn&#39;t name a template/);
  r = await upload(b, s.signed(old({ name: 'Second', ...v2('http://10.0.0.1/t.html', 'zQmNotKnown') })));
  assert.match(r.text, /The template at http:\/\/10\.0\.0\.1\/t\.html couldn&#39;t be loaded\. So it's shown here in plain words\./);
  // one that's fetched from where the record says: used when the digest fits, refused when it doesn't
  const tpl = '<!doctype html><title>{{credentialSubject.name}}</title><p class="fetched">{{issuer.name}}</p>';
  s.files.set('tpl', tpl); const at = `${s.url}/files/tpl`;
  const { digests } = await import('../src/render.js');
  r = await upload(b, s.signed(old({ name: 'Third', ...v2(at, digests(Buffer.from(tpl))[0]) })));
  assert.match(r.text, /<iframe/); assert.match((await b.go(/\/records\/rec\d+/.exec(r.at)[0] + '/view')).text, /<p class="fetched">Robin at Pyx<\/p>/);
  r = await upload(b, s.signed(old({ name: 'Fourth', ...v2(at, digests(Buffer.from(`${tpl} `))[0]) })));
  assert.match(r.text, /has changed since the record was signed, so it isn&#39;t used\. So it's shown here in plain words\./);
});

test('the digests of the templates this app has are the ones records name', async () => {
  const { digests } = await import('../src/render.js');
  assert.equal(digests(Buffer.from(await ownV2()))[0], OWN_V2);
  assert.equal(digests(Buffer.from(await templateFile('pyx-dfr-v2-community.html')))[0], COMMUNITY_V2);
});

test("a template that loops for ever, or tries to move the frame, doesn't get its way", async () => {
  const b = await ready(), { digests } = await import('../src/render.js');
  const slow = `${'{{#each @root.a}}'.repeat(6)}${'{{/each}}'.repeat(6)}`; // 60^6 rounds that write nothing
  s.files.set('slow', slow);
  const started = Date.now(), r = await upload(b, s.signed(old({ a: Array.from({ length: 60 }, (_, i) => i), ...v2(`${s.url}/files/slow`, digests(Buffer.from(slow))[0]) })));
  assert.match(r.text, /took too long to fill in, so it isn&#39;t used\. So it's shown here in plain words\./); assert.ok(Date.now() - started < 8000);
  assert.equal((await b.go('/library')).status, 200, 'the app still answers');
  const moving = '<!doctype html><html><head><meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/"></head><body><a href="https://example.com">{{name}}</a></body></html>';
  s.files.set('moving', moving);
  await upload(b, s.signed(old({ name: 'Moving', ...v2(`${s.url}/files/moving`, digests(Buffer.from(moving))[0]) })));
  const v = await b.go('/records/rec2/view');
  assert.match(v.text, /^<!doctype html><html><head><base target="_blank"><x-meta http-equiv="refresh"[^>]*><x-base href/);
  // tags that only form after a naive clean-up, or hide a > in a quoted value
  const tricks = '<!doctype html><title>t</title><me<meta http-equiv=x>ta http-equiv="refresh" content="0;url=https://e.invalid"><meta content="0;url=https://e.invalid/a>b" http-equiv="refresh"><bas<base>e href="https://e.invalid/"><META\nhttp-equiv=refresh content=0><meta charset="utf-8"><p>{{name}}</p>';
  s.files.set('tricks', tricks);
  await upload(b, s.signed(old({ name: 'Tricks', ...v2(`${s.url}/files/tricks`, digests(Buffer.from(tricks))[0]) })));
  const t = (await b.go('/records/rec3/view')).text;
  assert.ok(!/<(meta|base)[\s/>]/i.test(t.replace('<base target="_blank">', '').replace('<meta charset="utf-8">', '')), t);
  assert.match(t, /^<!doctype html><base target="_blank">/); assert.match(t, /<meta charset="utf-8">/);
});

test('a page made of "<head" over and over is handled in time, and a fetched template needs a digest', async () => {
  const b = await ready(), heads = '<head'.repeat(80000), started = Date.now();
  await upload(b, s.signed(old({ renderMethod: [{ type: ['RenderTemplate2024'], name: 'Heads', template: heads, mediaType: 'text/html' }] })));
  const v = await b.go('/records/rec1/view');
  assert.ok(Date.now() - started < 4000, `${Date.now() - started} ms`); assert.ok(v.text.startsWith('<base target="_blank"><head<head'));
  const { linksOut } = await import('../src/safe-page.js'), big = '<head'.repeat(400000), t = Date.now();
  linksOut(big); assert.ok(Date.now() - t < 500, 'linear on 2 MB');
  assert.equal(linksOut('<!doctype html><p>x'), '<!doctype html><base target="_blank"><p>x');
  assert.equal(linksOut('<html><HEAD lang="en"><title>t</title>'), '<html><HEAD lang="en"><base target="_blank"><title>t</title>');
  assert.equal(linksOut('<header><head>'), '<header><head><base target="_blank">');
  assert.equal(linksOut('İİİİ<head><title>'), 'İİİİ<head><base target="_blank"><title>', 'positions in the page itself, not a lower-cased copy');
  s.files.set('nodigest', '<p>{{name}}</p>');
  const r = await upload(b, s.signed(old({ name: 'No digest', renderMethod: [{ type: ['RenderTemplate2024'], url: `${s.url}/files/nodigest`, mediaType: 'text/html' }] })));
  assert.match(r.text, /without a digest, so it can&#39;t be checked and isn&#39;t used\. So it's shown here in plain words\./);
});

test('every page has the Pyx Community Tools footer, from public/footer.html', async () => {
  const b = browser(), footer = (await readFile(new URL('../public/footer.html', import.meta.url), 'utf8')).replace(/<!--[\s\S]*?-->\s*/g, '');
  for (const t of ['Community Tools', 'src="/pyx-logo.svg"', 'href="https://forum.community.pyx.io/"', 'href="https://chat.pyx.io/#narrow/stream/25-Community---UNTP-Topics"', '>Pyx Community forum</a>', '>Community chat</a>']) assert.ok(footer.includes(t), t);
  assert.equal(footer.match(/<a /g).length, 3, 'the logo, the forum and the chat, nothing else');
  const has = (t) => t.includes(`</main>${footer}</body>`);
  assert.ok(has((await b.go('/')).text), 'signed out');
  await b.signIn(); await b.post('/did', '/did', { organisation: 'River & Sons' });
  for (const p of ['/library', '/issue', '/bring', '/did', '/records/nothing-here']) assert.ok(has((await b.go(p)).text), p);
  const logo = await b.go('/pyx-logo.svg');
  assert.equal(logo.status, 200); assert.equal(logo.headers.get('content-type'), 'image/svg+xml');
});
