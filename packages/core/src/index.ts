/**
 * @pyx-industries/core — shared foundation for @pyx-industries/* UNTP deployment-feature packages.
 *
 * Phase-1.5 surface (minimum viable for the DFR extraction pilot; expand
 * only when a second concrete consuming feature demands it, per
 * ADR-002 D7 "graduate-to-core on second use"):
 *
 *   - UserProfile Prisma fragment at `./prisma/core.prisma` — the shared
 *     root user model every other @pyx-industries/* package's fragment references
 *     via @relation. Consumers compose this + feature fragments into their
 *     own Prisma schema folder via `composeSchema` (below).
 *   - composeSchema CLI (`npx @pyx-industries/core compose-schema`) — walks
 *     node_modules/@pyx-industries/* and copies each installed package's Prisma
 *     fragment into the consumer app's prisma/schema/ folder. Prisma 6.x's
 *     built-in multi-file schema support picks them up.
 *
 * NOT YET IN CORE (deferred per no-premature-abstraction discipline):
 *   - Fastify plugin registration conventions (documented in README; the
 *     pattern is `app.register(featurePlugin, { prisma, riClient, ... })`)
 *   - OIDC auth plumbing (consumer apps provide auth + inject User type)
 *   - Shared middleware (rate-limit, logging, observability)
 *   - Tenant isolation primitives, white-label config
 *
 * These graduate into @pyx-industries/core when a second @pyx-industries/* feature concretely
 * needs them — not before.
 */

export { composeSchema, type ComposeOptions } from './compose-schema.js';

