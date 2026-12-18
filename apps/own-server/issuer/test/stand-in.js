// A small stand-in for the login server, the RI and its storage, only for these tests. It signs with a real key and
// checks the signature for real, so a changed byte fails here too. It's no replacement for a test against the real RI.
import http from 'node:http';
import { createHash, generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto';
import { exportJWK, SignJWT } from 'jose';

const b64 = (x) => Buffer.from(x).toString('base64url');
export async function standIn() {
  const keys = generateKeyPairSync('ed25519'), rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }), jwk = { ...(await exportJWK(rsa.publicKey)), kid: 'k', alg: 'RS256', use: 'sig' };
  const s = { groups: ['/owners'], calls: [], down: false, dids: [], records: new Map(), files: new Map(), byKey: new Map(), codes: new Map(), nonce: null, slow: 0, ended: 0 };
  const jwt = (claims) => { const h = `${b64('{"alg":"EdDSA"}')}.${b64(JSON.stringify(claims))}`; return `${h}.${sign(null, Buffer.from(h), keys.privateKey).toString('base64url')}`; };
  const good = (t) => { const [h, p, g] = t.split('.'); return verify(null, Buffer.from(`${h}.${p}`), keys.publicKey, Buffer.from(g, 'base64url')); };
  const envelope = (t) => ({ '@context': ['https://www.w3.org/ns/credentials/v2'], type: 'EnvelopedVerifiableCredential', id: `data:application/vc+jwt,${t}` });
  s.signed = (claims) => JSON.stringify(envelope(jwt(claims)));
  const token = (bytes) => JSON.parse(bytes).id.split(',')[1];
  const none = { retrieval: 'not_run', decryption: 'not_run', digest: 'not_run', proof: 'not_run', status: 'not_run', temporal: 'not_run', schemaConformance: 'not_run' };
  const checked = (bytes, generation) => { const ok = good(token(bytes)); return { generation, state: 'complete', requestedAt: new Date().toISOString(), completedAt: new Date().toISOString(), summary: ok ? 'verified' : 'not_conformant', checks: { ...none, proof: ok ? 'pass' : 'fail', status: ok ? 'pass' : 'not_run', temporal: 'pass', schemaConformance: 'pass', digest: 'pass', retrieval: 'pass' } }; };
  const add = (bytes, origin, extra) => {
    const c = JSON.parse(Buffer.from(token(bytes).split('.')[1], 'base64url')), id = `rec${s.records.size + 1}`, file = randomUUID(); s.files.set(file, bytes);
    const r = { id, origin, credential: { name: c.name, credentialType: 'DFR', issuerName: c.issuer.name, issuerDid: c.issuer.id, subjectName: c.credentialSubject.name }, encrypted: false, hasKey: true, storageUri: `${s.url}/files/${file}`, digestMultibase: 'z1', issuedAt: c.validFrom, createdAt: new Date(Date.now() + s.records.size).toISOString(), verification: { generation: 1, state: 'complete', summary: 'verified', requestedAt: new Date().toISOString(), completedAt: new Date().toISOString(), checks: { ...none, proof: 'pass' } }, ...extra };
    s.records.set(id, r); return r;
  };
  const server = http.createServer(async (q, a) => {
    const u = new URL(q.url, s.url), p = u.pathname; let raw = ''; for await (const c of q) raw += c;
    const json = (c, d, h = {}) => { a.writeHead(c, { 'content-type': 'application/json', ...h }); a.end(JSON.stringify(d)); };
    if (p === '/realm/.well-known/openid-configuration') return json(200, { issuer: `${s.url}/realm`, authorization_endpoint: `${s.url}/authorize`, token_endpoint: `${s.url}/token`, end_session_endpoint: `${s.url}/end`, jwks_uri: `${s.url}/keys` });
    if (p === '/keys') return json(200, { keys: [jwk] });
    if (p === '/authorize') { const code = randomUUID(); s.codes.set(code, Object.fromEntries(u.searchParams)); a.writeHead(302, { location: `${u.searchParams.get('redirect_uri')}?${new URLSearchParams({ code, state: u.searchParams.get('state') })}` }); return a.end(); }
    if (p === '/end') { s.ended++; a.writeHead(302, { location: u.searchParams.get('post_logout_redirect_uri') }); return a.end(); }
    if (p === '/token') {
      const f = new URLSearchParams(raw);
      if (f.get('grant_type') === 'client_credentials') return f.get('client_secret') === 'ri-secret' ? json(200, { access_token: 'app', expires_in: 300 }) : json(401, {});
      const c = s.codes.get(f.get('code')); s.codes.delete(f.get('code'));
      if (!c || createHash('sha256').update(f.get('code_verifier')).digest('base64url') !== c.code_challenge) return json(400, {});
      return json(200, { id_token: await new SignJWT({ nonce: s.nonce ?? c.nonce, name: 'Robin Example', groups: s.groups }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(s.issuer ?? `${s.url}/realm`).setAudience(c.client_id).setSubject('u1').setIssuedAt().setExpirationTime('5m').sign(rsa.privateKey) });
    }
    if (p.startsWith('/files/')) { const b = s.files.get(p.slice(7)); a.writeHead(b ? 200 : 404); return a.end(b); }
    s.calls.push(`${q.method} ${p}`);
    if (s.down) return q.socket.destroy();
    if (p === '/api/v1/credentials/verify') { const b = s.files.get(new URL(JSON.parse(raw).uri).pathname.slice(7)); return json(200, { verified: good(token(b)), decodedCredential: JSON.parse(Buffer.from(token(b).split('.')[1], 'base64url')), error: { message: 'The signature is not right' } }); }
    if (q.headers.authorization !== 'Bearer app') return json(401, {});
    const body = raw ? JSON.parse(raw) : null, key = q.headers['idempotency-key'];
    if (p === '/api/v1/dids' && q.method === 'POST') { if (s.dids.some((d) => d.did.endsWith(`:${body.alias}`)) || s.taken === body.alias) return json(409, { error: 'taken' }); const d = { id: randomUUID(), did: `did:web:did.localhost%3A8443:${body.alias}`, type: 'MANAGED', method: 'DID_WEB', keyId: 'k', name: body.name, isDefault: false, status: 'ACTIVE', createdAt: new Date().toISOString() }; s.dids.push(d); return json(201, d); }
    if (p === '/api/v1/dids') return json(200, { data: s.dids });
    if (p === '/api/v1/credentials') {
      if (s.slow) await new Promise((r) => setTimeout(r, s.slow));
      if (!s.byKey.has(key)) s.byKey.set(key, add(JSON.stringify(envelope(jwt(body.credentialPayload))), 'native').id);
      if (s.loseAnswer) { s.loseAnswer = false; return q.socket.destroy(); }
      return json(201, { credentialId: s.byKey.get(key) });
    }
    if (p === '/api/v1/library' && q.method === 'GET') { const all = [...s.records.values()].sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1)), o = Number(u.searchParams.get('offset')); return json(200, { data: all.slice(o, o + 20), pagination: { total: all.length, limit: 20, offset: o, hasMore: all.length > o + 20 }, failures: [] }); }
    if (p === '/api/v1/library') {
      const bytes = Buffer.from(await (await fetch(body.sourceUrl)).arrayBuffer()).toString(), same = [...s.records.values()].find((r) => r.origin === 'external' && s.files.get(r.storageUri.split('/').pop()) === bytes);
      if (same) return json(409, { code: 'DUPLICATE_CREDENTIAL', error: 'there already' }, { location: `/api/v1/library/${same.id}` });
      return json(201, add(bytes, 'external', { annotations: body.annotations, verification: checked(bytes, 1) }));
    }
    const m = /^\/api\/v1\/library\/(\w+)(\/verify)?$/.exec(p), r = m && s.records.get(m[1]);
    if (!r) return json(404, { error: 'No such credential record.' });
    if (m[2]) r.verification = checked(s.files.get(r.storageUri.split('/').pop()), r.verification.generation + 1);
    return json(m[2] ? 202 : 200, r);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://127.0.0.1:${server.address().port}`; s.close = () => { server.close(); server.closeAllConnections(); };
  return s;
}
