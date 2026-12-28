# @pyx-industries/ri-client

## 0.1.0

### Pilot overview

- Phase 1.5 DFR pilot packages extracted from `pyx-community-ta-dash` per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md).

  - `@pyx-industries/core` — shared primitives + `pyx-compose-schema` CLI that assembles Prisma fragments from installed `@pyx-industries/*` packages.
  - `@pyx-industries/ri-client` — UNTP RI (`tests-untp`) HTTP client with header-auth (dev) and Zitadel OIDC M2M bearer-auth (prod) modes.
  - `@pyx-industries/ri-mock` — Fastify in-memory UNTP RI for dev/tests; drop-in substitute for `@pyx-industries/ri-client`'s base URL.
  - `@pyx-industries/dfr-issuer` — Digital Facility Record issuer (`ensureCommunityDid`, `issueDfr`, `loadAndVerifyDfr`, `buildDidDocument`) implementing UNTP DFR v0.7.0.

  Dogfood eject-test lives in `apps/example-issuer` — see the [eject guide](https://github.com/pyx-industries/pyx-toolkit/blob/main/docs/eject/README.md).

### Package changes

- Set `requireUserToken` to reject a missing or expired member token. `ensureTenantRole` keeps the existing tenant role or uses the member's own login-server ID for a new one. Linking or unlinking another login leaves the tenant unchanged. Remove `resolveCentralSub` and `getUserIdpLinks`.
- Add a missing tenant role to an existing project grant. Only HTTP 409 counts as an existing grant.
- Allow a custom OIDC client credentials endpoint and scopes while keeping the Zitadel defaults. The error message now begins with “OIDC token request failed”. The error class remains `ZitadelTokenError`.
- After an HTTP 409, `createManagedDid` locates the existing DID by its normalised address suffix. Export `managedDidSuffix` for that lookup.
- Add `RiClient.verifyCredential` for checking credentials through the RI's public verification endpoint.
- Allow `issueCredential` to send an `idempotencyKey` on retries. The RI must support the `Idempotency-Key` header for duplicate protection.
- Build workspace packages in dependency order and include the Apache 2.0 licence text in the package.

### Internal dependencies

- Workspace peers
  - @pyx-industries/core@0.1.0
