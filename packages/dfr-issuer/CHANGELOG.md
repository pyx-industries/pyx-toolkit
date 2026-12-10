# @pyx/dfr-issuer

## 0.1.0

### Minor Changes

- Initial 0.1.0 release — Phase 1.5 DFR pilot packages extracted from `pyx-community-ta-dash` per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md).

  - `@pyx/core` — shared primitives + `pyx-compose-schema` CLI that assembles Prisma fragments from installed `@pyx/*` packages.
  - `@pyx/ri-client` — UNTP RI (`tests-untp`) HTTP client with header-auth (dev) and Zitadel OIDC M2M bearer-auth (prod) modes.
  - `@pyx/ri-mock` — Fastify in-memory UNTP RI for dev/tests; drop-in substitute for `@pyx/ri-client`'s base URL.
  - `@pyx/dfr-issuer` — Digital Facility Record issuer (`ensureCommunityDid`, `issueDfr`, `loadAndVerifyDfr`, `buildDidDocument`) implementing UNTP DFR v0.6.0.

  Dogfood eject-test lives in `apps/example-issuer` — see the [eject guide](https://github.com/pyx-industries/pyx-toolkit/blob/main/docs/eject/README.md).

### Patch Changes

- Updated dependencies
  - @pyx/core@0.1.0
  - @pyx/ri-client@0.1.0
