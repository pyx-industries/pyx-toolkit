/**
 * Calls the real RI v0.7.3 turns down, so a test can't pass on the mock and
 * fail on the real one. No recorded answers for these: the texts and codes
 * are the real RI's own, from its source (issue-credential-request.ts and
 * dids/[id]/route.ts).
 */
import { describe, expect, it } from 'vitest';
import { buildMockRi } from '../src/index.js';

async function setUp() {
  const app = buildMockRi();
  const call = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown>) => {
    const res = await app.inject({ method, url, headers: { host: 'mock-ri.test', 'x-tenant-id': 'tenant-a' }, ...(payload ? { payload } : {}) });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
  };
  const did = (await call('POST', '/api/v1/dids', { type: 'MANAGED', method: 'DID_WEB', alias: 'maker.test' })).body as {
    id: string;
    did: string;
  };
  const issue = (over: Record<string, unknown> = {}, payload: Record<string, unknown> = { issuer: { id: did.did } }) =>
    call('POST', '/api/v1/credentials', {
      credentialPayload: { type: ['VerifiableCredential', 'DigitalFacilityRecord'], ...payload },
      credentialType: 'DigitalFacilityRecord',
      version: '0.7.0',
      ...over,
    });
  return { call, did, issue };
}

describe('the mock refuses what the real RI refuses', () => {
  it('issues when everything the real RI needs is there', async () => {
    const { issue } = await setUp();
    expect((await issue()).status).toBe(201);
  });

  it('needs a version', async () => {
    const { issue } = await setUp();
    expect(await issue({ version: undefined })).toEqual({ status: 400, body: { error: 'version: is required' } });
  });

  it("signs only with the payload's own issuer, not the top-level one", async () => {
    const { issue, did } = await setUp();
    const refused = await issue({ issuer: { id: did.did } }, {});
    expect(refused).toEqual({
      status: 400,
      body: { error: 'credentialPayload.issuer.id is required', code: 'ISSUER_DID_REQUIRED' },
    });
  });

  it('refuses a payload that brings its own credentialStatus', async () => {
    const { issue, did } = await setUp();
    const refused = await issue({}, { issuer: { id: did.did }, credentialStatus: { type: 'BitstringStatusListEntry' } });
    expect(refused).toMatchObject({ status: 400, body: { code: 'CREDENTIAL_STATUS_NOT_ACCEPTED' } });
  });

  it('refuses a self-managed DID that is not verified yet', async () => {
    const { call, issue } = await setUp();
    const own = (await call('POST', '/api/v1/dids', { type: 'SELF_MANAGED', method: 'DID_WEB', alias: 'own.test' })).body;
    const refused = await issue({}, { issuer: { id: own.did } });
    expect(refused).toMatchObject({ status: 400, body: { code: 'ISSUER_DID_NOT_ISSUABLE' } });
  });

  it('does not delete the default DID', async () => {
    const { call } = await setUp();
    const main = (await call('POST', '/api/v1/dids', { type: 'MANAGED', method: 'DID_WEB', alias: 'main.test', isDefault: true }))
      .body as { id: string };
    expect(await call('DELETE', `/api/v1/dids/${main.id}`)).toEqual({
      status: 400,
      body: { error: 'Cannot delete a DID currently flagged isDefault - clear the flag via the update endpoint first' },
    });
    expect((await call('GET', `/api/v1/dids/${main.id}`)).status).toBe(200);
  });
});
