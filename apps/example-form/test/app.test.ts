import { createHash, createPublicKey, verify } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { check, emptyValue, readSchema, toCredential, type Field } from '@pyx-industries/credential-form';
import { createRiClient, type RiDidRecord } from '@pyx-industries/ri-client';
import { buildMockRi, createStore } from '@pyx-industries/ri-mock';
import { buildApp, digestMultibase } from '../src/app.js';
import { TYPES } from '../src/types.js';

const PUBLIC_URL = 'http://example-form.test';
const store = createStore();
const ri = buildMockRi({ store });
let app: FastifyInstance;
let did: RiDidRecord;

beforeAll(async () => {
  const riClient = createRiClient({ baseUrl: await ri.listen({ port: 0, host: '127.0.0.1' }), auth: { mode: 'header', tenantId: 'test' } });
  did = await riClient.createManagedDid({ alias: 'example.com:test-issuer' });
  app = buildApp({ riClient, issuer: { id: did.did, name: 'Example Issuer' }, publicUrl: PUBLIC_URL, mock: true });
});
afterAll(() => Promise.all([app.close(), ri.close()]));

/** The required fields, filled in with something that fits. */
function fill(f: Field): any {
  if (f.kind === 'group') return { ...(emptyValue(f) as object), ...Object.fromEntries(f.fields().filter((c) => c.required).map((c) => [c.key, fill(c)])) };
  if (f.kind === 'either') return { [f.options()[0]!.key]: fill(f.options()[0]!) };
  if (f.kind === 'list') return [fill(f.item()!)];
  if (f.choices.length) return f.choices[0];
  return { url: 'https://example.com/x', date: '2026-01-31', datetime: '2026-01-31T09:00', number: '1', yesno: 'yes' }[f.kind as string] ?? 'Example';
}
const post = (payload: object) => app.inject({ method: 'POST', url: '/api/credentials', payload });

describe.each(Object.entries(TYPES))('%s', (key, type) => {
  const form = readSchema(type.schema, type.wording);

  it('is signed by the RI, fits its schema and points to its template', async () => {
    const made = await post({ type: key, subject: toCredential(form, fill(form)) });
    expect(made.statusCode, made.body).toBe(201);
    const { credential, mock, storageUri } = (await app.inject(`/api/credentials/${made.json().id}`)).json();
    expect(mock).toBe(true);
    expect(check(type.schema, credential)).toEqual({});
    expect(credential.type).toContain(type.credentialType);
    expect(credential.issuer.id).toBe(did.did);

    const jws = ((await (await fetch(storageUri)).json()) as { id: string }).id.split(',')[1]!;
    const [header, payload, signature] = jws.split('.') as [string, string, string];
    // The RI doesn't hand out the key, so take it from the mock's own store.
    const { publicKeyJwk } = [...store.dids.values()].find((d) => d.did === did.did)!;
    const publicKey = createPublicKey({ key: { ...publicKeyJwk }, format: 'jwk' });
    expect(verify(null, Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);

    const [template] = credential.renderMethod;
    const page = await app.inject(template.url.replace(PUBLIC_URL, ''));
    expect(page.headers['access-control-allow-origin']).toBe('*');
    expect(template.digestMultibase).toBe(digestMultibase(page.rawPayload));
  });
  it('is refused when nothing is filled in', async () => {
    const refused = await post({ type: key, subject: toCredential(form, emptyValue(form)) });
    expect(refused.statusCode).toBe(400);
    expect(Object.keys(refused.json().problems).length).toBeGreaterThan(0);
  });
});

it('makes the facility ID itself, whatever was sent', async () => {
  const form = readSchema(TYPES.dfr.schema, TYPES.dfr.wording);
  const made = await post({ type: 'dfr', subject: { ...(toCredential(form, fill(form)) as object), id: 'https://example.com/someone-else' } });
  const { credential } = (await app.inject(`/api/credentials/${made.json().id}`)).json();
  expect(credential.credentialSubject.id).toMatch(/^http:\/\/example-form\.test\/facilities\/[0-9a-f-]{36}$/);
});

it('covers a notice with the fingerprint in the credential', async () => {
  const form = readSchema(TYPES.dia.schema, TYPES.dia.wording);
  const riClient = createRiClient({ baseUrl: ri.listeningOrigin, auth: { mode: 'header', tenantId: 'test' } });
  const ask = async (notice?: string) => {
    const one = buildApp({ riClient, issuer: { id: did.did, name: 'Example Issuer' }, publicUrl: PUBLIC_URL, mock: true, ...(notice ? { notice } : {}) });
    const made = await one.inject({ method: 'POST', url: '/api/credentials', payload: { type: 'dia', subject: toCredential(form, fill(form)) } });
    const [template] = (await one.inject(`/api/credentials/${made.json().id}`)).json().credential.renderMethod;
    const page = await one.inject(template.url.replace(PUBLIC_URL, ''));
    expect(template.digestMultibase).toBe(digestMultibase(page.rawPayload));
    return { digest: template.digestMultibase, html: page.body };
  };
  const [off, on] = [await ask(), await ask('For <training> only')];
  expect(off.html).not.toContain('class="notice"');
  expect(on.html).toContain('For &#60;training&#62; only');
  expect(on.digest).not.toBe(off.digest);
});

it('says so when there is no such type or credential', async () => {
  expect((await post({ type: 'constructor' })).statusCode).toBe(400);
  expect((await app.inject({ method: 'POST', url: '/api/credentials' })).statusCode).toBe(400);
  expect((await app.inject('/api/credentials/nope')).statusCode).toBe(404);
});

it('says so when the RI refuses or is away', async () => {
  const form = readSchema(TYPES.dia.schema, TYPES.dia.wording);
  const payload = { type: 'dia', subject: toCredential(form, fill(form)) };
  const withRi = (baseUrl: string) => buildApp({ riClient: createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 'somebody-else' } }), issuer: { id: did.did, name: 'Example Issuer' }, publicUrl: PUBLIC_URL, mock: true });
  const ask = async (baseUrl: string) => (await withRi(baseUrl).inject({ method: 'POST', url: '/api/credentials', payload })).json().message;
  expect(await ask(ri.listeningOrigin)).toContain('not found for tenant');
  expect(await ask('http://127.0.0.1:1')).toBe("Couldn't reach the Reference Implementation.");
});

it('writes the fingerprint as a base58 multihash', () => {
  const digest = digestMultibase(Buffer.from('hello'));
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const number = [...digest.slice(1)].reduce((n, c) => n * 58n + BigInt(alphabet.indexOf(c)), 0n);
  expect(number.toString(16).padStart(68, '0')).toBe(`1220${createHash('sha256').update('hello').digest('hex')}`);
});
