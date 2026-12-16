/**
 * example-issuer — minimal reference consumer of @pyx-industries/* packages.
 *
 * Boots Fastify with three routes mirroring ta-dash's DFR issuer pattern:
 *   - POST /credentials/dfr       : issue a DFR (ensureCommunityDid → issueDfr)
 *   - GET  /credentials/dfr/:id   : verify + fetch (loadAndVerifyDfr)
 *   - GET  /users/:slug/did.json  : serve the did:web document
 *
 * No auth wired — a hardcoded dev user. Real consumers plug OIDC here.
 * Config comes from env vars validated inline; a real deployment would
 * use a zod schema or @pyx-industries/core's framework (not yet in @pyx-industries/core as of
 * 0.x, per the "graduate-to-core on second use" discipline).
 */

import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { buildRiClient } from '@pyx-industries/ri-client';
import {
  ensureCommunityDid,
  issueDfr,
  loadAndVerifyDfr,
  buildDidDocument,
  type DfrIssuerConfig,
} from '@pyx-industries/dfr-issuer';

const PORT = Number(process.env.PORT ?? '5100');
const HOST = process.env.HOST ?? '127.0.0.1';
const APP_PUBLIC_URL = process.env.APP_PUBLIC_URL ?? `http://${HOST}:${PORT}`;

const dfrConfig: DfrIssuerConfig = {
  didHost: process.env.DFR_DID_HOST ?? 'example.com',
  aliasSlugPrefix: process.env.DFR_ALIAS_SLUG_PREFIX ?? null,
};

const riConfig = {
  baseUrl: process.env.RI_BASE_URL ?? 'http://127.0.0.1:4100',
  authMode: (process.env.RI_AUTH_MODE ?? 'header') as 'header' | 'bearer',
  oidcIssuer: process.env.RI_OIDC_ISSUER ?? null,
  oidcClientId: process.env.RI_OIDC_CLIENT_ID ?? null,
  oidcClientSecret: process.env.RI_OIDC_CLIENT_SECRET ?? null,
  oidcAudience: process.env.RI_OIDC_AUDIENCE ?? null,
  oidcTokenEndpoint: process.env.RI_OIDC_TOKEN_ENDPOINT || null,
  oidcScopes: process.env.RI_OIDC_SCOPES?.split(/\s+/).filter(Boolean) ?? null,
};

// Stub auth: single dev user. Real consumers resolve via OIDC middleware.
const DEV_USER = {
  id: 'cu-demo',
  username: 'demo',
  displayName: 'Demo User',
  email: 'demo@example.com',
} as const;

async function main() {
  const app = Fastify({ logger: true });
  // Prisma 7 requires a driver adapter at construction. Real consumers choose
  // their DB — @prisma/adapter-pg for Postgres, @prisma/adapter-mysql etc.
  const adapter = new PrismaBetterSqlite3({
    url: process.env.EXAMPLE_ISSUER_DB_URL ?? 'file:./prisma/schema/dev.db',
  });
  const prisma = new PrismaClient({ adapter });

  // Seed the stub dev user. Real consumers resolve the user from OIDC and
  // upsert on first-login; this demo hardcodes one so curl works immediately.
  await prisma.userProfile.upsert({
    where: { id: DEV_USER.id },
    create: { id: DEV_USER.id, email: DEV_USER.email, username: DEV_USER.username, displayName: DEV_USER.displayName },
    update: {},
  });

  // POST /credentials/dfr — issue
  app.post<{
    Body: {
      internalName?: string;
      credentialName: string;
      facility: {
        name: string;
        description?: string;
        countryOfOperationCode: string;
      };
    };
  }>('/credentials/dfr', async (req, reply) => {
    const riClient = buildRiClient({ config: riConfig, tenantId: DEV_USER.id });
    if (!riClient) return reply.code(503).send({ error: 'ri_client_unavailable' });

    const facilityId = `${APP_PUBLIC_URL}/facilities/${crypto.randomUUID()}`;

    const facility: Parameters<typeof issueDfr>[0]['input']['facility'] = {
      id: facilityId,
      name: req.body.facility.name,
      countryOfOperationCode: req.body.facility.countryOfOperationCode,
      functions: [],
      address: {
        streetAddress: '1 Example St',
        postalCode: '00000',
        addressLocality: 'Demoville',
        addressRegion: 'Demo Region',
        addressCountryCode: req.body.facility.countryOfOperationCode,
      },
    };
    if (req.body.facility.description !== undefined) {
      facility.description = req.body.facility.description;
    }

    try {
      const result = await issueDfr({
        prisma,
        riClient,
        user: DEV_USER,
        appPublicUrl: APP_PUBLIC_URL,
        config: dfrConfig,
        input: {
          internalName: req.body.internalName ?? '',
          credentialName: req.body.credentialName,
          facility,
          materials: [],
          externalCredentials: [],
        },
      });
      return reply.code(201).send({
        id: result.issuedDfr.id,
        credentialId: result.credentialId,
        viewUrl: `${APP_PUBLIC_URL}/credentials/dfr/${result.issuedDfr.id}`,
      });
    } catch (err) {
      req.log.error({ err }, 'issueDfr failed');
      return reply.code(502).send({ error: 'issue_failed', message: (err as Error).message });
    }
  });

  // GET /credentials/dfr/:id — verify + load
  app.get<{ Params: { id: string } }>('/credentials/dfr/:id', async (req, reply) => {
    const riClient = buildRiClient({ config: riConfig, tenantId: 'public-view' });
    const verified = await loadAndVerifyDfr(prisma, req.params.id, APP_PUBLIC_URL, riClient);
    if (!verified) return reply.code(404).send({ error: 'not_found' });
    return reply.send(verified);
  });

  // GET /users/:slug/did.json — did:web document
  app.get<{ Params: { slug: string } }>('/users/:slug/did.json', async (req, reply) => {
    const row = await prisma.userDid.findFirst({
      where: { slug: req.params.slug, isActive: true, kind: 'community' },
    });
    if (!row) return reply.code(404).send({ error: 'did_doc_unavailable' });
    const doc = buildDidDocument(row);
    if (!doc) return reply.code(404).send({ error: 'did_doc_unavailable' });
    return reply.header('Content-Type', 'application/did+json').send(doc);
  });

  await app.listen({ port: PORT, host: HOST });
  app.log.info(
    `example-issuer ready — try: curl -X POST ${APP_PUBLIC_URL}/credentials/dfr -H 'Content-Type: application/json' -d '{"credentialName":"Demo DFR","facility":{"name":"Demo Facility","countryOfOperationCode":"AU"}}'`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
