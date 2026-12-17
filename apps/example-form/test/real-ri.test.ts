/**
 * Every type, all the way round on a real Reference Implementation (RI): fill the form in, issue, open, check.
 * The mock signs anything. The real one can refuse a credential, so only this shows that it doesn't. Skipped
 * unless all three are set, and only for a local test stack, because what it issues stays there:
 *
 *   RI_E2E_BASE_URL=http://localhost:3003 RI_E2E_TOKEN=<an access token> RI_E2E_ISSUER_DID=<a DID of that account> npm test -w apps/example-form
 */
import { afterAll, describe, expect, it } from 'vitest';
import { check, readSchema, toCredential } from '@pyx-industries/credential-form';
import { createRiClient } from '@pyx-industries/ri-client';
import { fillEverything } from '../../../packages/credential-form/test/helpers.js';
import { buildApp } from '../src/app.js';
import { TYPES } from '../src/types.js';
import { fill } from './fill.js';

const { RI_E2E_BASE_URL: baseUrl = '', RI_E2E_TOKEN: token = '', RI_E2E_ISSUER_DID: did = '' } = process.env;
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(baseUrl);
const PUBLIC_URL = 'http://localhost:5200';

describe.skipIf(!local || !token || !did)('on a real Reference Implementation', () => {
  const riClient = createRiClient({ baseUrl, auth: { mode: 'bearer', tokenProvider: { getAccessToken: async () => token } } });
  const app = buildApp({ riClient, issuer: { id: did, name: 'Example Issuer' }, publicUrl: PUBLIC_URL, mock: false, notice: 'Test only.' });
  afterAll(() => app.close());

  describe.each(Object.entries(TYPES))('%s', (key, type) => {
    const form = readSchema(type.schema, type.wording);
    it.each([['the required fields', fill], ['every field', fillEverything]])('issues, opens and verifies with %s', { timeout: 60_000 }, async (_, filled) => {
      const made = await app.inject({ method: 'POST', url: '/api/credentials', payload: { type: key, subject: toCredential(form, filled(form)) } });
      expect(made.statusCode, made.body).toBe(201);
      const opened = await app.inject(`/api/credentials/${made.json().id}`);
      expect(opened.statusCode, opened.body).toBe(200);
      const { credential, storageUri } = opened.json();
      expect(check(type.schema, credential)).toEqual({});
      expect(credential.type).toContain(type.credentialType);
      expect(credential.issuer.id).toBe(did);
      expect(await riClient.verifyCredential({ uri: storageUri })).toMatchObject({ verified: true, issuerDid: did });
    });
  });
});
