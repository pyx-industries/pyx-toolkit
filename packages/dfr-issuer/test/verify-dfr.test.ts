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
    findMany: async () => [],
    update: async (args: { where: { id: string }; data: Partial<IssuedDfr> }) =>
      Object.assign(issuedDfrs.find((r) => r.id === args.where.id)!, args.data),
    findUnique: async (args: { where: { id?: string; signedId?: string }; include?: { userDid?: boolean } }) => {
      const [[column, value]] = Object.entries(args.where) as [['id' | 'signedId', string]];
      const row = issuedDfrs.find((r) => r[column] === value);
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

function makeUser(name = 'alice'): UserProfile {
  return { id: `cu-${name}`, username: name, displayName: name } as UserProfile;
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

  /** Alice (or somebody else) issues a DFR. */
  async function issueOne(name = 'alice') {
    const prisma = makePrismaStub();
    const user = makeUser(name);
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
    return { prisma, issuedDfr };
  }

  /** What a visitor's page uses: not Alice, and no account of its own. */
  const visitor = () => createRiClient({ baseUrl, auth: { mode: 'header', tenantId: '' } });

  it('issue → anyone can check it', async () => {
    const { prisma, issuedDfr } = await issueOne();
    const verified = await loadAndVerifyDfr(prisma, issuedDfr.id, 'http://localhost:3000', visitor());
    expect(verified).not.toBeNull();
    expect(verified!.facilityName).toBe('Sunny Acres Farm');
    expect(verified!.facilityDescription).toBe('Market garden');
    expect(verified!.issuerDid).toBe('did:web:community.pyx.io:users:alice');
    expect(verified!.trust.status).toBe('verified');
    expect(verified!.trust.label).toBe('Signature verified');
    expect(verified!.renderMethod.url).toBe(
      'http://localhost:3000/.well-known/render-templates/dfr-v2.html',
    );
    expect(verified!.renderMethod.digestMultibase).toMatch(/^z/);
    expect(verified!.renderMethod.mediaType).toBe('text/html');
    // F-05h: verify-dfr fetches the storage artifact + decodes the JWS so
    // the full facility fields are available for the render template.
    expect(verified!.claims).toMatchObject({ credentialSubject: { name: 'Sunny Acres Farm' } });
    expect(verified!.renderFields.facilityName).toBe('Sunny Acres Farm');
    expect(verified!.renderFields.addressHtml).toContain('123 Rural Rd');
    expect(verified!.renderFields.addressHtml).toContain('Byron Bay');
    expect(verified!.renderFields.functionsHtml).toContain('Other crops');
  });

  it('opens at the address signed into the credential too, and shows the same', async () => {
    const { prisma, issuedDfr } = await issueOne();
    const { id: address } = mock.store.credentials.get(issuedDfr.credentialId!)!.credentialPayload as { id: string };
    const signedId = address.replace('http://localhost:3000/credentials/dfr/', '');
    expect(signedId).not.toBe(issuedDfr.id);
    const open = (id: string) => loadAndVerifyDfr(prisma, id, 'http://localhost:3000', visitor());
    const opened = await open(signedId);
    expect(opened).not.toBeNull();
    expect(opened).toEqual(await open(issuedDfr.id));
    // The RI's own ID for it isn't in the address, so it opens nothing.
    expect(await open(issuedDfr.credentialId!)).toBeNull();
  });

  it("doesn't open one that was never finished, at either address", async () => {
    const { prisma, issuedDfr } = await issueOne();
    issuedDfr.credentialId = null;
    for (const id of [issuedDfr.id, issuedDfr.signedId!]) {
      expect(await loadAndVerifyDfr(prisma, id, 'http://localhost:3000', visitor())).toBeNull();
    }
  });

  const trustOf = async (made: Awaited<ReturnType<typeof issueOne>>, client = visitor()) =>
    (await loadAndVerifyDfr(made.prisma, made.issuedDfr.id, 'http://localhost:3000', client))!.trust;

  it('a credential revoked after issuing stops being verified', async () => {
    const made = await issueOne();
    expect((await trustOf(made)).status).toBe('verified');
    mock.store.credentials.get(made.issuedDfr.credentialId!)!.revoked = true;
    expect(await trustOf(made)).toEqual({ status: 'unverified', label: 'Not valid', reason: 'revoked: The credential was revoked by the issuer' });
  });

  it('a credential that was changed is not verified', async () => {
    const made = await issueOne();
    const stored = mock.store.credentials.get(made.issuedDfr.credentialId!)!;
    const [header, payload, signature] = stored.jws.split('.');
    const changed = { ...JSON.parse(Buffer.from(payload!, 'base64url').toString()), name: 'Changed' };
    stored.jws = [header, Buffer.from(JSON.stringify(changed)).toString('base64url'), signature].join('.');
    expect(await trustOf(made)).toMatchObject({ status: 'unverified', label: 'Not valid' });
  });

  it('a valid credential from somebody else is not verified', async () => {
    const alice = await issueOne();
    const bob = await issueOne('bob');
    expect((await trustOf(bob)).status).toBe('verified');
    // Alice's record now points at Bob's credential, digest and all.
    const saved = alice.issuedDfr.libraryRecord as Record<string, unknown>;
    const { storageUri, digestMultibase } = bob.issuedDfr.libraryRecord as Record<string, unknown>;
    Object.assign(saved, { storageUri, digestMultibase });
    expect(await trustOf(alice)).toEqual({ status: 'unverified', label: 'Not valid', reason: 'Somebody else issued this credential.' });
  });

  it('another valid credential from the same member is not verified', async () => {
    const made = await issueOne();
    const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: 'cu-alice' } });
    const stored = mock.store.credentials.get(made.issuedDfr.credentialId!)!;
    const other = await riClient.issueCredential({
      credentialPayload: { ...stored.credentialPayload, name: 'Another one' },
      credentialType: 'DigitalFacilityRecord',
      version: '0.7.0',
    });
    stored.jws = mock.store.credentials.get(other.credentialId)!.jws; // valid, ours, but not what was issued here
    expect(await trustOf(made)).toMatchObject({ status: 'unverified', label: 'Not valid' });
  });

  it("says it wasn't checked when there's no digest to compare with", async () => {
    const made = await issueOne();
    (made.issuedDfr.libraryRecord as Record<string, unknown>).digestMultibase = null;
    expect(await trustOf(made)).toMatchObject({ status: 'unverified', label: 'Not checked' });
  });

  it("says it wasn't checked when the RI doesn't answer", async () => {
    const made = await issueOne();
    const nobody = createRiClient({ baseUrl: 'http://127.0.0.1:1', auth: { mode: 'header', tenantId: '' } });
    expect(await trustOf(made, nobody)).toMatchObject({ status: 'unverified', label: 'Not checked' });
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
