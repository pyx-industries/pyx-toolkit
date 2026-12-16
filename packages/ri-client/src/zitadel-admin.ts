/**
 * Zitadel Admin API client — used by ta-dash to provision per-user
 * tenant roles on the RI's project (R3).
 *
 * When a new community user SSOs for the first time, ta-dash:
 *   1. Keeps the `tenant:` role they already have on the RI's project,
 *      if any. Their DID and keys belong to that tenant.
 *   2. Otherwise ensures a project role `tenant:<their own sub>` exists
 *      (creates idempotently) and grants it to them.
 *
 * The role is never based on a linked login (Google, GitHub): members can
 * add and remove those, and their tenant has to stay the same.
 *
 * On the user's next access-token mint (or an immediate refresh in-
 * callback), the `groups` claim will contain `["tenant:<sub>"]`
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

  /** The tenant role key for a user's own sub on the login server. */
  static tenantRoleKey(sub: string): string {
    return `${TENANT_ROLE_PREFIX}${sub}`;
  }

  /** The user's grant on a project. Zitadel keeps one per user and project. */
  private async findGrant(userId: string, projectId: string): Promise<{ id: string; roleKeys: string[] } | undefined> {
    const found = (await this.request('POST', '/management/v1/users/grants/_search', {
      queries: [{ userIdQuery: { userId } }, { projectIdQuery: { projectId } }],
    })) as { result?: Array<{ id: string; projectId?: string; roleKeys?: string[] }> } | null;
    const grant = found?.result?.find((g) => g.projectId === projectId);
    return grant && { id: grant.id, roleKeys: grant.roleKeys ?? [] };
  }

  /**
   * The tenant role the user has on a project. If there are several it's the
   * first, because that's the one the RI uses. Throws when the lookup fails:
   * a second role could cut them off from their DID.
   */
  private async currentTenantRole(userId: string, projectId: string): Promise<string | undefined> {
    try {
      return (await this.findGrant(userId, projectId))?.roleKeys.find((r) => r.startsWith(TENANT_ROLE_PREFIX));
    } catch (err) {
      // Callers log this, so leave out the user's ID and Zitadel's answer.
      const status = / -> (\d+):/.exec((err as Error).message)?.[1];
      throw new Error(`Couldn't look up the member's roles (${status ? `HTTP ${status}` : 'no answer'})`);
    }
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
    const grant = await this.findGrant(userId, projectId);
    if (!grant) throw new Error(`Zitadel admin: the user has a grant on project ${projectId}, but it could not be found`);
    const { roleKeys } = grant;
    if (roleKeys.includes(roleKey)) return false;
    await this.request(
      'PUT',
      `/management/v1/users/${encodeURIComponent(userId)}/grants/${encodeURIComponent(grant.id)}`,
      { roleKeys: [...roleKeys, roleKey] },
    );
    return true;
  }

  /**
   * High-level convenience: ensure the user has one tenant role on the RI's
   * project. They keep the one they have. Without one they get
   * `tenant:<their own sub>`. `centralSub` is the ID in that role.
   */
  async ensureTenantRole(
    userId: string,
    projectId: string,
  ): Promise<{ centralSub: string; roleKey: string; createdRole: boolean; grantedRole: boolean }> {
    const current = await this.currentTenantRole(userId, projectId);
    if (current) {
      return { centralSub: current.slice(TENANT_ROLE_PREFIX.length), roleKey: current, createdRole: false, grantedRole: false };
    }
    const roleKey = ZitadelAdminClient.tenantRoleKey(userId);
    const createdRole = await this.ensureProjectRole(projectId, roleKey, `Tenant for ${userId}`);
    const grantedRole = await this.grantUserProjectRole(userId, projectId, roleKey);
    return { centralSub: userId, roleKey, createdRole, grantedRole };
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
  return / -> 409: /.test((err as Error).message);
}
