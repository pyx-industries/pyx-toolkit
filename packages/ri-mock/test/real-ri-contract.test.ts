/**
 * The mock answers like the real RI, for every RI call the toolkit's client
 * makes. Each case makes the same kind of call to the mock as the recorded
 * one and compares the two answers: the same status, the same keys at every
 * level (none missing, none extra), the same kind of value under each key,
 * and the same exact value where a code or type name is expected.
 *
 * The real answers are in fixtures/real-ri-v0.7.3.json, recorded from a
 * local copy of the real RI with made-up data.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMockRi } from '../src/index.js';

interface Recorded {
  source: string;
  request: { method: string; path: string; body?: Record<string, any> };
  status: number;
  answer: any;
}
const real = (
  JSON.parse(readFileSync(new URL('./fixtures/real-ri-v0.7.3.json', import.meta.url), 'utf8')) as {
    answers: Record<string, Recorded>;
  }
).answers;

/** Every difference in keys or kinds of value between `mock` and `want`, as one line each. */
function shapeDiff(mock: unknown, want: unknown, path = '$'): string[] {
  const kind = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  if (kind(mock) !== kind(want)) return [`${path}: mock has ${kind(mock)}, real has ${kind(want)}`];
  if (Array.isArray(mock) && Array.isArray(want)) {
    if (want.length > 0 && mock.length === 0) return [`${path}: mock has an empty list, real has items`];
    if (want.length === 0) return mock.length > 0 ? [`${path}: mock has items, real has an empty list`] : [];
    return mock.flatMap((item, i) => shapeDiff(item, want[0], `${path}[${i}]`));
  }
  if (kind(mock) === 'object') {
    const m = mock as Record<string, unknown>;
    const w = want as Record<string, unknown>;
    return [
      ...Object.keys(m).filter((k) => !(k in w)).map((k) => `${path}.${k}: only the mock sends it`),
      ...Object.keys(w).filter((k) => !(k in m)).map((k) => `${path}.${k}: only the real RI sends it`),
      ...Object.keys(m).filter((k) => k in w).flatMap((k) => shapeDiff(m[k], w[k], `${path}.${k}`)),
    ];
  }
  return [];
}

/** The value at a dotted path; `[]` means every item of a list. */
function valuesAt(value: any, path: string): unknown[] {
  return path.split('.').reduce<unknown[]>(
    (found, part) =>
      found.flatMap((v: any) => (part === '[]' ? (Array.isArray(v) ? v : []) : v == null ? [] : [v[part]])),
    [value],
  );
}

/** Status, shape, and the exact values at each of `same` (each different value once). */
function expectLikeReal(name: string, got: { statusCode: number; body: string }, same: string[] = []) {
  const want = real[name]!;
  expect(got.statusCode, `${name}: status`).toBe(want.status);
  const body = got.body === '' ? '' : JSON.parse(got.body);
  expect(shapeDiff(body, want.answer), `${name}: shape`).toEqual([]);
  for (const path of same) {
    const distinct = (v: unknown) => [...new Set(valuesAt(v, path))];
    expect(distinct(body), `${name}: ${path}`).toEqual(distinct(want.answer));
  }
}

const DID_VALUES = ['type', 'method', 'status', 'isDefault'];

async function setUp() {
  const app = buildMockRi();
  const call = (method: string, url: string, payload?: unknown, tenant: string | null = 'tenant-a') =>
    app.inject({
      method: method as 'GET',
      url,
      headers: { host: 'mock-ri.test', ...(tenant ? { 'x-tenant-id': tenant } : {}) },
      ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
    });
  const made = await call('POST', '/api/v1/dids', real['did.create.201']!.request.body);
  const did = JSON.parse(made.body) as { id: string; did: string };
  /** The recorded issuance body, signed with this mock's DID. */
  const issueBody = (credentialType = 'DigitalFacilityRecord', types = ['DigitalFacilityRecord', 'VerifiableCredential']) => {
    const body = structuredClone(real['credential.issue.201']!.request.body!);
    body.credentialPayload.issuer.id = did.did;
    body.credentialPayload.type = types;
    body.credentialType = credentialType;
    return body;
  };
  return { app, call, made, did, issueBody };
}

describe('the mock answers like the real RI v0.7.3', () => {
  it('POST /api/v1/dids makes a MANAGED DID: 201', async () => {
    const { made } = await setUp();
    expectLikeReal('did.create.201', made, DID_VALUES);
  });

  it('POST /api/v1/dids with an alias that is taken: 409', async () => {
    const { call } = await setUp();
    const again = await call('POST', '/api/v1/dids', real['did.create.201']!.request.body);
    expectLikeReal('did.create.409', again);
  });

  it('GET /api/v1/dids lists the tenant\'s DIDs: 200', async () => {
    const { call } = await setUp();
    expectLikeReal('did.list.200', await call('GET', '/api/v1/dids'), ['data.[].method']);
  });

  it('GET /api/v1/dids/{id}: 200', async () => {
    const { call, did } = await setUp();
    expectLikeReal('did.get.200', await call('GET', `/api/v1/dids/${did.id}`), ['method']);
  });

  it("GET /api/v1/dids/{id} for another tenant's DID: 404", async () => {
    const { call, did } = await setUp();
    expectLikeReal('did.get.404', await call('GET', `/api/v1/dids/${did.id}`, undefined, 'tenant-b'), ['error']);
  });

  it('DELETE /api/v1/dids/{id}: 204 with no body, then 404', async () => {
    const { call, did } = await setUp();
    expectLikeReal('did.delete.204', await call('DELETE', `/api/v1/dids/${did.id}`));
    expectLikeReal('did.delete.404', await call('DELETE', `/api/v1/dids/${did.id}`), ['error']);
  });

  it('POST /api/v1/credentials: 201 with only the credentialId', async () => {
    const { call, issueBody } = await setUp();
    expectLikeReal('credential.issue.201', await call('POST', '/api/v1/credentials', issueBody()));
  });

  it("POST /api/v1/credentials with another tenant's DID: 400", async () => {
    const { call, issueBody } = await setUp();
    const refused = await call('POST', '/api/v1/credentials', issueBody(), 'tenant-b');
    expectLikeReal('credential.issue.400.not-registered', refused, ['code']);
  });

  const LIBRARY_VALUES = [
    'origin',
    'encrypted',
    'hasKey',
    'credential.credentialType',
    'verification.state',
    'verification.summary',
    'status.capture',
    'status.entries.[].statusPurpose',
    'detailsStatus',
  ];

  it('GET /api/v1/library/{id} for a DFR: 200, type DFR', async () => {
    const { call, issueBody } = await setUp();
    const { credentialId } = JSON.parse((await call('POST', '/api/v1/credentials', issueBody())).body);
    expectLikeReal('library.get.200.dfr', await call('GET', `/api/v1/library/${credentialId}`), LIBRARY_VALUES);
  });

  it('GET /api/v1/library/{id} for a DPP: 200, type DPP', async () => {
    const { call, issueBody } = await setUp();
    const body = issueBody('DigitalProductPassport', ['DigitalProductPassport', 'VerifiableCredential']);
    const { credentialId } = JSON.parse((await call('POST', '/api/v1/credentials', body)).body);
    expectLikeReal('library.get.200.dpp', await call('GET', `/api/v1/library/${credentialId}`), LIBRARY_VALUES);
  });

  it("GET /api/v1/library/{id} for another tenant's credential: 404", async () => {
    const { call, issueBody } = await setUp();
    const { credentialId } = JSON.parse((await call('POST', '/api/v1/credentials', issueBody())).body);
    expectLikeReal('library.get.404', await call('GET', `/api/v1/library/${credentialId}`, undefined, 'tenant-b'), ['code']);
  });

  async function issued() {
    const s = await setUp();
    const { credentialId } = JSON.parse((await s.call('POST', '/api/v1/credentials', s.issueBody())).body);
    const library = JSON.parse((await s.call('GET', `/api/v1/library/${credentialId}`)).body);
    return { ...s, library };
  }

  it('POST /api/v1/credentials/verify, signature good: 200', async () => {
    const { call, library } = await issued();
    const checked = await call('POST', '/api/v1/credentials/verify', { uri: library.storageUri }, null);
    expectLikeReal('verify.200.verified', checked, ['verified', 'credential.type']);
  });

  it('POST /api/v1/credentials/verify, DID gone: 200, not verified', async () => {
    const { call, did, library } = await issued();
    await call('DELETE', `/api/v1/dids/${did.id}`);
    const checked = await call('POST', '/api/v1/credentials/verify', { uri: library.storageUri }, null);
    expectLikeReal('verify.200.not-verified', checked, ['verified', 'error.type']);
  });

  it('POST /api/v1/credentials/verify without a uri: 400', async () => {
    const { call } = await setUp();
    expectLikeReal('verify.400', await call('POST', '/api/v1/credentials/verify', {}, null), ['error']);
  });
});
