import { expect, it } from 'vitest';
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
