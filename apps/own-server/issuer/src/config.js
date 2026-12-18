// Settings come from the environment. A missing one stops the start, and the message names it.
const need = ['APP_PUBLIC_URL', 'RI_BASE_URL', 'RI_PUBLIC_URL', 'PLAYGROUND_URL', 'OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET',
  'RI_CLIENT_ID', 'RI_CLIENT_SECRET', 'SESSION_SECRET', 'OWNER_GROUP', 'DID_HOST'];

export function readConfig(env = process.env) {
  const missing = need.filter((k) => !env[k]?.trim());
  if (missing.length) throw new Error(`These settings are missing: ${missing.join(', ')}`);
  if (env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET is too short: it needs at least 32 characters');
  const url = (k, fallback) => {
    const v = (env[k] || fallback).trim();
    if (!/^https?:$/.test(URL.canParse(v) ? new URL(v).protocol : '')) throw new Error(`${k} has to be an http or https address`);
    return v.replace(/\/+$/, '');
  };
  return {
    port: Number(env.PORT || 4200),
    host: env.HOST || '0.0.0.0',
    dbPath: env.DB_PATH || '/data/issuer.db',
    publicUrl: url('APP_PUBLIC_URL'),
    internalUrl: url('APP_INTERNAL_URL', 'http://issuer:4200'),
    storageUrl: url('STORAGE_PUBLIC_URL', 'http://storage.localhost:3334'),
    playgroundUrl: url('PLAYGROUND_URL'),
    riUrl: url('RI_BASE_URL'),
    riPublicUrl: url('RI_PUBLIC_URL'),
    riClientId: env.RI_CLIENT_ID,
    riClientSecret: env.RI_CLIENT_SECRET,
    riAudience: env.RI_AUDIENCE || '',
    oidcIssuer: url('OIDC_ISSUER'),
    oidcClientId: env.OIDC_CLIENT_ID,
    oidcClientSecret: env.OIDC_CLIENT_SECRET,
    sessionSecret: env.SESSION_SECRET,
    ownerGroup: env.OWNER_GROUP.trim(),
    didHost: env.DID_HOST.trim(),
  };
}
