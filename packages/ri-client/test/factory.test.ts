import { afterEach, expect, it, vi } from 'vitest';
import { buildRiClient, UserTokenRequiredError, type RiConfig } from '../src/index.js';

const config: RiConfig = {
  baseUrl: 'https://ri.example.com',
  authMode: 'bearer',
  oidcIssuer: 'https://auth.example.com',
  oidcClientId: 'app',
  oidcClientSecret: 'made-up',
  oidcAudience: '42',
};
const asMember = (more: object, c = config) => buildRiClient({ config: c, tenantId: 'u1', requireUserToken: true, ...more });

it('acts as a member only with a token that still works', () => {
  expect(() => asMember({})).toThrow(UserTokenRequiredError);
  expect(() => asMember({ userAccessToken: 't', userAccessTokenExpiresAt: Date.now() - 1 })).toThrow(UserTokenRequiredError);
  expect(asMember({ userAccessToken: 't', userAccessTokenExpiresAt: Date.now() + 60_000 })).not.toBeNull();
});

it('still works without one for the mock, and for anything not done as a member', () => {
  expect(asMember({}, { ...config, authMode: 'header' })).not.toBeNull();
  expect(buildRiClient({ config, tenantId: 'public-view' })).not.toBeNull();
});

afterEach(() => { vi.unstubAllGlobals(); });

const endpoint = 'https://auth.example.com/realms/demo/protocol/openid-connect/token';
const grant = 'grant_type=client_credentials&client_id=app&client_secret=made-up';

it.each([
  {
    settings: { oidcIssuer: 'https://auth.example.com/' },
    url: 'https://auth.example.com/oauth/v2/token',
    body: grant + '&scope=openid+urn%3Azitadel%3Aiam%3Aorg%3Aproject%3Aid%3A42%3Aaud+urn%3Azitadel%3Aiam%3Aorg%3Aprojects%3Aroles',
  },
  {
    settings: { oidcTokenEndpoint: endpoint, oidcScopes: ['openid', 'profile'] },
    url: endpoint,
    body: grant + '&scope=openid+profile',
  },
  {
    settings: { oidcTokenEndpoint: endpoint, oidcScopes: [] },
    url: endpoint,
    body: grant,
  },
])('posts the expected client credentials for $settings', async ({ settings, url, body }) => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'test', expires_in: 300 }))
    .mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch', request);
  const client = buildRiClient({ config: { ...config, ...settings }, tenantId: 'test' });
  await client!.listDids();
  expect(request).toHaveBeenNthCalledWith(1, url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
});

it.each([
  [400, { error: 'invalid_scope' }, 'HTTP 400'],
  [200, {}, 'missing access_token'],
  [200, { access_token: 'test' }, 'invalid expires_in'],
] as const)('reports provider errors without assuming Zitadel: %s %j', async (status, data, detail) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(data, { status })));
  const client = buildRiClient({
    config: { ...config, oidcTokenEndpoint: endpoint, oidcScopes: [] },
    tenantId: 'test',
  });
  const result = client!.listDids();
  await expect(result).rejects.toThrow(detail);
  await expect(result).rejects.toThrow(endpoint);
  await expect(result).rejects.toMatchObject({ name: expect.not.stringMatching(/Zitadel/), message: expect.not.stringMatching(/Zitadel/) });
});
