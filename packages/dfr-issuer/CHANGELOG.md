# @pyx-industries/dfr-issuer

## 0.1.0

### Pilot overview

- Phase 1.5 DFR pilot packages extracted from `pyx-community-ta-dash` per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md).

  - `@pyx-industries/core` — shared primitives + `pyx-compose-schema` CLI that assembles Prisma fragments from installed `@pyx-industries/*` packages.
  - `@pyx-industries/ri-client` — UNTP RI (`tests-untp`) HTTP client with header-auth (dev) and Zitadel OIDC M2M bearer-auth (prod) modes.
  - `@pyx-industries/ri-mock` — Fastify in-memory UNTP RI for dev/tests; drop-in substitute for `@pyx-industries/ri-client`'s base URL.
  - `@pyx-industries/dfr-issuer` — Digital Facility Record issuer (`ensureCommunityDid`, `issueDfr`, `loadAndVerifyDfr`, `buildDidDocument`) implementing UNTP DFR v0.7.0.

  Dogfood eject-test lives in `apps/example-issuer` — see the [eject guide](https://github.com/pyx-industries/pyx-toolkit/blob/main/docs/eject/README.md).

### Package changes

- New records use the UNTP 0.7.0 v2 display template populated from signed `claims`. Its revised notice omits issuer and DID hosting details. The exported digest has changed. Before issuing, serve the current `dfr-v2.html` unchanged at `/.well-known/render-templates/dfr-v2.html` with `Access-Control-Allow-Origin: *`.
- Existing v1 records retain their original template. Keep serving the packaged `@pyx-industries/dfr-issuer/templates/dfr-v1.html` at `DFR_V1_TEMPLATE_URL_PATH` for those records.
- On each view, `loadAndVerifyDfr` requests verification from the RI and compares the issuer and saved digest. If the RI gives no answer, the badge reads “Not checked”.
- For RI-managed DIDs, `buildDidDocument` returns `null`. The document is available at the DID's own address.
- `ensureCommunityDid` raises `DidOfAnotherMemberError` when another member already holds the DID. The README describes how to preserve member identities and records. Reserve `allowSharedDid: true` for shared-tenant development.
- Include PostgreSQL migrations for the issuer. Use `pyx-compose-schema --with-migrations` to add them to Prisma history and baseline existing tables before deploying.
- Records also open at their signed address. Migrate the nullable, unique `IssuedDfr.signedId` column (`signed_id`) and backfill older rows from each stored credential's `id`.
- Before signing, `issueDfr` saves an unfinished row with a `signedId` and no `credentialId`. Exclude unfinished rows from lists. Supply a stable `retryKey` if input changes between attempts, and use an RI that supports idempotent issuance.
- Remove the broken `@pyx-industries/dfr-issuer/routes` export. It pointed to a file that did not exist.
- Build workspace packages in dependency order and include the Apache 2.0 licence text in the package.

### Internal dependencies

- Workspace peers
  - @pyx-industries/core@0.1.0
  - @pyx-industries/ri-client@0.1.0
