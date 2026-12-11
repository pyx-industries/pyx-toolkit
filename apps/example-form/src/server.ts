/**
 * example-form: @pyx-industries/credential-form in a page, issuing through @pyx-industries/ri-client.
 *
 * With no settings it starts its own mock RI, so one command is enough. See .env.example for the rest.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildRiClient } from '@pyx-industries/ri-client';
import { buildMockRi } from '@pyx-industries/ri-mock';
import { createServer } from 'vite';
import { buildApp } from './app.js';

if (existsSync('.env')) process.loadEnvFile('.env');
/** An empty setting counts as not set. */
const env = (name: string) => process.env[name] || null;

const PORT = Number(env('PORT') ?? '5200');
const HOST = env('HOST') ?? '127.0.0.1';
const APP_PUBLIC_URL = env('APP_PUBLIC_URL') ?? `http://${HOST}:${PORT}`;

const authMode = env('RI_AUTH_MODE') ?? 'header';
if (authMode !== 'header' && authMode !== 'bearer') throw new Error('RI_AUTH_MODE has to be header (a mock RI) or bearer (a real one).');
const mock = authMode === 'header';

let baseUrl = env('RI_BASE_URL');
if (!baseUrl) {
  if (!mock) throw new Error('Set RI_BASE_URL to the address of your RI.');
  baseUrl = await buildMockRi().listen({ port: 0, host: '127.0.0.1' });
}

const riClient = buildRiClient({
  config: {
    baseUrl,
    authMode,
    oidcIssuer: env('RI_OIDC_ISSUER'),
    oidcClientId: env('RI_OIDC_CLIENT_ID'),
    oidcClientSecret: env('RI_OIDC_CLIENT_SECRET'),
    oidcAudience: env('RI_OIDC_AUDIENCE'),
  },
  tenantId: 'example-form',
});
if (!riClient) throw new Error('For a real RI, set RI_OIDC_ISSUER, RI_OIDC_CLIENT_ID and RI_OIDC_CLIENT_SECRET.');

const name = env('ISSUER_NAME') ?? 'Example Issuer (test)';
let did = env('ISSUER_DID');
if (!did) {
  if (!mock) throw new Error('Set ISSUER_DID to a DID your tenant has on the RI.');
  // A new mock has no DIDs yet.
  did = (await riClient.createManagedDid({ alias: 'example.com:test-issuer', name })).did;
}

const notice = env('TEMPLATE_NOTICE') ?? (mock ? "Test only. A mock issued this, so it isn't a real credential." : '');

const app = buildApp({ riClient, issuer: { id: did, name }, publicUrl: APP_PUBLIC_URL, mock, notice });

const vite = await createServer({
  configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
  // Reloads the page when its code changes, over this app's own port.
  server: { middlewareMode: true, hmr: { server: app.server } },
});
app.setNotFoundHandler((req, reply) => {
  reply.hijack();
  vite.middlewares(req.raw, reply.raw);
});

await app.listen({ port: PORT, host: HOST });
console.log(`example-form is running. Open ${APP_PUBLIC_URL}`);
if (mock) console.log(`It issues on a mock at ${baseUrl}, so the credentials are only tests.`);
