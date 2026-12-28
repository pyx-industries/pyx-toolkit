# EJECT — @pyx-industries/dfr-issuer

**Feature class**: Issuer (per [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture) §2)
**1-line summary**: Issues UNTP 0.7.0 Digital Facility Records (DFRs) on behalf of signed-in community members via a user-held `did:web`, delegated to a UNTP Reference Implementation that holds the keys.

> **Status (2026-12-15)**: version 0.1.0 is built and used by the Pyx community app. It is not on npm yet. A local eject test on 15 Dec 2026 issued a DFR on a second, independent UNTP Reference Implementation with a 0.1.0 build that includes changes still in review, and registered a past DFR in that RI's library with `POST /api/v1/library`.

> **Packaging level today**: isolated package (`@pyx-industries/dfr-issuer`, this location).

Notes:

- `@pyx-industries/ri-client`'s built-in machine login uses Zitadel's token endpoint and scopes by default. For another OIDC provider, set `oidcTokenEndpoint` and `oidcScopes` in `RiConfig`.
- The RI's verifiable credential service mints member DIDs on its own host and serves their DID documents. Issuing needs that host reachable over HTTPS.
- `issued_dfr.libraryRecord` is a snapshot of the RI library record. The signed DFR itself is at `libraryRecord.storageUri`.
- A DFR registered in another RI's library is checked against its original DID document and status list, so those need to stay online.
- The package ships functions, a Prisma schema fragment and PostgreSQL migrations. Before you use the migrations on existing tables, read the [Prisma strategy](https://github.com/pyx-industries/pyx-toolkit/blob/main/docs/eject/README.md#prisma-strategy). Consuming apps provide their own routes and UI; see `apps/example-issuer`.

The full eject document (patterns, env reference, export, durability, known limits, test record) lives at `pyx-community-ta-dash/docs/eject/dfr.md` until it moves here.

## Cross-references

- [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture) — methodology this document instantiates
- [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) — the extraction plan
- `pyx-community-ta-dash/docs/eject/dfr.md` — authoritative pre-extraction content (migrates here on extraction)
- [pyx-industries/pyx-trust-architecture#40](https://github.com/pyx-industries/pyx-trust-architecture/pull/40) — EJM methodology PR
- [pyx-industries/pyx-community-ta-dash#16](https://github.com/pyx-industries/pyx-community-ta-dash/pull/16) — ADR-002 PR
