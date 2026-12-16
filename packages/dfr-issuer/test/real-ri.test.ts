/**
 * The whole way round against a real Reference Implementation: make a DID, issue a DFR, read it back, check it.
 * The mock can't tell us when the real one answers differently. Skipped unless both of these are set, and only
 * for a local test stack, because what it issues stays there:
 *
 *   RI_E2E_BASE_URL=http://localhost:3003 RI_E2E_TOKEN=<an access token> npm test -w packages/dfr-issuer
 */
import { randomUUID } from 'node:crypto';
import { decodeJwt, decodeProtectedHeader } from 'jose';
import { describe, expect, it } from 'vitest';
import type { PrismaClient, UserProfile } from '@prisma/client';
import { createRiClient } from '@pyx-industries/ri-client';
import { issueDfr } from '../src/issue-dfr.js';

const { RI_E2E_BASE_URL: baseUrl = '', RI_E2E_TOKEN: token = '' } = process.env;
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(baseUrl);

/** One table in memory, as much as issuing needs. */
function table() {
  const rows: Record<string, unknown>[] = [];
  return {
    findFirst: async () => rows[0] ?? null,
    findMany: async () => [],
    create: async ({ data }: { data: object }) => {
      const row = { id: randomUUID(), createdAt: new Date(), ...data };
      rows.push(row);
      return row;
    },
    update: async ({ data }: { data: object }) => Object.assign(rows[0]!, data),
    delete: async () => rows.pop(),
  };
}

describe.skipIf(!local || !token)('against a real Reference Implementation', () => {
  const client = createRiClient({ baseUrl, auth: { mode: 'bearer', tokenProvider: { getAccessToken: async () => token } } });

  it('makes a DID', async () => {
    const made = await client.createManagedDid({ alias: `e2e-${randomUUID()}`, name: 'Example' });
    expect(made).toMatchObject({ type: 'MANAGED', method: 'DID_WEB', status: 'ACTIVE' });
    expect(made.did).toMatch(/^did:web:/);
    expect(await client.getDid(made.id)).toMatchObject({ did: made.did });
    // It gives neither of these. The mock still gives both.
    expect(made).not.toHaveProperty('publicKeyJwk');
    expect(made).not.toHaveProperty('alias');
  });

  it('issues a DFR that says what was asked', { timeout: 60_000 }, async () => {
    const prisma = { userDid: table(), issuedDfr: table() } as unknown as PrismaClient;
    // It only signs when it can open the DID's document over https. A new DID on a local stack has no such
    // address, so this issues with the one the stack comes with.
    const ready = (await client.listDids()).find((d) => d.type === 'DEFAULT')!;
    await prisma.userDid.create({ data: { userId: 'u1', kind: 'community', did: ready.did, riTenantId: 'e2e', isActive: true } });
    const { issuedDfr, libraryRecord } = await issueDfr({
      prisma,
      riClient: client,
      user: { id: 'u1', username: 'example', displayName: 'Example' } as UserProfile,
      appPublicUrl: 'http://localhost:3000',
      config: { didHost: 'example.com', aliasSlugPrefix: 'e2e' } as never,
      input: {
        internalName: '',
        credentialName: 'Example record (test)',
        facility: {
          id: `https://example.com/facilities/${randomUUID()}`,
          name: 'Example Farm',
          description: '',
          countryOfOperationCode: 'AU',
          functions: [{ code: '011', name: 'Cereals', schemeId: 'https://unstats.un.org/unsd/classifications/Econ/cpc', schemeName: 'CPC' }],
          address: { streetAddress: '1 Example Rd', postalCode: '2481', addressLocality: 'Example', addressRegion: 'NSW', addressCountryCode: 'AU' },
        },
        materials: [],
        externalCredentials: [],
      },
    });
    expect(issuedDfr.credentialId).toBe(libraryRecord.id);
    expect(libraryRecord.credential).toMatchObject({ credentialType: 'DFR', issuerDid: ready.did, subjectName: 'Example Farm' });

    const stored = (await (await fetch(libraryRecord.storageUri!)).json()) as { type: string | string[]; id: string };
    expect([stored.type].flat()).toContain('EnvelopedVerifiableCredential');
    const jwt = stored.id.replace('data:application/vc+jwt,', '');
    expect(decodeProtectedHeader(jwt)).toMatchObject({ alg: 'EdDSA', typ: 'vc+jwt' });
    expect(decodeJwt(jwt)).toMatchObject({ issuer: { id: ready.did }, credentialSubject: { name: 'Example Farm' } });
    // The record says it's fine because it was just signed. No check has run yet, so that's not proof.
    expect(libraryRecord.verification.checks).toMatchObject({ proof: 'pass', status: 'not_run' });
  });
});
