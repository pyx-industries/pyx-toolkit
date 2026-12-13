import { describe, it, expect, beforeEach, afterEach } from 'vitest';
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
    findMany: async () => issuedDfrs,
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
});
