# pyx-toolkit

Open-source npm packages for building UN Transparency Protocol (UNTP) deployment features — the ejectable components that customer-CAP operators install to run their own UNTP infrastructure.

**License**: Apache-2.0 · **npm namespace**: `@pyx-industries/*` · **Maintainer**: [Pyx Industries](https://pyx.io)

## What's in this repo

Each UNTP deployment feature ships as its own `@pyx-industries/*` package. Consumers install only what they need. The packages follow **UNTP 0.7.0**.

| Package | Status | Purpose |
|---|---|---|
| [`@pyx-industries/core`](./packages/core) | scaffold | Shared base. Today it holds the `UserProfile` Prisma fragment and the `pyx-compose-schema` command; more moves in only when a second package needs it. Peer dependency of `ri-client` and `dfr-issuer`. |
| [`@pyx-industries/ri-client`](./packages/ri-client) | scaffold | UNTP Reference Implementation HTTP client. Used by every Issuer feature and the Verifier class. |
| [`@pyx-industries/ri-mock`](./packages/ri-mock) | scaffold | Mock Reference Implementation for tests and local demos. In-memory, real Ed25519 signing, no OIDC. |
| [`@pyx-industries/dfr-issuer`](./packages/dfr-issuer) | scaffold | Digital Facility Record and multi-type UNTP credential issuer. First worked Issuer-class package per ARC-001-EJM-v1.0. |
| [`@pyx-industries/credential-form`](./packages/credential-form) | first version, not on npm yet | React form that builds itself from a UNTP schema, for all five credential types. Try it in [`apps/example-form`](./apps/example-form). |

Future packages (per `ARC-001-ROAD-v1.0`): `@pyx-industries/dcr-issuer`, `@pyx-industries/dpp-issuer`, `@pyx-industries/dcc-issuer`, `@pyx-industries/dia-issuer`, `@pyx-industries/verifier`, `@pyx-industries/cvc-authoring`, `@pyx-industries/extension-authoring`, `@pyx-industries/idr-streamer`, `@pyx-industries/credential-graph`.

## Where things live

```
apps/
  example-issuer/   example app that uses the packages (not published)
packages/
  core/             @pyx-industries/core
  dfr-issuer/       @pyx-industries/dfr-issuer
  ri-client/        @pyx-industries/ri-client
  ri-mock/          @pyx-industries/ri-mock
docs/
  eject/            run the packages on your own infrastructure
  security/         Prisma safety-guard policy
```

**apps/**

- [`apps/example-issuer`](./apps/example-issuer): a small Fastify server (`src/server.ts`) that wires the packages together. It issues a DFR, verifies it and serves the `did:web` document. After `npm install` and `npm run build` at the repo root, `npm run demo` in `apps/example-issuer` starts it against `ri-mock` with a throwaway SQLite database (steps in its [README](./apps/example-issuer/README.md)). It is the test that a stranger can clone the repo and get a working issuer. Private, never published.
- Own server installer: see `apps/own-server` (coming in #19).

**packages/** (each one publishes as `@pyx-industries/<folder>`; source in `src/`, entry point `src/index.ts`, built to `dist/`)

- [`packages/core`](./packages/core): the shared base that `ri-client` and `dfr-issuer` build on. It holds the shared `UserProfile` Prisma model (`prisma/core.prisma`) and the `pyx-compose-schema` command (`composeSchema` in code), which copies each installed package's Prisma fragment into the app's `prisma/schema/` folder.
- [`packages/dfr-issuer`](./packages/dfr-issuer): issues and verifies UNTP Digital Facility Records (`issueDfr`, `loadAndVerifyDfr`), gives each user a `did:web` (`ensureCommunityDid`, `buildDidDocument`), and ships the render templates in `assets/`. Its self-hosting notes are in [`EJECT.md`](./packages/dfr-issuer/EJECT.md).
- [`packages/ri-client`](./packages/ri-client): the HTTP client for the UNTP Reference Implementation (`buildRiClient`), with OIDC machine login for production and a header mode for the mock.
- [`packages/ri-mock`](./packages/ri-mock): a stand-in Reference Implementation (`buildMockRi`, or the `pyx-ri-mock` command). The example app's demo runs on it, and so do the ri-client and dfr-issuer tests. It isn't meant for production.

**docs/**

- [`docs/eject/`](./docs/eject/): the self-serve guide to running any `@pyx-industries/*` feature against your own Reference Implementation, with no Pyx involvement. It covers prerequisites, the three eject patterns, the install steps, links to each package's `EJECT.md`, and how the Prisma schema is composed.
- [`docs/security/prisma-ai-guard.md`](./docs/security/prisma-ai-guard.md): project policy on Prisma's guard against destructive schema commands, and why no script here bypasses it.

Each package also has its own `README.md` and `CHANGELOG.md`. Pending release notes live in `.changeset/` and CI lives in `.github/workflows/ci.yml`.

## Who this is for

- **Customer-CAP operators** — industry bodies, trade associations, regulators, programme operators — who want to run their own UNTP infrastructure. Install the deployment-feature packages onto your own Fastify + React stack.
- **Trust architects** — use these packages when standing up new CAPs for your clients.
- **Pyx Community members** — Pyx's own community app (`community.pyx.io`) consumes these packages like any other CAP would.

## Design principles

Every deployment-feature package in this repo satisfies the **seven eject-design invariants** of [`ARC-001-EJM-v1.0`](https://github.com/pyx-industries/pyx-trust-architecture) (the Eject-Design Methodology):

- **E-1** — State locality declared
- **E-2** — No Pyx-domain hardcoding (every domain flows from config)
- **E-3** — RI-native issuance (all credentials issued via the UNTP Reference Implementation; no parallel stacks)
- **E-4** — Config-driven DID resolution
- **E-5** — Dependency contract declared
- **E-6** — Portable export
- **E-7** — Packaging matches the eject promise (isolated-package, not monolith-with-docs)

Each package ships a per-feature `EJECT.md` instantiating EJM §4's template.

## Installation

```bash
npm install @pyx-industries/core @pyx-industries/dfr-issuer @pyx-industries/ri-client
```

See the [example-issuer app](./apps/example-issuer) for a minimal reference consumer wiring these together end-to-end.

## Eject / self-host documentation

Public self-serve eject guide: [`docs/eject/`](./docs/eject/) — follow this if you want to run any `@pyx-industries/*` deployment feature against your own UNTP Reference Implementation without Pyx involvement.

## Status

This repo is in **Phase 1.5** — initial scaffolding and first-package extraction underway. DFR issuer is the pilot. Target: first `@pyx-industries/*` 0.x releases by end of Phase 1.5.

Track progress in the [GitHub project board](https://github.com/pyx-industries/pyx-toolkit) and read [`ARC-001-ROAD-v1.0`](https://github.com/pyx-industries/pyx-trust-architecture) for the full roadmap.

## How to contribute a change

1. **Start with an issue.** Say why the change is needed, what done looks like and how you plan to build it. For a larger idea, open a discussion first as CONTRIBUTING.md asks, then an issue for the piece of work you agreed on.
2. **Fork, branch and open a pull request.** Put `Closes #N` in the description so the PR links back to its issue. Add a changeset (`npx changeset`) for any user-visible change to a package.
3. **CI has to pass**: build, typecheck and tests, plus the check that no Pyx domain is hardcoded in non-test source under `packages/` or `apps/`.

The full rules (branch names, tests, the eject-design invariants, additions to `core`) are in [CONTRIBUTING.md](./CONTRIBUTING.md). Report security problems privately as described in [SECURITY.md](./SECURITY.md), not in a public issue.

## License

Apache-2.0 — see [LICENSE](./LICENSE).
