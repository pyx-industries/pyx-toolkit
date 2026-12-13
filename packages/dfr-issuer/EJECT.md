# EJECT — @pyx-industries/dfr-issuer

**Feature class**: Issuer (per [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture) §2)
**1-line summary**: Issues UNTP Digital Facility Records (DFRs) on behalf of signed-in community members via a user-held `did:web`, delegated to a UNTP Reference Implementation that holds the keys.

> **Status (2026-12-10) — pre-first-dogfood-test (EJM §4 named state)**: This package is scaffolded; the implementation extracts from `pyx-community-ta-dash` (closed) during Phase-1.5 per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md). This document is a placeholder; the authoritative pre-extraction content lives at `pyx-community-ta-dash/docs/eject/dfr.md` and will migrate here when Group 3 of the compliance plan completes. First dogfood eject-test scheduled for end of Phase 1.5.

> **Packaging level today**: closed, no eject path (source in `pyx-community-ta-dash` which is closed-source).
>
> **Target packaging level**: isolated package (`@pyx-industries/dfr-issuer`, this location). First `0.1.0` publish unblocks the paused DFR feature-branch merge in ta-dash.

See the current pre-extraction eject document in the companion repo for the full content shape (status header, eject patterns, env-var reference, code boundary, dependency contract, user-held data export, RI tenant provisioning, past-data durability policy, known hard limits, eject-test record, operational-support variations). All 11 EJM §4 required sections will land here on Group 3 completion.

## Cross-references

- [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture) — methodology this document instantiates
- [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) — the extraction plan
- `pyx-community-ta-dash/docs/eject/dfr.md` — authoritative pre-extraction content (migrates here on extraction)
- [pyx-industries/pyx-trust-architecture#40](https://github.com/pyx-industries/pyx-trust-architecture/pull/40) — EJM methodology PR
- [pyx-industries/pyx-community-ta-dash#16](https://github.com/pyx-industries/pyx-community-ta-dash/pull/16) — ADR-002 PR
