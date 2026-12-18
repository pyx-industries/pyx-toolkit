import type { RiClient } from './client.js';
import { createRiClient } from './client.js';
import { UserSessionTokenProvider, ZitadelTokenProvider } from './token-provider.js';

/**
 * Config shape the factory needs. Consumer applications (ta-dash, example-issuer,
 * customer CAPs) provide this from their own validated env config — @pyx-industries/ri-client
 * does not read env vars itself (E-5 dependency contract per ARC-001-EJM-v1.0).
 */
export interface RiConfig {
  /** UNTP RI base URL, e.g. `https://ri.yours.com`. Null = RI not configured. */
  baseUrl: string | null;
  /** Auth strategy: `header` (mock/dev) or `bearer` (production OIDC M2M). */
  authMode: 'header' | 'bearer';
  oidcIssuer: string | null;
  oidcClientId: string | null;
  oidcClientSecret: string | null;
  /** Zitadel project audience / resource id. */
  oidcAudience: string | null;
  /** Full client credentials endpoint. Defaults to <issuer>/oauth/v2/token. */
  oidcTokenEndpoint?: string | null;
  /** Defaults to the Zitadel scopes. Use [] to omit scope. */
  oidcScopes?: readonly string[] | null;
}

export interface BuildRiClientOptions {
  /** Config injected from the consumer app. */
  config: RiConfig;
  /**
   * Tenant id for the mock's `header` auth mode. Also useful as a log
   * label in `bearer` mode (which routes tenancy via the token's `groups`
   * claim, not a header).
   */
  tenantId: string;
  /**
   * R3: when set, use the user's Zitadel access token to call the RI so
   * operations run under the user's own tenant (per-user DIDs + library).
   * When absent, falls back to the shared M2M.
   */
  userAccessToken?: string;
  /** Epoch ms when the user access token expires. */
  userAccessTokenExpiresAt?: number;
  /**
   * Set this for anything done as a member. In `bearer` mode it throws
   * `UserTokenRequiredError` when they have no valid token, so the app can
   * ask them to sign in again, instead of falling back to the shared M2M.
   */
  requireUserToken?: boolean;
}

/** The member has to sign in again before the RI can act for them. */
export class UserTokenRequiredError extends Error {
  constructor() {
    super('This needs the member to sign in again');
    this.name = 'UserTokenRequiredError';
  }
}

/**
 * Build the configured RI client based on injected config + `authMode`
 * + optional user-session context.
 *
 * Returns `null` when the RI isn't configured — callers should check
 * `config.baseUrl != null` + whether all `bearer`-mode OIDC fields are set
 * before invoking this.
 *
 * Three effective modes:
 *   - `header` (dev loop against a mock RI): sends `x-tenant-id`.
 *   - `bearer` with a user access token (R3 per-user path): forwards the
 *     authenticated user's own token; the RI resolves the tenant from the
 *     token's `groups` claim.
 *   - `bearer` without a user token (M2M fallback, public-view flows):
 *     OIDC client_credentials against the configured provider.
 */
export function buildRiClient(options: BuildRiClientOptions): RiClient | null {
  const { config } = options;
  if (!config.baseUrl) return null;

  if (config.authMode === 'header') {
    return createRiClient({
      baseUrl: config.baseUrl,
      auth: { mode: 'header', tenantId: options.tenantId },
    });
  }

  const { userAccessToken: token, userAccessTokenExpiresAt: expiresAt } = options;
  if (options.requireUserToken && (!token || (expiresAt !== undefined && Date.now() >= expiresAt))) {
    throw new UserTokenRequiredError();
  }

  if (options.userAccessToken) {
    const tokenProvider = new UserSessionTokenProvider(
      options.userAccessToken,
      options.userAccessTokenExpiresAt,
    );
    return createRiClient({
      baseUrl: config.baseUrl,
      auth: { mode: 'bearer', tokenProvider },
    });
  }

  if (!config.oidcIssuer || !config.oidcClientId || !config.oidcClientSecret) {
    return null;
  }

  const tokenProvider = new ZitadelTokenProvider({
    issuerUrl: config.oidcIssuer,
    tokenEndpoint: config.oidcTokenEndpoint ?? undefined,
    scopes: config.oidcScopes ?? undefined,
    clientId: config.oidcClientId,
    clientSecret: config.oidcClientSecret,
    audience: config.oidcAudience ?? '',
  });

  return createRiClient({
    baseUrl: config.baseUrl,
    auth: { mode: 'bearer', tokenProvider },
  });
}
