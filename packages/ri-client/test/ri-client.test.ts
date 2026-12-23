import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildMockRi, createStore, type MockRiStore } from '@pyx-industries/ri-mock';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { importJWK, jwtVerify } from 'jose';
import { createRiClient, managedDidSuffix, RiHttpError } from '../src/index.js';

/**
 * End-to-end integration between ta-dash's RI client and the mock RI,
 * exercised over a real HTTP loopback socket (ephemeral port). This proves
 * the client's wire shape — header auth, request body, response shape —
 * against the mock's implementation of the RI contract.
 */
describe('RI client <-> mock RI (end-to-end)', () => {
  let mock: FastifyInstance;
  let baseUrl: string;
  let store: MockRiStore;

  beforeEach(async () => {
    store = createStore();
    mock = buildMockRi({ store });
    baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
  });

  afterEach(async () => {
    await mock.close();
  });

  it('mints a MANAGED did:web and lists it back', async () => {
    const client = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 'user-alice' } });
    const record = await client.createManagedDid({ alias: 'community.pyx.io:users:alice' });
    expect(record.did).toBe('did:web:community.pyx.io:users:alice');
    // Like the real RI: not the default unless asked, and no key or alias in the answer.
    expect(record.isDefault).toBe(false);
    expect(record.publicKeyJwk).toBeUndefined();
    expect(record.alias).toBeUndefined();

    const list = await client.listDids();
    expect(list).toHaveLength(1);
    expect(list[0]?.did).toBe(record.did);
  });

  it('adopts an existing DID when the alias is already registered (409 path)', async () => {
    const client = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 'user-alice' } });
    const first = await client.createManagedDid({ alias: 'community.pyx.io:users:alice' });
    const second = await client.createManagedDid({ alias: 'community.pyx.io:users:alice' });
    expect(second.id).toBe(first.id);
  });

  it('isolates tenants — same alias under two tenants is allowed', async () => {
    const alice = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 't-alice' } });
    const bob = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 't-bob' } });
    const a = await alice.createManagedDid({ alias: 'community.pyx.io:users:alice' });
    const b = await bob.createManagedDid({ alias: 'community.pyx.io:users:alice' });
    expect(a.did).toBe(b.did);
    expect(a.id).not.toBe(b.id); // different tenants, different records
    const aliceList = await alice.listDids();
    expect(aliceList).toHaveLength(1); // tenant-scoped listing
  });

  it('issues a credential, returns credentialId, library record exposes an embedded JWS that verifies', async () => {
    const client = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 'user-alice' } });
    const did = await client.createManagedDid({ alias: 'community.pyx.io:users:alice' });
    const issuance = await client.issueCredential({
      credentialPayload: {
        type: ['VerifiableCredential', 'DigitalFacilityRecord'],
        issuer: { id: did.did },
        credentialSubject: { name: "Alice's farm" },
      },
      credentialType: 'DigitalFacilityRecord',
      version: '0.7.0',
    });
    expect(issuance.credentialId).toMatch(/^[0-9a-f-]{36}$/);

    // Pull the library record, then the stored artifact, and verify the
    // embedded JWS against the DID's public key.
    const library = await client.getLibraryRecord(issuance.credentialId);
    expect(library.verification.state).toBe('complete');
    expect(library.verification.summary).toBe('verified');
    expect(library.storageUri).toBeTruthy();

    const artifactRes = await fetch(library.storageUri!);
    const artifact = (await artifactRes.json()) as { id: string };
    const jws = artifact.id.replace(/^data:application\/vc\+jwt,/, '');
    const key = await importJWK([...store.dids.values()].find((d) => d.did === did.did)!.publicKeyJwk, 'EdDSA');
    const verified = await jwtVerify(jws, key);
    expect((verified.payload as { credentialSubject?: { name?: string } }).credentialSubject?.name).toBe(
      "Alice's farm",
    );
  });

  it('gives back the same credential for the same idempotency key', async () => {
    const client = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 'user-alice' } });
    const did = await client.createManagedDid({ alias: 'example.com:users:alice' });
    const issue = (name: string, idempotencyKey?: string) =>
      client.issueCredential({
        credentialPayload: { name, issuer: { id: did.did } },
        credentialType: 'DigitalFacilityRecord',
        version: '0.7.0',
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });
    const { credentialId } = await issue('A', 'key-1');
    expect((await issue('A', 'key-1')).credentialId).toBe(credentialId);
    await expect(issue('B', 'key-1')).rejects.toMatchObject({ status: 422 });
    expect((await issue('A', 'key-2')).credentialId).not.toBe(credentialId);
    expect((await issue('A')).credentialId).not.toBe(credentialId);
  });

  it('refuses requests without a tenant header', async () => {
    // Directly instantiate with an empty tenantId to simulate a bad caller.
    const client = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: '' } });
    await expect(client.listDids()).rejects.toBeInstanceOf(RiHttpError);
  });
});

describe('adopting a DID after a 409, as the real RI answers', () => {
  let server: Server;
  afterEach(() => server.close());

  it('finds the DID by its address when the list has no alias', async () => {
    // How the real RI writes the DID for the alias community.pyx.io:users:alice.
    const did = 'did:web:vckit.example.com:communitypyxiousersalice';
    server = createServer(async (req, res) => {
      for await (const _ of req);
      const listed = { id: 'd1', did, type: 'MANAGED', method: 'DID_WEB', keyId: `${did}#key-1`, isDefault: true, status: 'ACTIVE', createdAt: '2026-12-15T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z' };
      const [status, body] = req.method === 'POST' ? [409, { error: 'A DID with this alias already exists' }] : [200, { data: [listed] }];
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const client = createRiClient({ baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, auth: { mode: 'header', tenantId: 't1' } });
    expect((await client.createManagedDid({ alias: 'community.pyx.io:users:alice' })).did).toBe(did);
  });

  it('normalises an alias the way the RI does', () => {
    expect(managedDidSuffix('community.pyx.io:users:Alice Smith')).toBe('communitypyxiousersalice-smith');
    expect(managedDidSuffix('--a  b--')).toBe('a-b');
  });
});
