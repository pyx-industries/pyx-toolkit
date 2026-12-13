import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildMockRi } from '@pyx-industries/ri-mock';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, UserDid, UserProfile } from '@prisma/client';
import { importJWK, jwtVerify } from 'jose';
import { createRiClient } from '@pyx-industries/ri-client';
import {
  aliasFor,
  buildDidDocument,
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
    findFirst: async (args: { where: { userId: string; kind: string; isActive: boolean } }) => {
      return rows.find(
        (r) => r.userId === args.where.userId && r.kind === args.where.kind && r.isActive === args.where.isActive,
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
    expect(row.publicKeyJwk).toBeTruthy();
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

  it('aliasFor produces <didHost>:users:<slug>', () => {
    expect(aliasFor(TEST_CONFIG, 'alice')).toBe('community.pyx.io:users:alice');
  });
});

describe('buildDidDocument', () => {
  it('builds a resolvable did:web document from a community row', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const mock = buildMockRi();
    const url = await mock.listen({ port: 0, host: '127.0.0.1' });
    const riClient = createRiClient({ baseUrl: url, auth: { mode: 'header', tenantId: user.id } });
    try {
      const row = await ensureCommunityDid({ prisma, riClient, user, config: TEST_CONFIG });
      const doc = buildDidDocument(row);
      expect(doc).not.toBeNull();
      expect(doc?.id).toBe(row.did);
      expect(doc?.verificationMethod[0]?.controller).toBe(row.did);
      expect(doc?.verificationMethod[0]?.publicKeyJwk.kty).toBe('OKP');

      // The published key verifies a JWS the RI signs under this DID
      // (F-05f: fetch the library record → storage artifact → JWS).
      const dids = await riClient.listDids();
      const riDid = dids[0]!;
      const issuance = await riClient.issueCredential({
        credentialPayload: { type: ['VerifiableCredential'], credentialSubject: { ok: true } },
      });
      const library = await riClient.getLibraryRecord(issuance.credentialId);
      const artifactRes = await fetch(library.storageUri!);
      const artifact = (await artifactRes.json()) as { id: string };
      const jws = artifact.id.replace(/^data:application\/vc\+jwt,/, '');
      const key = await importJWK(riDid.publicKeyJwk!, 'EdDSA');
      const verified = await jwtVerify(jws, key, { issuer: row.did });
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
