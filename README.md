# pyx-toolkit

Open-source npm packages for building UN Transparency Protocol (UNTP) deployment features — the ejectable components that customer-CAP operators install to run their own UNTP infrastructure.

**License**: Apache-2.0 · **npm namespace**: `@pyx-industries/*` · **Maintainer**: [Pyx Industries](https://pyx.io)

## What's in this repo

Each UNTP deployment feature ships as its own `@pyx-industries/*` package. Consumers install only what they need. The packages follow **UNTP 0.7.0**.

| Package | Status | Purpose |
|---|---|---|
| [`@pyx-industries/core`](./packages/core) | 🚧 scaffold | Shared foundation — Fastify plugin surface, auth hooks, Prisma base + `UserProfile`, config framework. Peer-dep for every other package. |
| [`@pyx-industries/ri-client`](./packages/ri-client) | 🚧 scaffold | UNTP Reference Implementation HTTP client. Used by every Issuer feature and the Verifier class. |
| [`@pyx-industries/dfr-issuer`](./packages/dfr-issuer) | 🚧 scaffold | Digital Facility Record issuer. First worked Issuer-class package per ARC-001-EJM-v1.0. |
| [`@pyx-industries/credential-form`](./packages/credential-form) | first version, not on npm yet | React form that builds itself from a UNTP schema, for all five credential types. Try it in [`apps/example-form`](./apps/example-form). |

Future packages (per `ARC-001-ROAD-v1.0`): `@pyx-industries/dcr-issuer`, `@pyx-industries/dpp-issuer`, `@pyx-industries/dcc-issuer`, `@pyx-industries/dia-issuer`, `@pyx-industries/verifier`, `@pyx-industries/cvc-authoring`, `@pyx-industries/extension-authoring`, `@pyx-industries/idr-streamer`, `@pyx-industries/credential-graph`.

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

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Security reports: see [SECURITY.md](./SECURITY.md).

## License

Apache-2.0 — see [LICENSE](./LICENSE).
