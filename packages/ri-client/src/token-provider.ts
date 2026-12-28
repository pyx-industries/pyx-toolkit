/**
 * OIDC M2M (client_credentials) token provider, with Zitadel's endpoint and
 * scopes as the defaults.
 *
 * Adapted from RBA's ZitadelClientCredentialsTokenProvider (keeping just the
 * minimum: client_credentials grant with the three Zitadel scopes, in-memory
 * cache with a refresh margin, in-flight dedup). The RBA version adds
 * logging redaction, retry policies, and a fresh-secret 400 retry loop —
 * add those back once we hit production and need them.
 */

const REFRESH_MARGIN_MS = 60_000;

export interface TokenProvider {
  getAccessToken(): Promise<string>;
}

interface ZitadelTokenProviderOpts {
  /** OIDC issuer base URL, e.g. https://auth.example.com (no trailing slash). */
  issuerUrl: string;
  tokenEndpoint?: string | undefined;
  scopes?: readonly string[] | undefined;
  clientId: string;
  clientSecret: string;
  /** Zitadel project id of the RI — the resource server that checks the audience. */
  audience: string;
}

/**
 * Error thrown when the OIDC token endpoint refuses the client_credentials
 * grant. Carries enough context (URL, client id, audience, response body) to
 * diagnose misconfiguration without exposing the client secret.
 */
export class ZitadelTokenError extends Error {
  constructor(
    public readonly endpoint: string,
    public readonly status: number,
    public readonly body: string,
    public readonly clientId: string,
    public readonly audience: string,
  ) {
    super(
      `OIDC token request failed: POST ${endpoint} -> HTTP ${status}. ` +
        `client_id=${clientId}, audience=${audience}. ` +
        `Response: ${body.slice(0, 300)}`,
    );
    this.name = 'ZitadelTokenError';
  }
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
}

export class ZitadelTokenProvider implements TokenProvider {
  private cachedToken: string | null = null;
  private expiresAt = 0;
  private inFlight: Promise<string> | null = null;
  private readonly tokenEndpoint: string;

  constructor(private readonly opts: ZitadelTokenProviderOpts) {
    // Strip a trailing slash so the derived endpoint URL doesn't end up with
    // a double slash — Zitadel v4 400s on `//oauth/v2/token`.
    const issuer = opts.issuerUrl.replace(/\/$/, '');
    this.tokenEndpoint = opts.tokenEndpoint ?? `${issuer}/oauth/v2/token`;
  }

  async getAccessToken(): Promise<string> {
    if (this.cachedToken && Date.now() < this.expiresAt - REFRESH_MARGIN_MS) {
      return this.cachedToken;
    }
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.refresh().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async refresh(): Promise<string> {
    const scopes = this.opts.scopes ?? [
      'openid',
      `urn:zitadel:iam:org:project:id:${this.opts.audience}:aud`,
      'urn:zitadel:iam:org:projects:roles',
    ];

    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.opts.clientId,
      client_secret: this.opts.clientSecret,
    });
    if (scopes.length) body.set('scope', scopes.join(' '));

    const response = await fetch(this.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new ZitadelTokenError(
        this.tokenEndpoint,
        response.status,
        text,
        this.opts.clientId,
        this.opts.audience,
      );
    }

    const data = (await response.json()) as Partial<TokenResponse>;
    if (typeof data.access_token !== 'string' || !data.access_token) {
      throw new Error(
        `OIDC token response missing access_token (endpoint ${this.tokenEndpoint})`,
      );
    }
    if (typeof data.expires_in !== 'number' || !Number.isFinite(data.expires_in)) {
      throw new Error(
        `OIDC token response has invalid expires_in (endpoint ${this.tokenEndpoint})`,
      );
    }

    this.cachedToken = data.access_token;
    this.expiresAt = Date.now() + data.expires_in * 1000;
    return data.access_token;
  }
}

/**
 * Trivial "token provider" that returns a static tenant id for the mock RI.
 * Used when config.ri.authMode === 'header' — the mock reads x-tenant-id
 * instead of validating a Bearer token. This provider is never passed as
 * the Authorization header; it exists so the client can stay auth-agnostic
 * and delegate the header shape to {@link RiAuth}.
 */
export class StaticTenantProvider implements TokenProvider {
  constructor(private readonly tenantId: string) {}
  async getAccessToken(): Promise<string> {
    return this.tenantId;
  }
}

/**
 * R3: forwards the authenticated user's Zitadel access token to the RI.
 * Used when a user session is present so RI operations execute under the
 * user's own tenant claim (groups: [tenant:<user-id>]) instead of the
 * shared ta-dash-dev M2M.
 *
 * Expiry check is a cheap client-side guard: if the stored token is past
 * its `expiresAt`, the provider throws so the caller 401s instead of
 * silently making a request with an expired token.
 */
export class UserSessionTokenProvider implements TokenProvider {
  constructor(private readonly token: string, private readonly expiresAt?: number) {}
  async getAccessToken(): Promise<string> {
    if (this.expiresAt && Date.now() >= this.expiresAt) {
      throw new Error(
        'User session access token is expired; user needs to re-authenticate',
      );
    }
    return this.token;
  }
}
