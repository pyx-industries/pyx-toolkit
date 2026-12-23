import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildMockRi, createStore } from '@pyx-industries/ri-mock';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, UserDid, UserProfile } from '@prisma/client';
import { importJWK, jwtVerify } from 'jose';
import { createRiClient } from '@pyx-industries/ri-client';
import {
  aliasFor,
  buildDidDocument,
  DidOfAnotherMemberError,
  ensureCommunityDid,
  UsernameRequiredError,
} from '../src/user-did.js';

/**
 * Minimal in-memory stand-in for prisma.userDid — just the two methods
 * ensureCommunityDid calls (findFirst, create). Not a full Prisma mock;
 * route-level tests against a real DB come later (Day 5 smoke test).
 */
function makePrismaStub(): PrismaClient {
  const rows: UserDid[] = [];
  const userDid = {
    findFirst: async ({ where }: { where: { userId: string | { not: string }; did?: string; kind?: string; isActive?: boolean } }) => {
      return rows.find(
        (r) =>
          (typeof where.userId === 'string' ? r.userId === where.userId : r.userId !== where.userId.not) &&
          (['did', 'kind', 'isActive'] as const).every((key) => where[key] === undefined || r[key] === where[key]),
      ) ?? null;
    },
    create: async (args: { data: Omit<UserDid, 'id' | 'createdAt' | 'rotatedAt'> }) => {
      const row: UserDid = {
        id: `userdid-${rows.length + 1}`,
        createdAt: new Date(),
        rotatedAt: null,
        ...args.data,
      } as UserDid;
      rows.push(row);
      return row;
    },
  };
  // Cast — this stub only implements what ensureCommunityDid touches.
  return { userDid } as unknown as PrismaClient;
}

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'cu-alice',
    username: 'alice',
    displayName: 'Alice',
    // UserProfile has many more fields; we never read them here.
    ...overrides,
  } as UserProfile;
}

const TEST_CONFIG = { didHost: 'community.pyx.io', aliasSlugPrefix: null };

describe('ensureCommunityDid', () => {
  let mock: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    mock = buildMockRi();
    baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
  });

  afterEach(async () => {
    await mock.close();
  });

  it('mints a DID when none exists, persists it with the right shape', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

    const row = await ensureCommunityDid({ prisma, riClient, user, config: TEST_CONFIG });

    expect(row.did).toBe('did:web:community.pyx.io:users:alice');
    expect(row.slug).toBe('alice');
    expect(row.kind).toBe('community');
    expect(row.riTenantId).toBe(user.id);
    expect(row.isActive).toBe(true);
    // Like the real RI, the mock doesn't hand out the key: it's in the DID's own document.
    expect(row.publicKeyJwk ?? null).toBeNull();
  });

  it('returns the existing row on second call (idempotent)', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

    const first = await ensureCommunityDid({ prisma, riClient, user, config: TEST_CONFIG });
    const second = await ensureCommunityDid({ prisma, riClient, user, config: TEST_CONFIG });

    expect(second.id).toBe(first.id);
  });

  it('throws UsernameRequiredError when the user has no username yet', async () => {
    const prisma = makePrismaStub();
    const user = makeUser({ username: null });
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

    await expect(ensureCommunityDid({ prisma, riClient, user, config: TEST_CONFIG })).rejects.toBeInstanceOf(UsernameRequiredError);
  });

  describe("when a wrong tenant role puts a member in another member's tenant", () => {
    const alice = makeUser();
    const bob = makeUser({ id: 'cu-bob', username: 'bob' });
    const inAlicesTenant = () => createRiClient({ baseUrl, auth: { mode: 'header', tenantId: alice.id } });

    it("doesn't give them the other member's DID, and saves nothing", async () => {
      const prisma = makePrismaStub();
      await ensureCommunityDid({ prisma, riClient: inAlicesTenant(), user: alice, config: TEST_CONFIG });

      const error = await ensureCommunityDid({ prisma, riClient: inAlicesTenant(), user: bob, config: TEST_CONFIG }).catch((err: Error) => err);

      expect(error).toBeInstanceOf(DidOfAnotherMemberError);
      // It ends up in the log, so it names our own IDs only.
      expect((error as Error).message).toBe("the RI offers user cu-bob a DID that is already saved for user cu-alice: check the user's tenant role");
      expect(await prisma.userDid.findFirst({ where: { userId: bob.id } })).toBeNull();
    });

    it('lets them share it where the app says members share one tenant', async () => {
      const prisma = makePrismaStub();
      const config = { ...TEST_CONFIG, allowSharedDid: true };
      const first = await ensureCommunityDid({ prisma, riClient: inAlicesTenant(), user: alice, config });
      const second = await ensureCommunityDid({ prisma, riClient: inAlicesTenant(), user: bob, config });
      expect(second).toMatchObject({ did: first.did, userId: bob.id });
    });
  });

  it('aliasFor produces <didHost>:users:<slug>', () => {
    expect(aliasFor(TEST_CONFIG, 'alice')).toBe('community.pyx.io:users:alice');
  });
});

describe('buildDidDocument', () => {
  it('builds a resolvable did:web document from a community row that has a key', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const store = createStore();
    const mock = buildMockRi({ store });
    const url = await mock.listen({ port: 0, host: '127.0.0.1' });
    const riClient = createRiClient({ baseUrl: url, auth: { mode: 'header', tenantId: user.id } });
    try {
      const minted = await ensureCommunityDid({ prisma, riClient, user, config: TEST_CONFIG });
      // The RI keeps the key, so a row made from it has none. Rows saved
      // before that change can still have one: take it from the mock's store.
      expect(buildDidDocument(minted)).toBeNull();
      const stored = [...store.dids.values()].find((d) => d.did === minted.did)!;
      const row = { ...minted, publicKeyJwk: stored.publicKeyJwk } as unknown as UserDid;
      const doc = buildDidDocument(row);
      expect(doc).not.toBeNull();
      expect(doc?.id).toBe(row.did);
      expect(doc?.verificationMethod[0]?.controller).toBe(row.did);
      expect(doc?.verificationMethod[0]?.publicKeyJwk.kty).toBe('OKP');

      // The published key verifies a JWS the RI signs under this DID
      // (F-05f: fetch the library record → storage artifact → JWS).
      const issuance = await riClient.issueCredential({
        credentialPayload: { type: ['VerifiableCredential'], issuer: { id: row.did }, credentialSubject: { ok: true } },
        credentialType: 'DigitalFacilityRecord',
        version: '0.7.0',
      });
      const library = await riClient.getLibraryRecord(issuance.credentialId);
      const artifactRes = await fetch(library.storageUri!);
      const artifact = (await artifactRes.json()) as { id: string };
      const jws = artifact.id.replace(/^data:application\/vc\+jwt,/, '');
      const key = await importJWK(stored.publicKeyJwk, 'EdDSA');
      const verified = await jwtVerify(jws, key);
      expect((verified.payload as { credentialSubject?: { ok?: boolean } }).credentialSubject?.ok).toBe(true);
    } finally {
      await mock.close();
    }
  });

  it('returns null for a community row with no publicKeyJwk (incomplete state)', () => {
    const row = {
      id: 'x',
      kind: 'community',
      did: 'did:web:community.pyx.io:users:alice',
      slug: 'alice',
      publicKeyJwk: null,
      userId: 'u1',
      riTenantId: 't1',
      isActive: true,
      createdAt: new Date(),
      rotatedAt: null,
    } as unknown as UserDid;
    expect(buildDidDocument(row)).toBeNull();
  });
});
