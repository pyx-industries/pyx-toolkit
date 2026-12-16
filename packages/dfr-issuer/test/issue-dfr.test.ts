import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildMockRi } from '@pyx-industries/ri-mock';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, UserDid, IssuedDfr, UserProfile } from '@prisma/client';
import { createRiClient } from '@pyx-industries/ri-client';
import {
  issueDfr,
  FacilityNameRequiredError,
  CredentialNameRequiredError,
} from '../src/issue-dfr.js';
import type { DfrInput } from '../src/build-dfr-payload.js';

/** Postgres keeps JSON with its keys in another order, so saved JSON comes back like that here too. */
const asStored = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value), (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
  );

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
        credentialId: null,
        ...args.data,
        libraryRecord: asStored(args.data.libraryRecord),
      } as IssuedDfr;
      issuedDfrs.push(row);
      return row;
    },
    update: async (args: { where: { id: string }; data: Partial<IssuedDfr> }) =>
      Object.assign(issuedDfrs.find((r) => r.id === args.where.id)!, args.data),
    delete: async (args: { where: { id: string } }) =>
      issuedDfrs.splice(issuedDfrs.findIndex((r) => r.id === args.where.id), 1)[0],
    findMany: async (args?: { where: { userDidId: string } }) =>
      issuedDfrs.filter((r) => !args || (r.userDidId === args.where.userDidId && !r.credentialId && r.signedId)),
  };
  return { userDid, issuedDfr } as unknown as PrismaClient;
}

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'cu-alice',
    username: 'alice',
    displayName: 'Alice',
    ...overrides,
  } as UserProfile;
}

const APP_URL = 'http://localhost:3000';

function minimalInput(overrides: Partial<DfrInput> = {}): DfrInput {
  return {
    internalName: 'My internal ref',
    credentialName: 'Sunny Acres DFR',
    facility: {
      id: 'https://community.pyx.io/facilities/f-001',
      name: 'Sunny Acres Farm',
      description: 'Organic market garden',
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
    ...overrides,
  };
}

describe('issueDfr', () => {
  let mock: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    mock = buildMockRi();
    baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
  });

  afterEach(async () => {
    await mock.close();
  });

  it('end-to-end: mints DID, issues, fetches library record, persists', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

    const result = await issueDfr({
      prisma,
      riClient,
      user,
      appPublicUrl: APP_URL,
      config: { didHost: 'community.pyx.io', aliasSlugPrefix: null },
      input: minimalInput(),
    });

    // Row persisted with denormalised fields.
    expect(result.issuedDfr.facilityName).toBe('Sunny Acres Farm');
    expect(result.issuedDfr.facilityDesc).toBe('Organic market garden');
    expect(result.issuedDfr.credentialName).toBe('Sunny Acres DFR');
    expect(result.issuedDfr.credentialId).toBe(result.credentialId);

    // RI issuance response produced an id, library record carries verification.
    expect(typeof result.credentialId).toBe('string');
    expect(result.credentialId.length).toBeGreaterThan(0);
    expect(result.libraryRecord.verification.state).toBe('complete');
    expect(result.libraryRecord.verification.summary).toBe('verified');
    expect(result.libraryRecord.verification.checks.proof).toBe('pass');

    // Payload is UNTP-0.7.0-shaped.
    expect((result.payload as { type?: string[] }).type).toEqual([
      'DigitalFacilityRecord',
      'VerifiableCredential',
    ]);
    const payloadIssuer = (result.payload as { issuer?: { id?: string } }).issuer;
    expect(payloadIssuer?.id).toBe('did:web:community.pyx.io:users:alice');
  });

  it('trims the facility name and internal/credential names', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });
    const result = await issueDfr({
      prisma,
      riClient,
      user,
      appPublicUrl: APP_URL,
      config: { didHost: 'community.pyx.io', aliasSlugPrefix: null },
      input: minimalInput({
        internalName: '  My ref  ',
        credentialName: '  Trimmed  ',
        facility: {
          ...minimalInput().facility,
          name: '  Trimmed Name  ',
        },
      }),
    });
    expect(result.issuedDfr.facilityName).toBe('Trimmed Name');
    expect(result.issuedDfr.credentialName).toBe('Trimmed');
    expect(result.issuedDfr.internalName).toBe('My ref');
  });

  it('refuses empty facility name', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });
    await expect(
      issueDfr({
        prisma,
        riClient,
        user,
        appPublicUrl: APP_URL,
      config: { didHost: 'community.pyx.io', aliasSlugPrefix: null },
        input: minimalInput({ facility: { ...minimalInput().facility, name: '   ' } }),
      }),
    ).rejects.toBeInstanceOf(FacilityNameRequiredError);
  });

  it('refuses empty credential name', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });
    await expect(
      issueDfr({
        prisma,
        riClient,
        user,
        appPublicUrl: APP_URL,
      config: { didHost: 'community.pyx.io', aliasSlugPrefix: null },
        input: minimalInput({ credentialName: '   ' }),
      }),
    ).rejects.toBeInstanceOf(CredentialNameRequiredError);
  });

  it('reuses the existing community DID on second issuance', async () => {
    const prisma = makePrismaStub();
    const user = makeUser();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

    const a = await issueDfr({
      prisma,
      riClient,
      user,
      appPublicUrl: APP_URL,
      config: { didHost: 'community.pyx.io', aliasSlugPrefix: null },
      input: minimalInput({ credentialName: 'Facility A' }),
    });
    const b = await issueDfr({
      prisma,
      riClient,
      user,
      appPublicUrl: APP_URL,
      config: { didHost: 'community.pyx.io', aliasSlugPrefix: null },
      input: minimalInput({ credentialName: 'Facility B' }),
    });

    expect(a.issuedDfr.userDidId).toBe(b.issuedDfr.userDidId);
    const dids = await riClient.listDids();
    expect(dids).toHaveLength(1);
  });

  describe('when something fails after signing', () => {
    const issue = (prisma: PrismaClient, input = minimalInput(), more: { retryKey?: string } = {}) => {
      const user = makeUser();
      return issueDfr({
        prisma,
        riClient: createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } }),
        user,
        appPublicUrl: APP_URL,
        config: { didHost: 'example.com', aliasSlugPrefix: null },
        input,
        ...more,
      });
    };
    const signed = () => [...mock.store.credentials.keys()];

    it('trying again finishes that credential instead of signing another', async () => {
      const prisma = makePrismaStub();
      let recovered = false;
      for (const write of ['create', 'update'] as const) {
        const real = prisma.issuedDfr[write] as (args: never) => unknown;
        prisma.issuedDfr[write] = (async (args: never) => {
          // The database goes away once the credential is signed.
          if (signed().length === 1 && !recovered) throw new Error('database is down');
          return real(args);
        }) as never;
      }
      await expect(issue(prisma)).rejects.toThrow('database is down');
      expect(signed()).toHaveLength(1);

      recovered = true;
      const { issuedDfr, payload, libraryRecord } = await issue(prisma);
      expect(signed()).toEqual([issuedDfr.credentialId]);
      expect(libraryRecord.id).toBe(issuedDfr.credentialId);
      expect(payload).toEqual(mock.store.credentials.get(issuedDfr.credentialId!)!.credentialPayload);
      expect(await prisma.issuedDfr.findMany()).toEqual([issuedDfr]);
    });

    it('also when the facility gets a new ID each time, given the same retry key', async () => {
      const prisma = makePrismaStub();
      vi.spyOn(prisma.issuedDfr, 'update').mockRejectedValueOnce(new Error('database is down'));
      const attempt = (id: string) =>
        issue(prisma, minimalInput({ facility: { ...minimalInput().facility, id } }), { retryKey: 'form-1' });
      await expect(attempt('https://example.com/facilities/1')).rejects.toThrow('database is down');
      await attempt('https://example.com/facilities/2');
      expect(signed()).toHaveLength(1);
    });

    it('signs nothing when it could not be written down first', async () => {
      const prisma = makePrismaStub();
      vi.spyOn(prisma.issuedDfr, 'create').mockRejectedValueOnce(new Error('database is down'));
      await expect(issue(prisma)).rejects.toThrow('database is down');
      expect(signed()).toHaveLength(0);
    });

    it('leaves nothing behind when the RI turns the credential down', async () => {
      const prisma = makePrismaStub();
      const { issuedDfr } = await issue(prisma);
      mock.store.dids.clear(); // it answers 400 for a DID it doesn't know
      await expect(issue(prisma)).rejects.toThrow('HTTP 400');
      expect(await prisma.issuedDfr.findMany()).toEqual([issuedDfr]);
    });

    it('a different credential, or the same one again after it worked, is a new one', async () => {
      const prisma = makePrismaStub();
      vi.spyOn(prisma.issuedDfr, 'update').mockRejectedValueOnce(new Error('database is down'));
      await expect(issue(prisma)).rejects.toThrow('database is down');
      await issue(prisma, minimalInput({ credentialName: 'Another one' }));
      expect(signed()).toHaveLength(2);
      await issue(prisma); // finishes the first
      expect(signed()).toHaveLength(2);
      await issue(prisma);
      expect(signed()).toHaveLength(3);
    });
  });
});
