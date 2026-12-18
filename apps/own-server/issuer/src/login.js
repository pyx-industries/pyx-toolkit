// Signing in through your own login server: authorization code flow with PKCE, state and nonce.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const HOURS = 8, random = () => randomBytes(32).toString('base64url');
const sha = (s) => createHash('sha256').update(s).digest('base64url');
const bare = (g) => String(g).replace(/^\//, '');

export class LoginError extends Error {}

export function createLogin(config, store) {
  const redirect = `${config.publicUrl}/auth/callback`;
  let found = null;

  async function discover() {
    if (found) return found;
    let d;
    try {
      const r = await fetch(`${config.oidcIssuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      d = await r.json();
    } catch {
      throw new LoginError("The login server doesn't answer. If you've just started everything, wait a minute and try again.");
    }
    if (d.issuer !== config.oidcIssuer) throw new LoginError(`The login server calls itself ${d.issuer}, but the setting OIDC_ISSUER says ${config.oidcIssuer}. These have to be the same.`);
    found = { authorize: d.authorization_endpoint, token: d.token_endpoint, end: d.end_session_endpoint, keys: createRemoteJWKSet(new URL(d.jwks_uri), { timeoutDuration: 8000 }) };
    return found;
  }

  const hashed = (token) => createHmac('sha256', config.sessionSecret).update(`session:${token}`).digest('base64url');

  return {
    discover,
    tokenEndpoint: async () => (await discover()).token,

    /** The address of the login page, and the cookie that ties the answer to this browser. */
    async start(next) {
      const { authorize } = await discover();
      const l = { id: random(), state: random(), nonce: random(), verifier: random() };
      store.saveLogin({ ...l, id: hashed(l.id), next, until: Date.now() + 10 * 60_000 });
      const u = new URL(authorize);
      u.search = new URLSearchParams({ client_id: config.oidcClientId, redirect_uri: redirect, response_type: 'code', scope: 'openid profile', state: l.state, nonce: l.nonce, code_challenge: sha(l.verifier), code_challenge_method: 'S256' });
      return { url: u.href, cookie: l.id };
    },

    async finish(params, cookie) {
      const l = cookie && store.takeLogin(hashed(cookie));
      if (!l) throw new LoginError('This sign-in took too long, or it started in another browser. Sign in again.');
      if (params.get('state') !== l.state) throw new LoginError("The answer from the login server doesn't belong to this sign-in. Sign in again.");
      if (params.get('error')) throw new LoginError('The login server stopped this sign-in. Sign in again.');
      const d = await discover();
      const basic = Buffer.from(`${encodeURIComponent(config.oidcClientId)}:${encodeURIComponent(config.oidcClientSecret)}`).toString('base64');
      let claims, idToken;
      try {
        const r = await fetch(d.token, {
          method: 'POST',
          headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'authorization_code', code: params.get('code') ?? '', redirect_uri: redirect, code_verifier: l.verifier }),
          signal: AbortSignal.timeout(10_000),
        });
        idToken = (await r.json()).id_token;
        ({ payload: claims } = await jwtVerify(idToken, d.keys, { issuer: config.oidcIssuer, audience: config.oidcClientId, requiredClaims: ['sub', 'exp', 'nonce'] }));
      } catch {
        throw new LoginError("The login server's answer couldn't be checked, so you're not signed in. Sign in again.");
      }
      if (claims.nonce !== l.nonce) throw new LoginError("The login server's answer doesn't belong to this sign-in. Sign in again.");
      const groups = Array.isArray(claims.groups) ? claims.groups.map(bare) : [];
      const token = random();
      store.saveSession({ id: hashed(token), name: String(claims.preferred_username || claims.name || 'Signed in').slice(0, 100), allowed: groups.includes(bare(config.ownerGroup)), idToken, until: Date.now() + HOURS * 3600_000 });
      return { token, next: l.next, seconds: HOURS * 3600 };
    },

    /** Who this browser is, or null. `csrf` goes into every form. */
    who(token) {
      const s = token && store.session(hashed(token));
      return s ? { name: s.name, allowed: Boolean(s.allowed), csrf: createHmac('sha256', config.sessionSecret).update(`form:${token}`).digest('base64url') } : null;
    },

    sameForm(who, given) {
      const a = Buffer.from(who.csrf), b = Buffer.from(String(given ?? ''));
      return a.length === b.length && timingSafeEqual(a, b);
    },

    /** Ends the session here, and gives the address that ends it at the login server too. */
    async end(token) {
      const s = store.session(hashed(token));
      store.endSession(hashed(token));
      const back = `${config.publicUrl}/signed-out`;
      const end = await discover().then((d) => d.end, () => null);
      if (!s || !end) return `${back}?login-server=no-answer`;
      const u = new URL(end);
      u.search = new URLSearchParams({ id_token_hint: s.idToken, client_id: config.oidcClientId, post_logout_redirect_uri: back });
      return u.href;
    },
  };
}
