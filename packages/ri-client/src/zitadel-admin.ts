/**
 * Zitadel Admin API client — used by ta-dash to provision per-user
 * tenant roles on the RI's project (R3).
 *
 * When a new community user SSOs for the first time, ta-dash:
 *   1. Looks at the user's federated IDP link to find their stable
 *      central-IDP sub (survives the staging→central IDP migration).
 *   2. Ensures a project role `tenant:<central-sub>` exists on the
 *      RI's project (creates idempotently).
 *   3. Grants that role to the user's right-hand Zitadel user record.
 *
 * On the user's next access-token mint (or an immediate refresh in-
 * callback), the `groups` claim will contain `["tenant:<central-sub>"]`
 * and the RI's closed-mode tenancy resolver maps it to a per-user
 * tenant row + default DID.
 *
 * Uses a dedicated machine user (`ta-dash-admin`) with
 * IAM_PROJECT_ROLE_WRITE + IAM_USER_GRANT_WRITE manager roles. Separate
 * from `ta-dash-dev` to keep permission blast radius small.
 */

const TENANT_ROLE_PREFIX = 'tenant:';

export class ZitadelAdminClient {
  /**
   * Uses a Personal Access Token (PAT) rather than client_credentials.
   * Zitadel's Management API wants its own internal audience, which
   * client_credentials with our per-project audience scope doesn't
   * produce. PATs sidestep the audience dance — the PAT is issued with
   * management-API-ready scope by Zitadel at generation time.
   */
  constructor(
    private readonly baseUrl: string,
    private readonly pat: string,
  ) {}

  /**
   * Compute the tenant role key for a central-IDP sub. Stable across
   * the staging-IDP → central-IDP migration (the central sub doesn't
   * change; what changes is which Zitadel mints the user's token).
   */
  static tenantRoleKey(centralSub: string): string {
    return `${TENANT_ROLE_PREFIX}${centralSub}`;
  }

  /**
   * Fetch the user's external IDP links so we can resolve the central-
   * IDP sub for a right-hand JIT user. Returns the first link; most
   * JIT users only have one external IDP.
   */
  async getUserIdpLinks(userId: string): Promise<Array<{ idpId: string; externalUserId: string; displayName?: string }>> {
    const res = await this.request('POST', `/management/v1/users/${encodeURIComponent(userId)}/idps/_search`, {});
    const data = (res as { result?: Array<Record<string, unknown>> }).result ?? [];
    return data.map((r) => {
      const link: { idpId: string; externalUserId: string; displayName?: string } = {
        idpId: String(r.idpId ?? ''),
        externalUserId: String(r.providedUserId ?? ''),
      };
      if (r.providedUserName) link.displayName = String(r.providedUserName);
      return link;
    });
  }

  /**
   * Resolve the central-IDP sub for a right-hand user. Falls back to
   * the right-hand sub when no federated IDP link is present (dev-login
   * or a locally-created user). Throws when the lookup fails: Zitadel
   * keeps a user's first grant, so a role on the wrong ID would stay.
   */
  async resolveCentralSub(rightHandUserId: string): Promise<string> {
    let links: Awaited<ReturnType<typeof this.getUserIdpLinks>>;
    try {
      links = await this.getUserIdpLinks(rightHandUserId);
    } catch (err) {
      // Callers log this, so leave out the user's ID and Zitadel's answer.
      const status = / -> (\d+):/.exec((err as Error).message)?.[1];
      throw new Error(`Couldn't look up the user's linked login (${status ? `HTTP ${status}` : 'no answer'})`);
    }
    return links[0]?.externalUserId || rightHandUserId;
  }

  /**
   * Ensure a project role exists. Returns true if created, false if it
   * already existed. Zitadel's add-role endpoint 409s on duplicate —
   * we catch and treat as success.
   */
  async ensureProjectRole(projectId: string, roleKey: string, displayName: string): Promise<boolean> {
    try {
      await this.request('POST', `/management/v1/projects/${encodeURIComponent(projectId)}/roles`, {
        roleKey,
        displayName,
      });
      return true;
    } catch (err) {
      if (alreadyExists(err)) return false;
      throw err;
    }
  }

  /**
   * Grant a user a project-role. Returns true if the role was added, false
   * if the user already had it. Note: Zitadel's grants API takes an array of role keys.
   */
  async grantUserProjectRole(userId: string, projectId: string, roleKey: string): Promise<boolean> {
    try {
      await this.request('POST', `/management/v1/users/${encodeURIComponent(userId)}/grants`, {
        projectId,
        roleKeys: [roleKey],
      });
      return true;
    } catch (err) {
      if (!alreadyExists(err)) throw err;
    }
    // Zitadel keeps one grant per user and project. If the user already has
    // one here, for another role, the new role has to be added to it.
    // Otherwise the user signs in without a tenant role.
    const found = (await this.request('POST', '/management/v1/users/grants/_search', {
      queries: [{ userIdQuery: { userId } }, { projectIdQuery: { projectId } }],
    })) as { result?: Array<{ id: string; projectId?: string; roleKeys?: string[] }> } | null;
    const grant = found?.result?.find((g) => g.projectId === projectId);
    if (!grant) throw new Error(`Zitadel admin: the user has a grant on project ${projectId}, but it could not be found`);
    const roleKeys = grant.roleKeys ?? [];
    if (roleKeys.includes(roleKey)) return false;
    await this.request(
      'PUT',
      `/management/v1/users/${encodeURIComponent(userId)}/grants/${encodeURIComponent(grant.id)}`,
      { roleKeys: [...roleKeys, roleKey] },
    );
    return true;
  }


  /**
   * High-level convenience: ensure the user has `tenant:<centralSub>`
   * on the RI's project. Creates the role if missing; grants it to the
   * user. Returns true when either step actually created something
   * (caller may want to trigger a token refresh to pick up new claims).
   */
  async ensureTenantRole(
    rightHandUserId: string,
    projectId: string,
  ): Promise<{ centralSub: string; roleKey: string; createdRole: boolean; grantedRole: boolean }> {
    const centralSub = await this.resolveCentralSub(rightHandUserId);
    const roleKey = ZitadelAdminClient.tenantRoleKey(centralSub);
    const createdRole = await this.ensureProjectRole(projectId, roleKey, `Tenant for ${centralSub}`);
    const grantedRole = await this.grantUserProjectRole(rightHandUserId, projectId, roleKey);
    return { centralSub, roleKey, createdRole, grantedRole };
  }

  private async request(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<unknown> {
    const url = `${this.baseUrl.replace(/\/$/, '')}${path}`;
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${this.pat}`,
        'Content-Type': 'application/json',
      },
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await fetch(url, init);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Zitadel admin ${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
    }
    if (res.status === 204) return null;
    return res.json();
  }
}

/** True only for Zitadel's "already exists" answer (HTTP 409), not for any error that mentions 409. */
function alreadyExists(err: unknown): boolean {
  const message = (err as Error).message;
  return / -> 409: /.test(message) || /already exists/i.test(message);
}
