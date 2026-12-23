# @pyx-industries/core

## 0.1.0

### Pilot overview

- Phase 1.5 DFR pilot packages extracted from `pyx-community-ta-dash` per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md).

  - `@pyx-industries/core` — shared primitives + `pyx-compose-schema` CLI that assembles Prisma fragments from installed `@pyx-industries/*` packages.
  - `@pyx-industries/ri-client` — UNTP RI (`tests-untp`) HTTP client with header-auth (dev) and Zitadel OIDC M2M bearer-auth (prod) modes.
  - `@pyx-industries/ri-mock` — Fastify in-memory UNTP RI for dev/tests; drop-in substitute for `@pyx-industries/ri-client`'s base URL.
  - `@pyx-industries/dfr-issuer` — Digital Facility Record issuer (`ensureCommunityDid`, `issueDfr`, `loadAndVerifyDfr`, `buildDidDocument`) implementing UNTP DFR v0.7.0.

  Dogfood eject-test lives in `apps/example-issuer` — see the [eject guide](https://github.com/pyx-industries/pyx-toolkit/blob/main/docs/eject/README.md).

### Package changes

- The package description now covers the `UserProfile` Prisma fragment and the `pyx-compose-schema` CLI. The CLI leaves unchanged fragments in place.
- Include the PostgreSQL migration for `UserProfile`. Use `pyx-compose-schema --with-migrations` to add package migrations to the application's Prisma history. Baseline existing tables before deploying.
- Build workspace packages in dependency order and include the Apache 2.0 licence text in the package.
