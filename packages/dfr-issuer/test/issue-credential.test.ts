import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Handlebars from 'handlebars';
import { buildMockRi, CORE_CREDENTIAL_TYPES } from '@pyx-industries/ri-mock';

/** The short type name the RI's library record shows for a full UNTP core type name; null for any other type. */
const shortTypeOf = (name: string) =>
  (Object.keys(CORE_CREDENTIAL_TYPES) as (keyof typeof CORE_CREDENTIAL_TYPES)[]).find((code) => CORE_CREDENTIAL_TYPES[code] === name) ?? null;
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, UserDid, IssuedCredential, UserProfile } from '@prisma/client';
import { createRiClient } from '@pyx-industries/ri-client';
import {
  issueCredential,
  buildCredentialPayload,
  CredentialSchemaError,
  CredentialRuleError,
  CredentialRefusedError,
  UseIssueDfrError,
} from '../src/issue-credential.js';
import { loadAndVerifyCredential } from '../src/verify-credential.js';
import {
  DFR_KIND,
  DPP_KIND,
  DPP_V1_TEMPLATE_DIGEST,
  DPP_V1_TEMPLATE_URL_PATH,
  DPP_V2_TEMPLATE_DIGEST,
  DCC_KIND,
  DCC_V1_TEMPLATE_DIGEST,
  DCC_V2_TEMPLATE_DIGEST,
  DIA_KIND,
  DIA_V1_TEMPLATE_DIGEST,
  DTE_KIND,
  DTE_V1_TEMPLATE_DIGEST,
  DTE_V2_TEMPLATE_DIGEST,
  DCR_KIND,
  DCR_V1_TEMPLATE_DIGEST,
  credentialKind,
  kindTemplates,
  renderMethodFor,
  validateCredential,
  type CredentialKind,
} from '../src/credential-kinds.js';
import { buildDfrPayload } from '../src/build-dfr-payload.js';
import { buildDfrRenderMethod } from '../src/render-template.js';

/** Postgres keeps JSON with its keys in another order, so saved JSON comes back like that here too. */
const asStored = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value), (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
  );

function makePrismaStub() {
  const userDids: UserDid[] = [];
  const rows: IssuedCredential[] = [];
  const userDid = {
    findFirst: async (args: { where: { userId: string; kind: string; isActive: boolean } }) =>
      userDids.find((r) => r.userId === args.where.userId && r.kind === args.where.kind && r.isActive === args.where.isActive) ?? null,
    create: async (args: { data: Omit<UserDid, 'id' | 'createdAt' | 'rotatedAt'> }) => {
      const row = { id: `userdid-${userDids.length + 1}`, createdAt: new Date(), rotatedAt: null, ...args.data } as UserDid;
      userDids.push(row);
      return row;
    },
  };
  const issuedCredential = {
    create: async (args: { data: Omit<IssuedCredential, 'id' | 'createdAt' | 'revokedAt' | 'credentialId'> }) => {
      const row = {
        id: `cred-${rows.length + 1}`,
        createdAt: new Date(),
        revokedAt: null,
        credentialId: null,
        ...args.data,
        libraryRecord: asStored(args.data.libraryRecord),
      } as IssuedCredential;
      rows.push(row);
      return row;
    },
    update: async (args: { where: { id: string }; data: Partial<IssuedCredential> }) =>
      Object.assign(rows.find((r) => r.id === args.where.id)!, args.data),
    delete: async (args: { where: { id: string } }) => rows.splice(rows.findIndex((r) => r.id === args.where.id), 1)[0],
    findMany: async (args: { where: { userDidId: string; kind: string } }) =>
      rows.filter((r) => r.userDidId === args.where.userDidId && r.kind === args.where.kind && !r.credentialId && r.signedId),
    findUnique: async (args: { where: { id?: string; signedId?: string }; include?: { userDid?: boolean } }) => {
      const [[column, value]] = Object.entries(args.where) as [['id' | 'signedId', string]];
      const row = rows.find((r) => r[column] === value);
      if (!row) return null;
      return args.include?.userDid ? { ...row, userDid: userDids.find((d) => d.id === row.userDidId) } : row;
    },
  };
  // No issuedDfr: the generic path must never touch the DFR table.
  return { prisma: { userDid, issuedCredential } as unknown as PrismaClient, rows };
}

const user = { id: 'cu-alice', username: 'alice', displayName: 'Alice' } as UserProfile;
const config = { didHost: 'community.pyx.io', aliasSlugPrefix: null };
const APP_URL = 'http://localhost:3000';
const cpc = (code: string, name: string) => ({
  code,
  name,
  schemeId: 'https://unstats.un.org/unsd/classifications/Econ/cpc/',
  schemeName: 'UN Central Product Classification (CPC)',
});

/** The smallest subject the UNTP 0.7.0 DPP schema accepts, plus a description. */
const dppSubject = () => ({
  type: ['Product'],
  id: 'https://example.com/products/yarn-2',
  name: 'Merino wool yarn',
  description: 'Two-ply yarn for knitting.',
  idScheme: { type: ['IdentifierScheme'], id: 'https://example.com/products', name: 'Example Wool Mill codes' },
  idGranularity: 'model',
  productCategory: [cpc('26310', 'Yarn of wool')],
  producedAtFacility: { type: ['Facility'], id: 'https://example.com/facilities/1', name: 'Example Wool Mill' },
  countryOfProduction: { countryCode: 'AU' },
});

describe('issueCredential: a DPP through the generic path', () => {
  let mock: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    mock = buildMockRi();
    baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
  });
  afterEach(async () => {
    await mock.close();
  });

  const client = () => createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

  it('issues a DPP, signed as a DPP, and verifies it', async () => {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const result = await issueCredential({
      prisma,
      riClient,
      user,
      appPublicUrl: APP_URL,
      config,
      kind: DPP_KIND,
      credentialName: '  Yarn passport  ',
      internalName: 'batch notes',
      subject: dppSubject(),
    });

    // Not on a draft schema.
    expect(result.draft).toBeNull();
    expect(result.issuedCredential.draftSchema).toBe(false);

    // The RI was asked for a DPP 0.7.0, and the payload meets the DPP schema.
    expect(result.libraryRecord.credential.credentialType).toBe('DPP');
    expect(result.payload.type).toEqual(['DigitalProductPassport', 'VerifiableCredential']);
    expect(validateCredential(DPP_KIND, result.payload)).toEqual({ valid: true, errors: null });
    expect(result.payload.id).toMatch(/^http:\/\/localhost:3000\/credentials\/dpp\/[0-9a-f-]{36}$/);
    expect(result.payload.renderMethod).toEqual([renderMethodFor(DPP_KIND, APP_URL)]);
    expect((result.payload.issuer as { id: string }).id).toBe('did:web:community.pyx.io:users:alice');

    // One finished row, of kind dpp.
    expect(rows).toHaveLength(1);
    expect(result.issuedCredential).toMatchObject({
      kind: 'dpp',
      credentialType: 'DigitalProductPassport',
      untpVersion: '0.7.0',
      credentialName: 'Yarn passport',
      internalName: 'batch notes',
      subjectName: 'Merino wool yarn',
      credentialId: result.credentialId,
    });

    const verified = await loadAndVerifyCredential(prisma, 'dpp', result.issuedCredential.id, APP_URL, riClient);
    expect(verified?.trust).toEqual({ status: 'verified', label: 'Signature verified' });
    expect(verified?.kind).toBe(DPP_KIND);
    expect((verified?.claims?.credentialSubject as { name: string }).name).toBe('Merino wool yarn');
    expect(verified?.renderMethod.digestMultibase).toBe(DPP_V2_TEMPLATE_DIGEST);

    // Found by the address signed into it too, and only as a DPP.
    const signedId = String(result.payload.id).split('/').pop()!;
    expect((await loadAndVerifyCredential(prisma, 'dpp', signedId, APP_URL, riClient))?.id).toBe(result.issuedCredential.id);
    expect(await loadAndVerifyCredential(prisma, 'dcc', result.issuedCredential.id, APP_URL, riClient)).toBeNull();
  });

  it("names the schemas it is given in credentialSchema, an extension's next to UNTP's, and none when given none", async () => {
    const schemas = [
      { id: 'https://untp.unece.org/artefacts/schema/v0.7.0/dpp/DigitalProductPassport.json', type: 'JsonSchema' as const },
      { id: 'https://ext.example.org/livestock/0.1.0/schema.json', type: 'JsonSchema' as const },
    ];
    const { prisma } = makePrismaStub();
    const riClient = client();
    const result = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config, kind: DPP_KIND,
      credentialName: 'Yarn passport', subject: dppSubject(), credentialSchema: schemas,
    });
    expect(result.payload.credentialSchema).toEqual(schemas);
    // Still the DPP schema's to check, and still signed and verified.
    expect(validateCredential(DPP_KIND, result.payload)).toEqual({ valid: true, errors: null });
    const verified = await loadAndVerifyCredential(prisma, 'dpp', result.issuedCredential.id, APP_URL, riClient);
    expect(verified?.trust).toEqual({ status: 'verified', label: 'Signature verified' });
    expect(verified?.claims?.credentialSchema).toEqual(schemas);

    const plain = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config, kind: DPP_KIND,
      credentialName: 'Another passport', subject: { ...dppSubject(), id: 'https://example.com/products/yarn-3' },
    });
    expect(plain.payload).not.toHaveProperty('credentialSchema');
    const empty = buildCredentialPayload({
      kind: DPP_KIND, credentialId: '63cb6a15-43c0-4f39-a498-361bf124ff2b', issuerDid: 'did:web:example.com', issuerName: 'A',
      appPublicUrl: APP_URL, credentialName: 'N', subject: dppSubject(), credentialSchema: [],
    });
    expect(empty).not.toHaveProperty('credentialSchema');
  });

  it.each([
    ['an http address', [{ id: 'http://ext.example.org/s.json', type: 'JsonSchema' }]],
    ['something that is not an address', [{ id: 'schema.json', type: 'JsonSchema' }]],
    ['another type', [{ id: 'https://ext.example.org/s.json', type: 'ShaclValidator2017' }]],
    ['a part more', [{ id: 'https://ext.example.org/s.json', type: 'JsonSchema', digestSRI: 'x' }]],
    ['the same schema twice', [{ id: 'https://ext.example.org/s.json', type: 'JsonSchema' }, { id: 'https://ext.example.org/s.json', type: 'JsonSchema' }]],
  ])('refuses a credentialSchema with %s, before anything is signed', async (_name, refs) => {
    const { prisma, rows } = makePrismaStub();
    await expect(issueCredential({
      prisma, riClient: client(), user, appPublicUrl: APP_URL, config, kind: DPP_KIND,
      credentialName: 'Yarn passport', subject: dppSubject(), credentialSchema: refs as never,
    })).rejects.toThrow(TypeError);
    expect(rows).toHaveLength(0);
  });

  it('vouches only for a signed credential of the right kind', async () => {
    const { prisma } = makePrismaStub();
    const riClient = client();
    const { issuedCredential } = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DPP_KIND, credentialName: 'Yarn passport', subject: dppSubject(),
    });
    const realFetch = globalThis.fetch;
    const stored = (claims: unknown) => {
      const part = Buffer.from(JSON.stringify(claims)).toString('base64url');
      return new Response(JSON.stringify({ id: `data:application/vc+jwt,e30.${part}.sig` }));
    };
    try {
      // The stored credential says it is a DFR: not valid as a DPP, whatever the RI says.
      globalThis.fetch = vi.fn(async () => stored({ type: ['DigitalFacilityRecord', 'VerifiableCredential'] }));
      const other = await loadAndVerifyCredential(prisma, 'dpp', issuedCredential.id, APP_URL, riClient);
      expect(other?.trust).toEqual({ status: 'unverified', label: 'Not valid', reason: "This isn't a Digital Product Passport." });

      // The stored credential can't be read: no badge.
      globalThis.fetch = vi.fn(async () => new Response('gone', { status: 404 }));
      const unread = await loadAndVerifyCredential(prisma, 'dpp', issuedCredential.id, APP_URL, riClient);
      expect(unread?.trust).toMatchObject({ status: 'unverified', label: 'Not checked' });
      expect(unread?.claims).toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('signs the type it is given, not a fixed one', async () => {
    // A made-up kind with an open schema: if the type were assumed anywhere,
    // the RI record, the payload type or the address would show it.
    const other: CredentialKind = {
      ...DPP_KIND,
      key: 'xyz',
      credentialType: 'SomeOtherCredential',
      version: '9.9.9',
      schema: {},
    };
    const { prisma } = makePrismaStub();
    const riClient = client();
    const spy = vi.spyOn(riClient, 'issueCredential');
    const result = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: other, credentialName: 'Other', subject: { name: 'thing' },
    });
    expect(spy.mock.calls[0]![0]).toMatchObject({ credentialType: 'SomeOtherCredential', version: '9.9.9' });
    // Not a core UNTP type, so the library record names no short type.
    expect(result.libraryRecord.credential.credentialType).toBeNull();
    expect(result.payload.type).toEqual(['SomeOtherCredential', 'VerifiableCredential']);
    expect(result.payload.id).toMatch(/\/credentials\/xyz\//);
    expect(result.issuedCredential.kind).toBe('xyz');
  });

  it('refuses a DPP the schema turns down, before signing or storing', async () => {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const spy = vi.spyOn(riClient, 'issueCredential');
    const { productCategory: _left, ...subject } = dppSubject();
    const err = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DPP_KIND, credentialName: 'Yarn passport', subject,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CredentialSchemaError);
    expect((err as Error).message).toContain('productCategory');
    expect(spy).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it('leaves DFRs to issueDfr', async () => {
    const { prisma } = makePrismaStub();
    await expect(
      issueCredential({
        prisma, riClient: client(), user, appPublicUrl: APP_URL, config,
        kind: DFR_KIND, credentialName: 'x', subject: {},
      }),
    ).rejects.toBeInstanceOf(UseIssueDfrError);
  });

  it('finishes the same credential on a retry instead of signing another', async () => {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const lib = vi.spyOn(riClient, 'getLibraryRecord').mockRejectedValueOnce(new Error('network'));
    const deps = {
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DPP_KIND, credentialName: 'Yarn passport', subject: dppSubject(),
    };
    await expect(issueCredential(deps)).rejects.toThrow('network');
    const second = await issueCredential(deps);
    expect(lib).toHaveBeenCalledTimes(2);
    expect(rows).toHaveLength(1);
    expect(second.issuedCredential.credentialId).toBe(second.credentialId);
  });

  it('signs a new credential on a retry that names other schemas, instead of finishing the old one', async () => {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    vi.spyOn(riClient, 'getLibraryRecord').mockRejectedValueOnce(new Error('network'));
    const a = { id: 'https://untp.unece.org/artefacts/schema/v0.7.0/dpp/DigitalProductPassport.json', type: 'JsonSchema' as const };
    const b = { id: 'https://ext.example.org/livestock/0.1.0/schema.json', type: 'JsonSchema' as const };
    const deps = {
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DPP_KIND, credentialName: 'Yarn passport', subject: dppSubject(),
    };
    await expect(issueCredential({ ...deps, credentialSchema: [a] })).rejects.toThrow('network');
    const second = await issueCredential({ ...deps, credentialSchema: [a, b] });
    expect(second.payload.credentialSchema).toEqual([a, b]);
    expect(rows).toHaveLength(2);
  });
});

/** SHA-256 multihash of a template in base58btc, the way the RI's viewer compares it. */
function templateDigest(name: string): { bytes: Buffer; digest: string } {
  const bytes = readFileSync(fileURLToPath(new URL(`../assets/render-templates/${name}`, import.meta.url)));
  const hash = Buffer.concat([Buffer.from([0x12, 0x20]), createHash('sha256').update(bytes).digest()]);
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let out = '';
  for (let n = BigInt(`0x${hash.toString('hex')}`); n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
  return { bytes, digest: `z${out}` };
}

/** A first-party DCC: the member declares their own conformity. */
const dccSubject = () => ({
  type: ['ConformityAttestation'],
  id: 'https://example.com/attestations/wool-1',
  name: 'Recycled wool declaration',
  description: 'We declare that the yarn holds at least half recycled wool.',
  attestationType: 'declaration',
  assessorLevel: 'self',
  assessmentLevel: 'no-endorsement',
  // Issued to the member themselves: the DID the issuer signs with (user alice).
  issuedToParty: { type: ['Party'], id: 'did:web:community.pyx.io:users:alice', name: 'Alice' },
  referenceScheme: { type: ['ConformityScheme'], id: 'https://example.com/schemes/wool', name: 'Example Wool Scheme' },
  conformityAssessment: [
    {
      type: ['ConformityAssessment'],
      id: 'https://example.com/assessments/wool-1',
      name: 'Recycled content check',
      assessmentDate: '2026-12-01',
      assessmentCriteria: [{ type: ['Criterion'], id: 'https://example.com/criteria/recycled', name: 'Recycled content' }],
      assessedPerformance: [],
      conformityTopic: [
        {
          type: ['ConformityTopic'],
          id: 'https://vocabulary.uncefact.org/untp/conformityTopic/environment.circularity',
          name: 'Circularity',
        },
      ],
      conformance: true,
    },
  ],
});

/** A DIA: a register says this DID belongs to the business it registered. */
const diaSubject = () => ({
  type: ['RegisteredIdentity'],
  id: 'did:web:community.pyx.io:users:alice',
  registeredName: '  Example Wool Mill Pty Ltd ',
  registeredId: '12345678901',
  registeredDate: '2020-05-01',
  idScheme: { type: ['IdentifierScheme'], id: 'https://example.com/register', name: 'Example business register' },
  registerType: 'business',
});

/** A DTE: one make event, spinning wool into yarn. The subject is a list. */
const dteSubject = () => [
  {
    type: ['MakeEvent', 'LifecycleEvent'],
    id: 'https://example.com/events/spin-1',
    name: 'Spinning batch 1',
    eventDate: '2026-12-01T09:00:00Z',
    activityType: { code: 'commissioning', name: 'Commissioning', schemeId: 'https://ref.gs1.org/cbv/BizStep', schemeName: 'GS1 CBV Business Step' },
    inputProduct: [{ product: { type: ['Product'], id: 'https://example.com/products/fleece-1', name: 'Merino fleece', idGranularity: 'batch' } }],
    outputProduct: [{ product: { type: ['Product'], id: 'https://example.com/products/yarn-2', name: 'Merino wool yarn', idGranularity: 'batch' } }],
    madeAtFacility: { type: ['Facility'], id: 'https://example.com/facilities/1', name: 'Example Wool Mill' },
  },
];

/** A DTE payload with an empty list of events: valid to the schema. */
const buildEmptyDte = () =>
  buildCredentialPayload({
    kind: DTE_KIND,
    credentialId: '00000000-0000-4000-8000-000000000000',
    issuerDid: 'did:web:example.com:users:alice',
    issuerName: 'Alice',
    appPublicUrl: APP_URL,
    credentialName: 'Nothing happened',
    subject: [],
  });

/** A DCR (UNTP 1.0 draft): the member's business says who it is. */
const dcrSubject = () => ({
  type: ['Party'],
  id: 'did:web:community.pyx.io:users:alice',
  name: 'Example Wool Mill Pty Ltd',
  registeredId: '51824753556',
  idScheme: { type: ['IdentifierScheme'], id: 'https://abr.business.gov.au', name: 'Australian Business Register' },
  registrationCountry: { countryCode: 'AU', countryName: 'Australia' },
});

describe('issueCredential: DCC, DIA, DTE and DCR through the generic path', () => {
  let mock: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    mock = buildMockRi();
    baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
  });
  afterEach(async () => {
    await mock.close();
  });

  const client = () => createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });

  const cases: Array<{
    kind: CredentialKind;
    subject: () => Record<string, unknown> | Array<Record<string, unknown>>;
    digest: string;
    template: string;
    subjectName: string;
    shows: string;
    version?: string;
  }> = [
    {
      kind: DCR_KIND,
      subject: dcrSubject,
      digest: DCR_V1_TEMPLATE_DIGEST,
      template: 'untp-dcr-v1.html',
      subjectName: 'Example Wool Mill Pty Ltd',
      shows: '51824753556',
      version: '0.8.0',
    },
    {
      kind: DCC_KIND,
      subject: dccSubject,
      digest: DCC_V2_TEMPLATE_DIGEST,
      template: 'untp-dcc-v2.html',
      subjectName: 'Recycled wool declaration',
      shows: 'Example Wool Scheme',
    },
    {
      kind: DIA_KIND,
      subject: diaSubject,
      digest: DIA_V1_TEMPLATE_DIGEST,
      template: 'untp-dia-v1.html',
      subjectName: 'Example Wool Mill Pty Ltd',
      shows: '12345678901',
    },
    {
      kind: DTE_KIND,
      subject: dteSubject,
      digest: DTE_V2_TEMPLATE_DIGEST,
      template: 'untp-dte-v2.html',
      subjectName: 'Spinning batch 1',
      shows: 'Example Wool Mill',
    },
  ];

  for (const c of cases) {
    it(`issues a ${c.kind.key.toUpperCase()}, signed as one, that meets the schema and verifies`, async () => {
      const { prisma, rows } = makePrismaStub();
      const riClient = client();
      const sign = vi.spyOn(riClient, 'issueCredential');
      const result = await issueCredential({
        prisma, riClient, user, appPublicUrl: APP_URL, config,
        kind: c.kind, credentialName: `My ${c.kind.title}`, subject: c.subject(),
      });

      expect(sign.mock.calls[0]![0]).toMatchObject({ credentialType: c.kind.credentialType, version: c.version ?? '0.7.0' });
      expect(result.libraryRecord.credential.credentialType).toBe(shortTypeOf(c.kind.credentialType));
      expect(result.payload.type).toEqual([c.kind.credentialType, 'VerifiableCredential']);
      expect(validateCredential(c.kind, result.payload)).toEqual({ valid: true, errors: null });
      expect(result.payload.id).toMatch(new RegExp(`^http://localhost:3000/credentials/${c.kind.key}/[0-9a-f-]{36}$`));
      expect(result.payload.renderMethod).toEqual([renderMethodFor(c.kind, APP_URL)]);
      expect(rows).toHaveLength(1);
      expect(result.issuedCredential).toMatchObject({
        kind: c.kind.key,
        credentialType: c.kind.credentialType,
        untpVersion: c.version ?? '0.7.0',
        subjectName: c.subjectName,
        credentialId: result.credentialId,
      });

      const verified = await loadAndVerifyCredential(prisma, c.kind.key, result.issuedCredential.id, APP_URL, riClient);
      expect(verified?.trust).toEqual({ status: 'verified', label: 'Signature verified' });
      // A draft schema (the DCR) is marked on the row, in the result and when it's viewed; the 0.7.0 kinds aren't.
      expect(result.issuedCredential.draftSchema).toBe(c.kind === DCR_KIND);
      expect(result.draft).toBe(c.kind === DCR_KIND ? DCR_KIND.draft : null);
      expect(verified?.draft).toBe(c.kind === DCR_KIND ? DCR_KIND.draft : null);
      expect(verified?.kind).toBe(c.kind);
      expect(verified?.renderMethod.digestMultibase).toBe(c.digest);
      // Only found as its own kind.
      expect(await loadAndVerifyCredential(prisma, 'dpp', result.issuedCredential.id, APP_URL, riClient)).toBeNull();
    });

    it(`refuses a ${c.kind.key.toUpperCase()} the schema turns down, before signing or storing`, async () => {
      const { prisma, rows } = makePrismaStub();
      const riClient = client();
      const sign = vi.spyOn(riClient, 'issueCredential');
      const subject = c.subject();
      delete (Array.isArray(subject) ? subject[0]! : subject).id;
      const err = await issueCredential({
        prisma, riClient, user, appPublicUrl: APP_URL, config,
        kind: c.kind, credentialName: 'Broken', subject,
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(CredentialSchemaError);
      expect((err as Error).message).toContain(`not a valid ${c.kind.credentialType} ${c.version ?? '0.7.0'}`);
      expect((err as Error).message).toContain("must have required property 'id'");
      expect(sign).not.toHaveBeenCalled();
      expect(rows).toHaveLength(0);
    });

    it(`pins the ${c.kind.key.toUpperCase()} template digest and fills it from the signed credential`, () => {
      const { bytes, digest } = templateDigest(c.template);
      expect(digest).toBe(c.digest);
      const html = Handlebars.compile(bytes.toString('utf8'))({
        name: `My ${c.kind.title}`,
        issuer: { name: 'Alice' },
        validFrom: '2026-12-18T10:00:00.000Z',
        credentialSubject: c.subject(),
      });
      expect(html).toContain(c.shows);
    });
  }

  it('signs a DCC only as the member\'s own declaration', async () => {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const sign = vi.spyOn(riClient, 'issueCredential');
    // Schema-valid, but a certificate from an independent assessor: not for a member's own DID.
    const err = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DCC_KIND,
      credentialName: 'Wool certificate',
      subject: { ...dccSubject(), attestationType: 'certification', assessorLevel: '3rdParty' },
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CredentialRuleError);
    expect((err as CredentialRuleError).problems).toHaveLength(2);
    expect((err as Error).message).toContain('attestationType must be "declaration"');
    expect((err as Error).message).toContain('assessorLevel must be "self"');
    expect(sign).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it('refuses a DCC with one thing wrong, each on its own', () => {
    const asPayload = (subject: Record<string, unknown>) =>
      DCC_KIND.rules!({ issuer: { id: 'did:web:community.pyx.io:users:alice', name: 'Alice' }, credentialSubject: subject });
    const assessment = dccSubject().conformityAssessment[0]!;
    expect(asPayload(dccSubject())).toEqual([]);
    const oneWrong: Array<[Record<string, unknown>, string]> = [
      [{ attestationType: 'certification' }, 'attestationType'],
      [{ assessorLevel: '3rdParty' }, 'assessorLevel'],
      [{ assessmentLevel: 'scheme-cab' }, 'assessmentLevel'],
      [{ authorisation: [{ type: ['Endorsement'], name: 'Accreditation 123' }] }, 'authorisation'],
      [{ trustmark: { name: 'Certified by Example Body', imageData: 'iVBORw0KGgo=', mediaType: 'image/png' } }, 'trustmark'],
      [{ conformityCertificate: { linkURL: 'https://example.com/cert.pdf', linkName: 'Certificate' } }, 'conformityCertificate'],
      [{ issuedToParty: { type: ['Party'], id: 'did:web:example.com:someone-else', name: 'Alice' } }, 'issuedToParty/id'],
      [{ issuedToParty: { type: ['Party'], id: 'did:web:community.pyx.io:users:alice', name: 'Example Mining Group Limited' } }, 'issuedToParty/name'],
      [{ issuedToParty: { ...dccSubject().issuedToParty, registeredId: '49004028077' } }, 'issuedToParty/registeredId'],
      [
        { issuedToParty: { ...dccSubject().issuedToParty, idScheme: { type: ['IdentifierScheme'], id: 'https://register.example.com', name: 'Register' } } },
        'issuedToParty/idScheme',
      ],
      [
        {
          conformityAssessment: [
            { ...assessment, assessedOrganisation: { type: ['Party'], id: 'did:web:competitor.example.com', name: 'Alice' } },
          ],
        },
        'conformityAssessment/0/assessedOrganisation/id',
      ],
      [
        {
          conformityAssessment: [
            { ...assessment, assessedOrganisation: { type: ['Party'], id: 'did:web:community.pyx.io:users:alice', name: 'Competitor Pty Ltd' } },
          ],
        },
        'conformityAssessment/0/assessedOrganisation/name',
      ],
      [
        {
          conformityAssessment: [
            {
              ...assessment,
              assessedOrganisation: { type: ['Party'], id: 'did:web:community.pyx.io:users:alice', name: 'Alice', registeredId: '49004028077' },
            },
          ],
        },
        'conformityAssessment/0/assessedOrganisation/registeredId',
      ],
      [
        { issuedToParty: { ...dccSubject().issuedToParty, description: 'Trading as Example Mining Group Limited, ABN 49 004 028 077' } },
        'issuedToParty/description',
      ],
      [
        {
          conformityAssessment: [
            {
              ...assessment,
              assessedProduct: [{ product: { id: 'https://example.com/products/yarn-2', name: 'Yarn' }, idVerifiedByCAB: true }],
            },
          ],
        },
        'assessedProduct/0/idVerifiedByCAB',
      ],
      [
        {
          conformityAssessment: [
            {
              ...assessment,
              assessedFacility: [{ facility: { id: 'https://example.com/facilities/1', name: 'Mill' }, idVerifiedByCAB: false }],
            },
          ],
        },
        'assessedFacility/0/idVerifiedByCAB',
      ],
    ];
    for (const [change, field] of oneWrong) {
      const problems = asPayload({ ...dccSubject(), ...change });
      expect(problems, field).toHaveLength(1);
      expect(problems[0], field).toContain(field);
    }
    // An empty list of authorisations claims nobody's backing.
    expect(asPayload({ ...dccSubject(), authorisation: [] })).toEqual([]);
    // The member's own organisation may be the one assessed.
    const own = { ...assessment, assessedOrganisation: { type: ['Party'], id: 'did:web:community.pyx.io:users:alice', name: 'Alice' } };
    expect(asPayload({ ...dccSubject(), conformityAssessment: [own] })).toEqual([]);
  });

  it('refuses a DCC that declares another organisation conforms or fails, before signing or storing', async () => {
    // From the independent review of #52 (REVIEW 1): this used to be signed.
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const sign = vi.spyOn(riClient, 'issueCredential');
    const subject = dccSubject() as Record<string, any>;
    subject.conformityAssessment[0].assessedOrganisation = { type: ['Party'], id: 'did:web:competitor.example.com', name: 'Competitor Pty Ltd' };
    subject.conformityAssessment[0].conformance = false;
    const err = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DCC_KIND, credentialName: 'Competitor declaration', subject,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CredentialRuleError);
    expect((err as CredentialRuleError).problems).toEqual([
      "/credentialSubject/conformityAssessment/0/assessedOrganisation/id must be the issuer's own DID: a member can only declare their own organisation's conformity",
      "/credentialSubject/conformityAssessment/0/assessedOrganisation/name must be the issuer's own name: a member can only declare their own organisation's conformity",
    ]);
    expect(sign).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it("refuses a DCC issued to the member's DID under another company's name and number (REVIEW 2)", async () => {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const sign = vi.spyOn(riClient, 'issueCredential');
    const subject = { ...dccSubject(), issuedToParty: { ...dccSubject().issuedToParty, name: 'Example Mining Group Limited', registeredId: '49004028077' } };
    const err = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DCC_KIND, credentialName: 'x', subject,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CredentialRuleError);
    expect((err as CredentialRuleError).problems.map((p) => p.split(' ')[0])).toEqual([
      '/credentialSubject/issuedToParty/name',
      '/credentialSubject/issuedToParty/registeredId',
    ]);
    expect(sign).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  describe('a member\'s DCC carries only what the schema lists (REREVIEW-52)', () => {
    const ME = 'did:web:community.pyx.io:users:alice';
    const COMPETITOR = { type: ['Party'], id: 'did:web:competitor.example.com', name: 'Competitor Pty Ltd' };
    const attempt = async (subject: unknown) => {
      const { prisma, rows } = makePrismaStub();
      const riClient = client();
      const sign = vi.spyOn(riClient, 'issueCredential');
      const out = await issueCredential({
        prisma, riClient, user, appPublicUrl: APP_URL, config,
        kind: DCC_KIND, credentialName: 'x', subject: subject as Record<string, unknown>,
      }).catch((e: unknown) => e);
      return { out, signed: sign.mock.calls.length, rows: rows.length };
    };
    const firstAssessment = (change: (a: Record<string, unknown>) => void) => {
      const s = dccSubject() as Record<string, any>;
      change(s.conformityAssessment[0]);
      return s;
    };

    it.each([
      [
        'a competitor at the top of the subject, outside any assessment',
        { ...dccSubject(), assessedOrganisation: COMPETITOR },
        '/credentialSubject/assessedOrganisation must be left out',
      ],
      [
        'a competitor under a misspelt key in an assessment',
        firstAssessment((a) => {
          a.conformance = false;
          a.assessedOrganization = COMPETITOR;
        }),
        '/credentialSubject/conformityAssessment/0/assessedOrganization must be left out',
      ],
      [
        'a company name tucked into the type of "issued to"',
        { ...dccSubject(), issuedToParty: { type: ['Party', 'BHP Group Limited ABN 49004028077'], id: ME, name: 'Alice' } },
        '/credentialSubject/issuedToParty/type must be ["Party"]',
      ],
      [
        'a company name tucked into the type of the organisation assessed',
        firstAssessment((a) => {
          a.assessedOrganisation = { type: ['Party', 'Competitor Pty Ltd'], id: ME, name: 'Alice' };
        }),
        '/credentialSubject/conformityAssessment/0/assessedOrganisation/type must be ["Party"]',
      ],
      [
        'a company name tucked into the subject\'s own type',
        { ...dccSubject(), type: ['ConformityAttestation', 'Competitor Pty Ltd fails'] },
        '/credentialSubject/type must be ["ConformityAttestation"]',
      ],
      [
        'a company name tucked into an assessment\'s type',
        firstAssessment((a) => {
          a.type = ['ConformityAssessment', 'Competitor Pty Ltd'];
        }),
        '/credentialSubject/conformityAssessment/0/type must be ["ConformityAssessment"]',
      ],
      [
        'a __proto__ key from JSON on the subject',
        { ...JSON.parse('{"__proto__":{"name":"Competitor Pty Ltd"}}'), ...dccSubject() },
        '/credentialSubject/__proto__ must be left out',
      ],
    ])('refuses %s, before signing or storing', async (_, subject, problem) => {
      const r = await attempt(subject);
      expect(r.out).toBeInstanceOf(CredentialRefusedError);
      expect((r.out as CredentialRuleError).problems.some((p) => p.startsWith(problem)), (r.out as Error).message).toBe(true);
      expect(r.signed).toBe(0);
      expect(r.rows).toBe(0);
    });

    it('still signs a DCC about the member\'s own organisation, with every listed key it uses', async () => {
      const r = await attempt(
        firstAssessment((a) => {
          a.conformance = true;
          a.assessedOrganisation = { type: ['Party'], id: ME, name: 'Alice' };
        }),
      );
      expect(r.out).not.toBeInstanceOf(Error);
      expect(r.signed).toBe(1);
      expect(r.rows).toBe(1);
    });
  });

  it('gives both kinds of refusal one base class, so an app can catch them together', async () => {
    const { prisma } = makePrismaStub();
    const riClient = client();
    const deps = { prisma, riClient, user, appPublicUrl: APP_URL, config, credentialName: 'x' };
    const rule = await issueCredential({ ...deps, kind: DCC_KIND, subject: { ...dccSubject(), assessorLevel: '3rdParty' } }).catch((e: unknown) => e);
    const { id: _id, ...noId } = dccSubject();
    const schema = await issueCredential({ ...deps, kind: DCC_KIND, subject: noId }).catch((e: unknown) => e);
    expect(rule).toBeInstanceOf(CredentialRuleError);
    expect(schema).toBeInstanceOf(CredentialSchemaError);
    for (const err of [rule, schema]) {
      expect(err).toBeInstanceOf(CredentialRefusedError);
      expect((err as CredentialRefusedError).kind).toBe(DCC_KIND);
    }
  });

  it('builds a DCR on the 1.0 draft as the draft wants it, and says it is a draft', () => {
    const payload = buildCredentialPayload({
      kind: DCR_KIND,
      credentialId: '00000000-0000-4000-8000-000000000000',
      issuerDid: 'did:web:example.com:users:alice',
      issuerName: 'Alice',
      appPublicUrl: APP_URL,
      credentialName: 'Who we are',
      subject: dcrSubject(),
    });
    // The 1.0 draft has its own @context and calls the issuer a Party; 0.7.0 kinds keep theirs.
    expect(payload['@context']).toEqual(['https://www.w3.org/ns/credentials/v2', 'https://vocabulary.uncefact.org/untp/0.8.0/context/']);
    expect(payload.issuer).toEqual({ type: ['Party'], id: 'did:web:example.com:users:alice', name: 'Alice' });
    expect(validateCredential(DCR_KIND, payload)).toEqual({ valid: true, errors: null });
    expect(DCR_KIND.draft).toMatch(/draft/);
    expect(DCR_KIND.title).toMatch(/draft/);
    const dpp = buildCredentialPayload({ ...{ kind: DPP_KIND, credentialId: 'x', issuerDid: 'did:web:e', issuerName: 'A', appPublicUrl: APP_URL, credentialName: 'n', subject: {} } });
    expect(dpp['@context']).toEqual(['https://www.w3.org/ns/credentials/v2', 'https://vocabulary.uncefact.org/untp/0.7.0/context/']);
    expect((dpp.issuer as { type: unknown }).type).toEqual(['CredentialIssuer']);
  });

  it('signs a DCR only about the member, with nothing only a register can say', async () => {
    const someoneElse = {
      type: ['Party'],
      id: 'https://register.example.com/ABN/View?abn=49004028077',
      name: 'Example Mining Group Limited',
      registeredId: '49004028077',
      idScheme: { type: ['IdentifierScheme'], id: 'https://register.example.com', name: 'Example business register' },
      registrationCountry: { countryCode: 'AU', countryName: 'Australia' },
    };
    const party = { type: ['Party'], id: 'did:web:example.com:parent', name: 'Parent Co' };
    // One thing wrong at a time, each refused for that reason alone.
    const oneWrong: Array<[Record<string, unknown>, string]> = [
      [someoneElse, '/credentialSubject/id'],
      [{ ...dcrSubject(), recognitionScope: [{ type: ['RecognitionScope'], id: 'https://register.example.com/types/listed', name: 'Listed company' }] }, 'recognitionScope'],
      [{ ...dcrSubject(), immediateParent: party }, 'immediateParent'],
      [{ ...dcrSubject(), ultimateParent: party }, 'ultimateParent'],
      [{ ...dcrSubject(), subsidiaryRecords: [party] }, 'subsidiaryRecords'],
    ];
    for (const [subject, field] of oneWrong) {
      // Each example meets the draft schema, so it's the rule that refuses it.
      const built = buildCredentialPayload({
        kind: DCR_KIND, credentialId: '00000000-0000-4000-8000-000000000000',
        issuerDid: 'did:web:community.pyx.io:users:alice', issuerName: 'Alice', appPublicUrl: APP_URL,
        credentialName: 'Who we are', subject,
      });
      expect(validateCredential(DCR_KIND, built), field).toEqual({ valid: true, errors: null });
      const { prisma, rows } = makePrismaStub();
      const riClient = client();
      const sign = vi.spyOn(riClient, 'issueCredential');
      const err = await issueCredential({
        prisma, riClient, user, appPublicUrl: APP_URL, config,
        kind: DCR_KIND, credentialName: 'Who we are', subject,
      }).catch((e: unknown) => e);
      expect(err, field).toBeInstanceOf(CredentialRuleError);
      expect((err as CredentialRuleError).problems, field).toHaveLength(1);
      expect((err as CredentialRuleError).problems[0], field).toContain(field);
      expect(sign, field).not.toHaveBeenCalled();
      expect(rows, field).toHaveLength(0);
    }
  });

  it('checks a DCR against the DID the server signs with, not one the caller names', () => {
    // The rule reads `issuer` from the payload issueCredential built; a subject naming some DID
    // passes only when that DID is the issuer's.
    const payload = (issuerId: string) => ({ issuer: { id: issuerId }, credentialSubject: dcrSubject() });
    expect(DCR_KIND.rules!(payload('did:web:community.pyx.io:users:alice'))).toEqual([]);
    expect(DCR_KIND.rules!(payload('did:web:community.pyx.io:users:bob'))).toHaveLength(1);
    expect(DCR_KIND.rules!({ credentialSubject: dcrSubject() })).toHaveLength(1);
  });

  it('pins the DCR draft schema file', () => {
    // artefacts/schema/v0.8.0/dcr/DigitalCorporateRecord.json, the same bytes as credential-form's copy in #51.
    const file = readFileSync(fileURLToPath(new URL('../src/schema/untp-dcr-0.8.0-draft.json', import.meta.url)));
    expect(createHash('sha256').update(file).digest('hex')).toBe('976bc9cf0f9f9e76934d9039800bf457ee69613141b4e24c95685ceada886b36');
  });

  it('refuses a DTE with no events, which the schema would allow', async () => {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const sign = vi.spyOn(riClient, 'issueCredential');
    expect(validateCredential(DTE_KIND, { ...buildEmptyDte() }).valid).toBe(true);
    const err = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DTE_KIND, credentialName: 'Nothing happened', subject: [],
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CredentialRuleError);
    expect((err as Error).message).toContain('at least one event');
    expect(sign).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });
});

describe('credential kinds', () => {
  it('knows dfr, dpp, dcc, dia, dte and dcr, and nothing by accident', () => {
    expect(credentialKind('dpp')).toBe(DPP_KIND);
    expect(credentialKind('dfr')).toBe(DFR_KIND);
    expect(credentialKind('dcc')).toBe(DCC_KIND);
    expect(credentialKind('dia')).toBe(DIA_KIND);
    expect(credentialKind('toString')).toBeNull();
    expect(credentialKind('dte')).toBe(DTE_KIND);
    expect(credentialKind('dcr')).toBe(DCR_KIND);
    expect(credentialKind('dg')).toBeNull();
  });

  it('gives the DFR the render method it has today', () => {
    expect(renderMethodFor(DFR_KIND, 'https://example.com/')).toEqual(buildDfrRenderMethod('https://example.com'));
  });

  it('pins the DPP template digest and fills it from the signed credential', () => {
    const file = fileURLToPath(new URL('../assets/render-templates/untp-dpp-v1.html', import.meta.url));
    const bytes = readFileSync(file);
    const hash = Buffer.concat([Buffer.from([0x12, 0x20]), createHash('sha256').update(bytes).digest()]);
    const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    let out = '';
    for (let n = BigInt(`0x${hash.toString('hex')}`); n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
    expect(`z${out}`).toBe(DPP_V1_TEMPLATE_DIGEST);

    const html = Handlebars.compile(bytes.toString('utf8'))({ name: 'Yarn passport', credentialSubject: dppSubject() });
    expect(html).toContain('Merino wool yarn');
  });
});

describe("a member's DCC carries only what its schema lists, all the way down", () => {
  let mock: FastifyInstance;
  let baseUrl: string;
  beforeEach(async () => {
    mock = buildMockRi();
    baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
  });
  afterEach(async () => {
    await mock.close();
  });
  const client = () => createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });
  const competitor = { type: ['Party'], id: 'did:web:competitor.example.com', name: 'Competitor Pty Ltd' };

  /** Issues a DCC through the real path; returns the error (or null), whether the RI signed, and the rows. */
  async function issueDcc(subject: Record<string, unknown>) {
    const { prisma, rows } = makePrismaStub();
    const riClient = client();
    const sign = vi.spyOn(riClient, 'issueCredential');
    const err = await issueCredential({
      prisma, riClient, user, appPublicUrl: APP_URL, config,
      kind: DCC_KIND, credentialName: 'Recycled wool declaration', subject,
    }).then(() => null, (e: unknown) => e);
    return { err, signed: sign.mock.calls.length, rows: rows.length };
  }

  const withAssessment = (change: Record<string, unknown>) => {
    const s = dccSubject();
    return { ...s, conformityAssessment: [{ ...s.conformityAssessment[0]!, ...change }] };
  };

  const refused: Array<[string, () => Record<string, unknown>, string]> = [
    // From RECHECK-52-hardening, B1, B2 and B5.
    [
      'a competitor nested in the scheme',
      () => ({ ...dccSubject(), referenceScheme: { ...dccSubject().referenceScheme, assessedOrganisation: competitor } }),
      '/credentialSubject/referenceScheme/assessedOrganisation must be left out',
    ],
    [
      'a competitor nested in an assessment criterion',
      () =>
        withAssessment({
          assessmentCriteria: [{ type: ['Criterion'], id: 'https://example.com/criteria/recycled', name: 'Recycled content', assessedOrganisation: competitor }],
          conformance: false,
        }),
      '/credentialSubject/conformityAssessment/0/assessmentCriteria/0/assessedOrganisation must be left out',
    ],
    [
      'a sentence in the scheme type',
      () => ({ ...dccSubject(), referenceScheme: { ...dccSubject().referenceScheme, type: ['ConformityScheme', 'Competitor Pty Ltd fails this'] } }),
      '/credentialSubject/referenceScheme/type must be ["ConformityScheme"]',
    ],
    // One more: a regulation that names who it was "issued by".
    [
      'a competitor nested in a reference regulation',
      () =>
        withAssessment({
          referenceRegulation: [{ type: ['Regulation'], id: 'https://example.com/laws/1', name: 'Example law', issuedBy: competitor }],
        }),
      '/credentialSubject/conformityAssessment/0/referenceRegulation/0/issuedBy must be left out',
    ],
  ];

  for (const [what, subject, problem] of refused) {
    it(`refuses ${what}, before signing or storing`, async () => {
      const { err, signed, rows } = await issueDcc(subject());
      expect(err).toBeInstanceOf(CredentialRuleError);
      expect((err as CredentialRuleError).problems.some((p) => p.startsWith(problem))).toBe(true);
      expect(signed).toBe(0);
      expect(rows).toBe(0);
    });
  }

  it('still signs the plain declaration, and a product of another maker named by its own fields', async () => {
    expect(await issueDcc(dccSubject())).toEqual({ err: null, signed: 1, rows: 1 });
    // Products and facilities aren't tied to the member (an open question), only to the schema's fields.
    const product = withAssessment({
      assessedProduct: [{ product: { type: ['Product'], id: 'did:web:other-maker.example.com:product:1', name: 'Other maker yarn' } }],
    });
    expect(await issueDcc(product)).toEqual({ err: null, signed: 1, rows: 1 });
  });

  it('leaves open what the schema leaves open on purpose: the product verification wrapper', async () => {
    // ProductVerification is `additionalProperties: true` in the UNTP schema; whether to close it is an open question.
    const wrapper = withAssessment({
      assessedProduct: [{ product: { type: ['Product'], id: 'https://example.com/products/yarn-2', name: 'Yarn' }, note: 'extra' }],
    });
    expect(await issueDcc(wrapper)).toEqual({ err: null, signed: 1, rows: 1 });
  });

  it('accepts a declaration that fills in every field a self-declaration form can offer', () => {
    // Built from the DCC schema itself: every listed key on every object, minus what a
    // self-declaration leaves out (#51's DCC_SELF_DECLARATION), with the member as the parties.
    const skip = new Set(['authorisation', 'conformityCertificate', 'trustmark', 'idVerifiedByCAB']);
    const defs = (DCC_KIND.schema as { $defs: Record<string, any> }).$defs;
    const sample = (node: any, key: string, depth: number): unknown => {
      if (node.$ref) return sample(defs[node.$ref.replace('#/$defs/', '')], key, depth);
      if (node.default !== undefined) return node.default;
      if (node.enum) return node.enum[0];
      if (node.type === 'array') return node.items ? [sample(node.items, key, depth)] : [];
      if (node.type === 'object' || node.properties) {
        if (depth > 6) return {};
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(node.properties ?? {})) if (!skip.has(k)) out[k] = sample(v, k, depth + 1);
        return out;
      }
      if (node.type === 'boolean') return true;
      if (node.type === 'number' || node.type === 'integer') return 1;
      if (node.format === 'date') return '2026-12-01';
      if (node.format === 'date-time') return '2026-12-01T00:00:00Z';
      if (node.format === 'uri') return `https://example.com/${key}`;
      return `${key} text`;
    };
    const subject = sample((DCC_KIND.schema as any).properties.credentialSubject, 'subject', 0) as Record<string, any>;
    const me = { type: ['Party'], id: 'did:web:community.pyx.io:users:alice', name: 'Alice' };
    Object.assign(subject, { attestationType: 'declaration', assessorLevel: 'self', assessmentLevel: 'no-endorsement', issuedToParty: me });
    for (const a of subject.conformityAssessment) a.assessedOrganisation = me;
    const payload = buildCredentialPayload({
      kind: DCC_KIND, credentialId: '00000000-0000-4000-8000-000000000000',
      issuerDid: me.id, issuerName: me.name, appPublicUrl: APP_URL, credentialName: 'Everything', subject,
    });
    expect(validateCredential(DCC_KIND, payload)).toEqual({ valid: true, errors: null });
    expect(DCC_KIND.rules!(payload)).toEqual([]);
  });
});

/**
 * The v2 templates (pyx-toolkit #56, 5cefbe4): quantities in short units. New
 * DPPs, DCCs and DTEs sign with v2; credentials already issued name v1 and keep
 * working; the DFR signs exactly as before.
 */
describe('templates: v2 for new DPPs, DCCs and DTEs, v1 still good, the DFR unchanged', () => {
  const sha256 = (name: string) => createHash('sha256').update(templateDigest(name).bytes).digest('hex');
  /** As in @pyx-industries/credential-form at pyx-toolkit #56 (5cefbe4), `assets/render-templates/`. */
  const V2_FROM_56 = {
    dpp: '42584f2fc64a45c63baac797172e1f391a338a347315fd0e3ba179dd2d50fcde',
    dcc: '2038d13f160a145bf9b8aff04e67b813bf0d8f94e6e645572e61dac2fd5a8c67',
    dte: '051c0772b1bba1a617e381ca4058a05557469aff424fcd042ba0ebed09a08795',
  };
  const V1 = { dpp: DPP_V1_TEMPLATE_DIGEST, dcc: DCC_V1_TEMPLATE_DIGEST, dte: DTE_V1_TEMPLATE_DIGEST };

  it.each([DPP_KIND, DCC_KIND, DTE_KIND])('a new $key names its v2 template, with the fingerprint of the file from #56', (kind) => {
    const key = kind.key as keyof typeof V2_FROM_56;
    const file = `untp-${key}-v2.html`;
    expect(sha256(file)).toBe(V2_FROM_56[key]);
    expect(renderMethodFor(kind, 'https://app.example.com/')).toEqual({
      type: ['RenderTemplate2024'],
      name: `Pyx ${key.toUpperCase()} v2`,
      url: `https://app.example.com/.well-known/render-templates/${file}`,
      digestMultibase: templateDigest(file).digest,
      mediaType: 'text/html',
    });
  });

  it.each([DPP_KIND, DCC_KIND, DTE_KIND])('the $key still lists its v1 template, unchanged, for credentials already issued', (kind) => {
    const key = kind.key as keyof typeof V1;
    const [current, ...earlier] = kindTemplates(kind);
    expect(current!.path).toBe(`/.well-known/render-templates/untp-${key}-v2.html`);
    expect(earlier).toEqual([{ path: `/.well-known/render-templates/untp-${key}-v1.html`, digest: V1[key], name: `Pyx ${key.toUpperCase()} v1` }]);
    expect(templateDigest(`untp-${key}-v1.html`).digest).toBe(V1[key]);
  });

  it('keeps the DIA and DCR on v1, with nothing earlier', () => {
    for (const kind of [DIA_KIND, DCR_KIND]) expect(kindTemplates(kind)).toHaveLength(1);
    expect(DIA_KIND.templateDigest).toBe(DIA_V1_TEMPLATE_DIGEST);
    expect(DCR_KIND.templateDigest).toBe(DCR_V1_TEMPLATE_DIGEST);
  });

  it('shows "500 kg" with v2 and "500 KGM" with v1, from the same signed DTE', () => {
    const subject = dteSubject();
    (subject[0] as { outputProduct?: unknown }).outputProduct = [
      { product: { type: ['Product'], id: 'https://example.com/products/yarn', name: 'Yarn', idGranularity: 'batch' }, quantity: { value: 500, unit: 'KGM' } },
    ];
    const fill = (file: string) => Handlebars.compile(templateDigest(file).bytes.toString('utf8'))({ name: 'Spun', credentialSubject: subject });
    expect(fill('untp-dte-v2.html')).toMatch(/500 kg\b/);
    expect(fill('untp-dte-v1.html')).toMatch(/500 KGM/);
  });

  describe('a credential issued with v1 before this change', () => {
    let mock: FastifyInstance;
    let baseUrl: string;
    beforeEach(async () => {
      mock = buildMockRi();
      baseUrl = await mock.listen({ port: 0, host: '127.0.0.1' });
    });
    afterEach(async () => {
      await mock.close();
    });

    it('still verifies, and keeps naming its v1 template, which still renders it', async () => {
      const { prisma } = makePrismaStub();
      const riClient = createRiClient({ baseUrl, auth: { mode: 'header', tenantId: user.id } });
      // The DPP as #52 issued it: the same kind, signing with v1.
      const before: CredentialKind = { ...DPP_KIND, templatePath: DPP_V1_TEMPLATE_URL_PATH, templateDigest: DPP_V1_TEMPLATE_DIGEST, templateName: 'Pyx DPP v1' };
      const { issuedCredential } = await issueCredential({
        prisma, riClient, user, appPublicUrl: APP_URL, config, kind: before, credentialName: 'Old passport', subject: dppSubject(),
      });

      const verified = await loadAndVerifyCredential(prisma, 'dpp', issuedCredential.id, APP_URL, riClient);
      expect(verified?.kind).toBe(DPP_KIND);
      expect(verified?.trust).toEqual({ status: 'verified', label: 'Signature verified' });
      expect(verified?.renderMethod).toMatchObject({ url: `${APP_URL}${DPP_V1_TEMPLATE_URL_PATH}`, digestMultibase: DPP_V1_TEMPLATE_DIGEST });
      // That v1 file is still here, byte for byte, and still draws the credential.
      const { bytes, digest } = templateDigest('untp-dpp-v1.html');
      expect(digest).toBe(verified?.renderMethod.digestMultibase);
      expect(Handlebars.compile(bytes.toString('utf8'))(verified!.claims)).toContain('Merino wool yarn');
    });
  });

  it('signs a DFR exactly as #52 (96a050f) does', () => {
    // Recorded from #52's own build at 96a050f, before this change.
    const sha = (value: unknown) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
    const payload = buildDfrPayload({
      issuerDid: 'did:web:app.example.com:users:member1',
      issuerName: 'Example Wool Mill Pty Ltd',
      appPublicUrl: 'https://app.example.com',
      issuedAt: new Date('2026-12-18T00:00:00.000Z'),
      credentialId: '00000000-0000-4000-8000-000000000001',
      input: {
        credentialName: 'Example mill record',
        facility: {
          id: 'https://app.example.com/facilities/1',
          name: 'Example Wool Mill',
          countryOfOperationCode: 'AU',
          functions: [{ code: 'C13', name: 'Manufacture of textiles', schemeId: 'https://unstats.un.org/isic', schemeName: 'ISIC' }],
          address: { streetAddress: '1 Example Road', postalCode: '4000', addressLocality: 'Brisbane', addressRegion: 'QLD', addressCountryCode: 'AU' },
        },
        materials: [],
        externalCredentials: [],
      } as never,
    });
    expect(sha(payload)).toBe('3abfa8997f5572b18978332b75c22dfb9ea4d01fa0a3dcd753ea59b1867cd6b6');
    expect(JSON.stringify({ ...DFR_KIND, schema: sha(DFR_KIND.schema) })).toBe(
      '{"key":"dfr","credentialType":"DigitalFacilityRecord","version":"0.7.0","title":"Digital Facility Record","schema":"50757febd63ef00acf5f0ea85b9e8b861da9be1b4ca2ecded9093185adc5028d","templatePath":"/.well-known/render-templates/dfr-v2.html","templateDigest":"zQmTXERWMejJBywpTgnPPqm37HSfdF3Ks5QNj4rk7EfHhVC","templateName":"Pyx DFR v2"}',
    );
    expect(JSON.stringify(renderMethodFor(DFR_KIND, 'https://app.example.com'))).toBe(
      '{"type":["RenderTemplate2024"],"name":"Pyx DFR v2","url":"https://app.example.com/.well-known/render-templates/dfr-v2.html","digestMultibase":"zQmTXERWMejJBywpTgnPPqm37HSfdF3Ks5QNj4rk7EfHhVC","mediaType":"text/html"}',
    );
    expect(sha256('dfr-v1.html')).toBe('6c9b88e9c8e4ca191030f2b283a0fd40d18bbbd0d3c5a35f40e347e6d142bc43');
    expect(sha256('dfr-v2.html')).toBe('4d005cefee10881e3a78c68441aa6eb7ef278f0f3225f8399dcdc58cdb7c8803');
  });
});
