// For setup.sh, after the start: makes the DID if there isn't one, issues the example record and up to five demo records,
// and says what the RI's check found for each. Safe to run again: it never makes a second DID or a second copy of a record.
//   node src/setup-run.js --org "<name of the organisation>" --demo <0-5>
// Exits 0 only if every record's check is Passed.

// node:sqlite still says it's experimental in Node 24. That note is not for the person running setup.
process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.error(`${w.name}: ${w.message}`); });

const { mkdirSync } = await import('node:fs');
const { dirname } = await import('node:path');
const { readConfig } = await import('./config.js');
const { openStore } = await import('./store.js');
const { createLogin } = await import('./login.js');
const { createRi, explain, outcome } = await import('./ri.js');
const { createApp } = await import('./server.js');
const { example, readForm } = await import('./form.js');

const WAIT_MS = 180_000; // the RI's check of one record takes a few seconds; after three minutes something is stopped
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stop = (text) => { console.log(`It stopped: ${text}`); process.exit(1); };

function args(argv) {
  const a = { org: '', demo: 0 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--org') a.org = String(argv[++i] ?? '');
    else if (argv[i] === '--demo') a.demo = argv[++i];
    else stop(`"${argv[i]}" isn't an option here. Use --org "<name>" --demo <0-5>.`);
  }
  a.org = a.org.trim().replace(/\s+/g, ' ');
  if (a.org.length > 100) stop('The organisation name is too long: at most 100 characters.');
  if (!/^[0-5]$/.test(String(a.demo))) stop('--demo takes a number from 0 to 5.');
  a.demo = Number(a.demo);
  return a;
}

// The example record, and the demo records: the same contents with another facility name each, and a fixed key,
// so that running this again finds the record it made before instead of making a second one.
function records(demo) {
  const list = [{ key: 'setup-example', values: example }];
  for (let n = 1; n <= demo; n++) {
    list.push({ key: `setup-demo-${n}`, values: { ...example, facilityName: `${example.facilityName} ${n + 1}`, credentialName: `${example.credentialName} ${n + 1}` } });
  }
  for (const r of list) { const { values, errors } = readForm(r.values); if (Object.keys(errors).length) stop(`the sample record "${r.values.facilityName}" doesn't fill in the form: ${Object.keys(errors).join(', ')}`); r.values = values; }
  return list;
}

const { org, demo } = args(process.argv.slice(2));
let config;
try { config = readConfig(); } catch (e) { stop(e.message); }
mkdirSync(dirname(config.dbPath), { recursive: true });
const store = openStore(config.dbPath), login = createLogin(config, store), ri = createRi(config, login);
const app = createApp(config, { store, login, ri, log: (l) => console.log(`  (${l})`) });

const tryRi = async (what, f) => { try { return await f(); } catch (e) { const p = explain(e); stop(`${what}: ${p ? p.message : e.message}`); } };

if (store.did()) console.log(`The DID is already there: ${store.did().did}`);
else {
  if (!org) stop('there is no DID yet, and making one needs the organisation name: --org "<name>".');
  await tryRi('making the DID failed', () => app.makeDid(org));
  console.log(`Made the DID for ${org}: ${store.did().did}`);
}

const list = records(demo);
for (const r of list) {
  r.id = store.pressed(r.key);
  r.made = !r.id;
  if (!r.id) r.id = await tryRi(`issuing "${r.values.credentialName}" failed`, () => app.issue(r.values, r.key));
}
const made = list.filter((r) => r.made).length;
const records_ = (n) => `${n} record${n === 1 ? '' : 's'}`;
console.log(made ? `Issued ${records_(made)} now; ${records_(list.length - made)} from before.` : `All ${records_(list.length)} issued before, so nothing new was issued.`);
console.log("Waiting for your RI's check of each record ...");

// Wait for the RI's check of each record. A record made before whose check never ran, or gave no result, is checked again.
async function result(r) {
  const from = Date.now(), until = from + WAIT_MS;
  let again = true;
  for (;;) {
    const o = outcome(await tryRi(`reading "${r.values.credentialName}" failed`, () => ri.record(r.id)));
    if (o.kind === 'ok' || o.kind === 'warn' || o.kind === 'bad') return o;
    // A new record's first check was started when it was issued: give that one half a minute before asking again.
    if (again && o.kind !== 'busy' && (!r.made || Date.now() - from > 30_000)) { again = false; await tryRi('starting the check failed', () => ri.startCheck(r.id)); }
    if (Date.now() > until) return o;
    await sleep(1500);
  }
}
const outcomes = await Promise.all(list.map(result));

let passed = 0;
list.forEach((r, i) => {
  const o = outcomes[i], ok = o.checks.filter((c) => c.result === 'pass').length;
  const name = r.values.facilityName;
  if (o.kind === 'ok') { passed++; console.log(`${name}: Passed (${ok} of ${o.checks.length})`); return; }
  console.log(`${name}: ${o.label}${o.checks.length ? ` (${ok} of ${o.checks.length} passed)` : ''}${o.why ? `: ${o.why}` : ''}`);
  for (const c of o.checks.filter((x) => x.result !== 'pass')) console.log(`  ${c.result === 'fail' ? 'Failed' : 'Not checked'}: ${c.what}`);
});
store.close();
if (passed === list.length) { console.log(`All ${records_(list.length)}: Passed`); process.exit(0); }
console.log(`${list.length - passed} of ${records_(list.length)} not Passed. Open them in your library to see why: ${config.publicUrl}/library`);
process.exit(1);
