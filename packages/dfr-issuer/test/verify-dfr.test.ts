import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildMockRi } from '@pyx-industries/ri-mock';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, UserDid, IssuedDfr, UserProfile } from '@prisma/client';
import { createRiClient } from '@pyx-industries/ri-client';
import { issueDfr } from '../src/issue-dfr.js';
import { loadAndVerifyDfr } from '../src/verify-dfr.js';

/**
 * End-to-end smoke test for the whole DFR flow:
 *   mint DID → issue DFR → verify the stored credential.
 * Exercises everything the Day-5 public credential view does server-side.
 */

function makePrismaStub(): PrismaClient {
  const userDids: UserDid[] = [];
  const issuedDfrs: IssuedDfr[] = [];
  const userDid = {
    findFirst: async (args: { where: { userId: string; kind: string; isActive: boolean } }) => {
      return (
        userDids.find(
          (r) =>
            r.userId === args.where.userId &&
            r.kind === args.where.kind &&
            r.isActive === args.where.isActive,
        ) ?? null
      );
    },
    create: async (args: { data: Omit<UserDid, 'id' | 'createdAt' | 'rotatedAt'> }) => {
      const row: UserDid = {
        id: `userdid-${userDids.length + 1}`,
        createdAt: new Date(),
        rotatedAt: null,
        ...args.data,
      } as UserDid;
      userDids.push(row);
      return row;
    },
  };
  const issuedDfr = {
    create: async (args: { data: Omit<IssuedDfr, 'id' | 'createdAt' | 'revokedAt'> }) => {
      const row: IssuedDfr = {
        id: `dfr-${issuedDfrs.length + 1}`,
        createdAt: new Date(),
        revokedAt: null,
        ...args.data,
      } as IssuedDfr;
      issuedDfrs.push(row);
      return row;
    },
    findUnique: async (args: { where: { id: string }; include?: { userDid?: boolean } }) => {
      const row = issuedDfrs.find((r) => r.id === args.where.id);
      if (!row) return null;
      if (args.include?.userDid) {
        const did = userDids.find((d) => d.id === row.userDidId);
        return { ...row, userDid: did } as IssuedDfr & { userDid: UserDid };
      }
      return row;
    },
  };
  return { userDid, issuedDfr } as unknown as PrismaClient;
}

function makeUser(): UserProfile {
  return { id: 'cu-alice', username: 'alice', displayName: 'Alice' } as UserProfile;
}

describe('loadAndVerifyDfr — end-to-end smoke', () => {
  let mock: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    mock = buildMockRi();
    baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
  });

  afterEach(async () => {
    await mock.close();
  });

  it('issue → verify returns status=verified reading from the library record', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

    const { issuedDfr } = await issueDfr({
      prisma,
      riClient,
      user,
      appPublicUrl: 'http://localhost:3000',
      config: { didHost: 'community.pyx.io', aliasSlugPrefix: null },
      input: {
        internalName: 'Internal reference',
        credentialName: 'Sunny Acres DFR',
        facility: {
          id: 'https://community.pyx.io/facilities/f-001',
          name: 'Sunny Acres Farm',
          description: 'Market garden',
          countryOfOperationCode: 'AU',
          functions: [
            {
              code: '01190',
              name: 'Other crops',
              schemeId: 'https://unstats.un.org/unsd/classifications/Econ/cpc/',
              schemeName: 'UN Central Product Classification (CPC)',
            },
          ],
          address: {
            streetAddress: '123 Rural Rd',
            postalCode: '2900',
            addressLocality: 'Byron Bay',
            addressRegion: 'NSW',
            addressCountryCode: 'AU',
          },
        },
        materials: [],
        externalCredentials: [],
      },
    });

    const verified = await loadAndVerifyDfr(prisma, issuedDfr.id, 'http://localhost:3000');
    expect(verified).not.toBeNull();
    expect(verified!.facilityName).toBe('Sunny Acres Farm');
    expect(verified!.facilityDescription).toBe('Market garden');
    expect(verified!.issuerDid).toBe('did:web:community.pyx.io:users:alice');
    expect(verified!.trust.status).toBe('verified');
    expect(verified!.trust.label).toBe('Signature verified');
    expect(verified!.renderMethod.url).toBe(
      'http://localhost:3000/.well-known/render-templates/dfr-v1.html',
    );
    expect(verified!.renderMethod.digestMultibase).toMatch(/^u/);
    expect(verified!.renderMethod.mediaType).toBe('text/html');
    // F-05h: verify-dfr fetches the storage artifact + decodes the JWS so
    // the full facility fields are available for the render template.
    expect(verified!.renderFields.facilityName).toBe('Sunny Acres Farm');
    expect(verified!.renderFields.addressHtml).toContain('123 Rural Rd');
    expect(verified!.renderFields.addressHtml).toContain('Byron Bay');
    expect(verified!.renderFields.functionsHtml).toContain('Other crops');
  });

  it('returns null when the credential id does not exist', async () => {
    const prisma = makePrismaStub();
    const result = await loadAndVerifyDfr(prisma, 'missing-id', 'http://localhost:3000');
    expect(result).toBeNull();
  });

  it('legacy row (null credentialId) reports as unverified with a legacy label', async () => {
    const prisma = makePrismaStub();
    // Seed a raw legacy row directly in the stub.
    const did: UserDid = {
      id: 'userdid-legacy',
      createdAt: new Date(),
      rotatedAt: null,
      userId: 'cu-alice',
      kind: 'community',
      did: 'did:web:community.pyx.io:users:legacy',
      slug: 'legacy',
      riTenantId: 'cu-alice',
      publicKeyJwk: null,
      isActive: true,
    } as unknown as UserDid;
    await (prisma.userDid as unknown as {
      create: (a: { data: UserDid }) => Promise<UserDid>;
    }).create({ data: did });
    const legacy = await (prisma.issuedDfr as unknown as {
      create: (a: {
        data: Omit<IssuedDfr, 'id' | 'createdAt' | 'revokedAt'>;
      }) => Promise<IssuedDfr>;
    }).create({
      data: {
        userDidId: 'userdid-legacy',
        credentialId: null,
        libraryRecord: { jws: 'pre-f05f', credentialPayload: {} },
        internalName: null,
        credentialName: null,
        facilityName: 'Legacy Farm',
        facilityDesc: null,
      } as Omit<IssuedDfr, 'id' | 'createdAt' | 'revokedAt'>,
    });

    const result = await loadAndVerifyDfr(prisma, legacy.id, 'http://localhost:3000');
    expect(result).not.toBeNull();
    expect(result!.trust.status).toBe('unverified');
    expect(result!.trust.label).toBe('Legacy credential');
  });
});
