// Talking to your own Reference Implementation (RI). The toolkit's client does the DIDs and the signing; the library calls it
// doesn't have are here. Nothing in this file decides whether a record is good: that's always the RI's answer.
import { createRiClient, RiHttpError, ZitadelTokenProvider } from '@pyx-industries/ri-client';
import { LoginError } from './login.js';

export class RiProblem extends Error {
  constructor(message, status, body, location) { super(message); this.status = status; this.body = body; this.location = location; }
}

// For each point of the RI's check: what to say when it passed, failed, or wasn't checked.
const CHECKS = {
  proof: { pass: 'The signature is real and nothing was changed', fail: "The signature couldn't be confirmed. Either the record was changed, or the DID page of whoever signed it couldn't be opened", not_run: 'The signature' },
  status: { pass: "It hasn't been cancelled", fail: 'It has been cancelled or put on hold', not_run: 'Whether it has been cancelled' },
  temporal: { pass: "Today is within the record's dates", fail: "Today is outside the record's dates", not_run: "The record's dates" },
  schemaConformance: { pass: "It follows the UN's rules for this kind of record", fail: "It doesn't follow the UN's rules for this kind of record", not_run: "Whether it follows the UN's rules for this kind of record" },
  retrieval: { pass: 'The file could be fetched', fail: "The file couldn't be fetched", not_run: 'Whether the file can be fetched' },
  decryption: { pass: 'The file could be unlocked', fail: "The file couldn't be unlocked", not_run: 'Whether the file can be unlocked' },
  digest: { pass: 'The stored copy is the same as when it came in', fail: "The stored copy isn't the same as when it came in", not_run: 'Whether the stored copy is still the same' },
};

export function createRi(config, login) {
  let provider = null;
  const tokenProvider = {
    async getAccessToken() {
      // The toolkit's token provider has Zitadel in its name, but takes any token address. Keycloak needs no extra scopes.
      provider ??= new ZitadelTokenProvider({ issuerUrl: config.oidcIssuer, tokenEndpoint: await login.tokenEndpoint(), scopes: [], clientId: config.riClientId, clientSecret: config.riClientSecret, audience: config.riAudience });
      return provider.getAccessToken();
    },
  };
  const client = createRiClient({ baseUrl: config.riUrl, auth: { mode: 'bearer', tokenProvider } });

  async function call(method, path, body, headers = {}, again = true) {
    let r;
    const authorization = `Bearer ${await tokenProvider.getAccessToken().catch((e) => { throw explain(e); })}`;
    try {
      r = await fetch(`${config.riUrl}/api/v1${path}`, { method, headers: { authorization, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000) });
    } catch (e) { throw explain(e); }
    if (r.status === 401 && again) { provider = null; return call(method, path, body, headers, false); }
    const raw = await r.text(); let d = null;
    try { d = JSON.parse(raw); } catch { /* not JSON */ }
    if (!r.ok) throw new RiProblem(said(r.status, d), r.status, d, r.headers.get('location'));
    return d;
  }

  return {
    client,
    library: async () => {
      const all = []; let unreadable = 0;
      for (let offset = 0; offset < 1000;) {
        const p = await call('GET', `/library?sort=createdAt:desc&offset=${offset}`);
        all.push(...p.data); unreadable += p.failures?.length ?? 0; offset += p.pagination.limit;
        if (!p.pagination.hasMore) return { records: all, unreadable, more: false };
      }
      return { records: all, unreadable, more: true };
    },
    record: (id) => call('GET', `/library/${encodeURIComponent(id)}`),
    startCheck: (id) => call('POST', `/library/${encodeURIComponent(id)}/verify`),
    register: (body, key) => call('POST', '/library', body, { 'idempotency-key': key }),
    async file(uri) {
      let r;
      try { r = await fetch(uri, { signal: AbortSignal.timeout(10_000) }); } catch { throw new RiProblem("Your storage doesn't answer, so the record's details can't be shown right now. Run ./start.sh again and reload this page."); }
      if (!r.ok) throw new RiProblem(`Your storage answered with error ${r.status}, so the record's details can't be shown right now.`, r.status);
      return Buffer.from(await r.arrayBuffer());
    },
  };
}

function said(status, d) {
  const why = [d?.error?.message, d?.error, d?.message].find((x) => typeof x === 'string');
  if (status === 401 || status === 403) return "Your RI doesn't let this app in. The app's password at the login server, or its group, isn't right.";
  if (status === 404) return "Your RI doesn't know this record.";
  return `Your RI answered with error ${status}${why ? `: ${why.slice(0, 300)}` : ''}`;
}

/** Any error from talking to the RI, as a sentence a person can do something with. */
export function explain(e) {
  if (e instanceof RiProblem) return e;
  if (e instanceof RiHttpError) return new RiProblem(said(e.status, e.body), e.status, e.body);
  if (e?.name === 'ZitadelTokenError') return new RiProblem("The login server didn't accept this app's own password (RI_CLIENT_ID and RI_CLIENT_SECRET).", 401);
  if (e instanceof LoginError) return new RiProblem(e.message);
  if (e?.name === 'TimeoutError') return new RiProblem("Your RI didn't answer in time. Try again in a minute.");
  if (e instanceof TypeError && /fetch failed/.test(e.message)) return new RiProblem("Your RI doesn't answer. If you've just started everything, wait a minute. If not, run ./start.sh again.");
  return null;
}

/** What the last check said, in plain words. "Not checked" and "no result" are never shown as passed. */
export function outcome(record) {
  const v = record.verification, native = record.origin === 'native';
  // The first entry of a record issued here only says that the RI signed it. Nobody has checked it yet.
  if (native && v.generation < 2) return { kind: 'none', label: 'Not checked yet', checks: [] };
  if (v.state === 'pending') {
    const waited = Date.now() - Date.parse(v.requestedAt);
    if (waited < 120_000) return { kind: 'busy', label: 'Checking now', checks: [] };
    // The RI gives one try 5 minutes and tries up to 5 times, with waits between them: about 40 minutes, and it settles a check
    // that is still open after an hour as failed. Until then
    // a pending check is most likely a slow page the check needs, and pressing "Check again" only joins the same check.
    if (waited < 3_600_000) return { kind: 'slow', label: 'Still checking', checks: [] };
    return { kind: 'noresult', label: 'No result yet', checks: [], note: "Your RI hasn't finished this check in an hour, so the part of it that does the checks may have stopped. Run ./start.sh: it starts any part that has stopped and changes nothing else. Then press \"Check again\"." };
  }
  const checks = Object.entries(CHECKS).filter(([k]) => !(native && ['retrieval', 'decryption', 'digest'].includes(k))).map(([k, says]) => { const result = v.checks?.[k] ?? 'not_run'; return { key: k, what: says[result], result }; }).filter((c) => c.key !== 'decryption' || c.result !== 'not_run');
  const at = v.completedAt ?? v.requestedAt, bad = checks.filter((c) => c.result === 'fail'), skipped = checks.filter((c) => c.result === 'not_run');
  if (v.state === 'failed') return { kind: 'noresult', label: 'No result', at, checks, why: v.failure?.message };
  if (v.summary !== 'verified' && !bad.length) return { kind: 'noresult', label: 'No result', at, checks, why: "the signature wasn't checked." };
  if (v.summary !== 'verified') return { kind: 'bad', label: 'Failed', at, checks };
  if (bad.length) return { kind: 'warn', label: `Passed, but ${bad.length === 1 ? 'one point' : `${bad.length} points`} failed`, at, checks };
  if (skipped.length) return { kind: 'warn', label: `Passed, but ${skipped.length === 1 ? 'one point' : `${skipped.length} points`} not checked`, at, checks };
  return { kind: 'ok', label: 'Passed', at, checks };
}
