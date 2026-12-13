# @pyx-industries/ri-client

Thin HTTP client for the UNTP Reference Implementation (`tests-untp`).

**Status**: 🚧 scaffold. Extracted from `apps/api/src/ri/*` of `pyx-community-ta-dash` (currently on `feat/dfr-issuer` branch) during Group 3 of the Phase-1.5 extraction plan.

## What it does

- Models UNICC's UNTP Reference Implementation HTTP contract (RI v0.7.x)
- Two auth modes: `bearer` (OIDC M2M against the RI's Zitadel — production) and `header` (x-tenant-id — mock/test only)
- Operations: tenant provisioning, DID lifecycle, credential issuance, library-record retrieval
- Deliberately lean: `fetch` directly, no custom HTTP wrapper, no retry loop (add when it bites)

## Why it's its own package

Every Issuer-class deployment feature (`@pyx-industries/dfr-issuer`, future `@pyx-industries/dcr-issuer`, etc.) talks to the RI through this client. Verifier-class features (future `@pyx-industries/verifier`) use its library-record retrieval surface too. Sharing it as a package (rather than copying it into each feature) keeps the RI contract in one place and makes upstream RI version updates a single-point change.

## Peer dependency

- `@pyx-industries/core` `0.x`

## License

Apache-2.0
