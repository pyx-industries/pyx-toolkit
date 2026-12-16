/**
 * User-DID lifecycle (ADR-001 D1, D2, D3).
 *
 * Lazy-mints a community DID for a signed-in user: provisions a tenant on
 * the RI (one tenant per user, keyed by the user's internal id), creates a
 * MANAGED did:web under that tenant with alias `<didHost>:users:<slug>`,
 * and persists the resulting `user_did` row. The slug is a snapshot of the
 * user's username at mint time — rename-stable (ADR-001 D1).
 *
 * Also builds the did:web document from a persisted row.
 */

import type { PrismaClient, UserDid, UserProfile, Prisma } from '@prisma/client';
import type { RiClient } from '@pyx-industries/ri-client';
import type { Ed25519PublicJwk } from '@pyx-industries/ri-client';

/**
 * Config shape the DFR issuer package needs. Consumer applications (ta-dash,
 * example-issuer, customer CAPs) provide this from their own validated env
 * config — @pyx-industries/dfr-issuer does not read env vars itself (E-5 dependency
 * contract per ARC-001-EJM-v1.0).
 */
export interface DfrIssuerConfig {
  /**
   * did:web host — `did:web:<didHost>:users:<slug>`. Default in Pyx's own
   * deployment, e.g. `example.com`; set to your own domain when ejecting.
   */
  didHost: string;
  /**
   * Optional slug prefix for non-prod environments. Unset in prod. Only
   * affects NEWLY minted DIDs; existing user_did rows keep their original
   * slug.
   */
  aliasSlugPrefix: string | null;
  /**
   * Let several members use the same DID. Only for development, where they
   * can share one RI tenant. Off by default: a member who is offered someone
   * else's DID gets a `DidOfAnotherMemberError`.
   */
  allowSharedDid?: boolean;
}

export class UsernameRequiredError extends Error {
  constructor(public readonly userId: string) {
    super(`user ${userId} has no username — set one before minting a DID`);
  }
}

/** The RI offers a DID that's already saved for another member. Their tenant role needs checking. */
export class DidOfAnotherMemberError extends Error {
  constructor(userId: string, ownerId: string) {
    super(`the RI offers user ${userId} a DID that is already saved for user ${ownerId}: check the user's tenant role`);
  }
}

export class RiUnavailableError extends Error {
  constructor() {
    super('RI client not configured — set RI_BASE_URL and (for bearer mode) RI_OIDC_*');
  }
}

/**
 * Build the did:web alias passed to the RI at mint. Honors
 * `config.aliasSlugPrefix` so non-prod envs (dev/staging) mint visibly
 * distinct DIDs on a shared RI. Prod leaves the prefix unset → bare slug.
 * The DID host comes from `config.didHost` per ARC-001-EJM-v1.0 E-2/E-4
 * so the feature is ejectable without a code edit — see EJECT.md.
 */
export function aliasFor(config: DfrIssuerConfig, slug: string): string {
  const prefix = config.aliasSlugPrefix;
  const slugWithPrefix = prefix ? `${prefix}-${slug}` : slug;
  return `${config.didHost}:users:${slugWithPrefix}`;
}

/**
 * Returns the user's community DID row, resolving it against the RI if
 * missing. Idempotent: concurrent callers either both find the existing
 * row or one wins on the unique(did) / unique(ri_tenant_id) constraint;
 * the loser falls through to the existing-row branch on retry.
 *
 * Resolution order on a cache miss (R4):
 *   1. Ask the RI `listDids()` what the tenant already has. Prod tenants
 *      are provisioned out-of-band (central IDP lifecycle hook creates
 *      the tenant + a default DID); ta-dash adopts whatever comes back.
 *      Priority: `isDefault: true` → `type: 'DEFAULT'` → first result.
 *   2. Nothing on the tenant → mint a MANAGED DID with the user's
 *      username-slug (mock-dev path).
 *
 * `prisma` and `riClient` are injected so this module stays unit-testable
 * without a running Postgres or RI.
 */
export async function ensureCommunityDid(deps: {
  prisma: PrismaClient;
  riClient: RiClient;
  user: Pick<UserProfile, 'id' | 'username' | 'displayName'>;
  config: DfrIssuerConfig;
}): Promise<UserDid> {
  const { prisma, riClient, user, config } = deps;

  const existing = await prisma.userDid.findFirst({
    where: { userId: user.id, kind: 'community', isActive: true },
  });
  if (existing) return existing;

  const refuseSomeoneElses = async (did: string) => {
    if (config.allowSharedDid) return;
    const other = await prisma.userDid.findFirst({ where: { did, userId: { not: user.id } } });
    if (other) throw new DidOfAnotherMemberError(user.id, other.userId);
  };

  // Tenant id = the user's internal id (cuid). Stable, unguessable,
  // isolates every user's credentials library in the RI.
  const tenantId = user.id;

  // R4: adopt an existing TENANT-OWNED DID if the RI already has one.
  // Priority:
  //   1. MANAGED with isDefault:true — tenant-owned, explicitly default.
  //   2. Any MANAGED — tenant-owned but not flagged default.
  // DEFAULT-type DIDs are the RI's system fallback (visible to every
  // tenant) — adopting one would mean all users share it, defeating
  // per-user tenancy. Skip DEFAULT and fall through to the mint path
  // below when the tenant has no MANAGED DID of its own.
  const existingOnRi = await riClient.listDids();
  const adopt =
    existingOnRi.find((d) => d.isDefault && d.type === 'MANAGED') ??
    existingOnRi.find((d) => d.type === 'MANAGED');

  if (adopt) {
    await refuseSomeoneElses(adopt.did);
    const data: Prisma.UserDidUncheckedCreateInput = {
      userId: user.id,
      kind: 'community',
      did: adopt.did,
      // Adopted DIDs are hosted by the RI, not ta-dash. Null slug avoids
      // advertising a `GET /users/:slug/did.json` path we can't serve.
      slug: null,
      riTenantId: tenantId,
      isActive: true,
    };
    if (adopt.publicKeyJwk) {
      data.publicKeyJwk = adopt.publicKeyJwk as unknown as Prisma.InputJsonValue;
    }
    return prisma.userDid.create({ data });
  }

  // No pre-existing DID on this tenant — mint a MANAGED one. The alias
  // optionally carries a `DFR_ALIAS_SLUG_PREFIX` (dev/staging) so dev-
  // minted DIDs are visibly distinct from prod DIDs on the shared RI.
  if (!user.username) throw new UsernameRequiredError(user.id);
  const prefix = config.aliasSlugPrefix;
  const slug = prefix ? `${prefix}-${user.username}` : user.username;
  const alias = aliasFor(config, user.username);

  const riRecord = await riClient.createManagedDid({
    alias,
    name: user.displayName ?? user.username,
    description: `Community DID for ${user.username}`,
  });

  await refuseSomeoneElses(riRecord.did);

  const publicKeyJwk = riRecord.publicKeyJwk ?? null;
  const data: Prisma.UserDidUncheckedCreateInput = {
    userId: user.id,
    kind: 'community',
    did: riRecord.did,
    slug,
    riTenantId: tenantId,
    isActive: true,
  };
  if (publicKeyJwk) {
    data.publicKeyJwk = publicKeyJwk as unknown as Prisma.InputJsonValue;
  }

  return prisma.userDid.create({ data });
}

/** Shape of the did:web document ta-dash serves at /users/:slug/did.json. */
export interface DidDocument {
  '@context': string[];
  id: string;
  verificationMethod: Array<{
    id: string;
    type: 'JsonWebKey2020';
    controller: string;
    publicKeyJwk: Ed25519PublicJwk;
  }>;
  authentication: string[];
  assertionMethod: string[];
}

/**
 * Build the did:web document for a community-kind UserDid. Returns null
 * when the row has no stored public key — treat as 404 at the HTTP edge.
 */
export function buildDidDocument(row: UserDid): DidDocument | null {
  if (row.kind !== 'community') return null;
  if (!row.publicKeyJwk) return null;
  const jwk = row.publicKeyJwk as unknown as Ed25519PublicJwk;
  const keyId = `${row.did}#key-1`;
  return {
    '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/suites/jws-2020/v1'],
    id: row.did,
    verificationMethod: [
      {
        id: keyId,
        type: 'JsonWebKey2020',
        controller: row.did,
        publicKeyJwk: jwk,
      },
    ],
    authentication: [keyId],
    assertionMethod: [keyId],
  };
}
