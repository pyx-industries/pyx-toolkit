# @pyx/core

Shared foundation for every `@pyx/*` deployment-feature package.

**Status**: 🚧 scaffold (Phase-1.5 pilot). First `0.1.0` release targets coincides with `@pyx/dfr-issuer@0.1.0`.

## What's inside

The intentionally minimal surface required by the DFR issuer extraction. Expands on a *graduate-to-core on second use* discipline (per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) D7). Every addition must cite a consuming feature.

Planned Phase-1.5 surface:

- **Fastify plugin registration conventions** — the `register(plugin, deps)` shape every `@pyx/*` feature exports.
- **Auth hook interface** — `pyxAuth` plugin wiring OIDC middleware; resolves to a shared `UserProfile` shape that feature packages depend on.
- **Prisma base** — the `UserProfile` model fragment (`prisma/core.prisma`) that lives in this package; the `composeSchema` build helper that assembles consumer-app Prisma schemas from installed `@pyx/*` fragments.
- **Config framework** — Zod-schema composition for env-var validation; consumer app merges each package's schema into its own config.
- **Shared middleware** — rate-limit backstop, logging conventions, error handlers.

## Prisma fragment

`@pyx/core` owns the `UserProfile` model (`prisma/core.prisma`). Consuming applications compose this fragment with other `@pyx/*` feature fragments via the `compose-schema` CLI shipped with this package.

See the [Prisma multi-file schema spike report](https://github.com/pyx-industries/pyx-toolkit/blob/main/docs/eject/README.md#prisma-strategy) for the composition model.

## Peer dependencies

- `@prisma/client` `^6.19.0`
- `fastify` `^5.0.0`

## License

Apache-2.0
