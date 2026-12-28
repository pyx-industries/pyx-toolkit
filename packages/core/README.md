# @pyx-industries/core

Shared foundation for every `@pyx-industries/*` deployment-feature package.

**Status**: 🚧 scaffold (Phase-1.5 pilot). First `0.1.0` release targets coincides with `@pyx-industries/dfr-issuer@0.1.0`.

## What's inside (Phase 1.5)

Intentionally minimal. Only what the DFR issuer extraction actually needed; everything else deferred until a second concrete consuming feature demands it (per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) D7 "graduate-to-core on second use" discipline).

### Ships now

- **Prisma fragment** (`prisma/core.prisma`) — the shared `UserProfile` model. Every other `@pyx-industries/*` package's Prisma fragment references `UserProfile` via `@relation`. Owned here so the relation target exists in exactly one place.
- **`compose-schema` CLI** (`npx pyx-compose-schema`) — walks `node_modules/@pyx-industries/*` and copies each installed package's `prisma/*.prisma` fragment into the consumer app's `prisma/schema/` folder. Add `--with-migrations` to copy PostgreSQL migrations into `prisma/migrations/`. With a schema folder, Prisma looks for migrations in `prisma/schema/migrations/` unless told otherwise, so set `migrations: { path: 'prisma/migrations' }` in `prisma.config.ts`. See the [eject guide](https://github.com/pyx-industries/pyx-toolkit/blob/main/docs/eject/README.md#prisma-strategy) before deploying to existing tables.

### Deferred (graduate-to-core only when a second feature needs them)

- Fastify plugin registration conventions (pattern is documented; no code enforcement yet)
- OIDC auth plumbing (consumer apps provide auth + inject `UserProfile` type)
- Shared middleware (rate-limit, logging, observability)
- Config framework (each feature package takes config via parameter injection; see `@pyx-industries/ri-client`'s `RiConfig` interface as the worked example)
- Tenant isolation primitives, white-label config

Every graduation into `@pyx-industries/core` must cite the consuming feature in its PR description (see [CONTRIBUTING.md](../../CONTRIBUTING.md)).

## Usage

In a consumer app that installs `@pyx-industries/*` deployment-feature packages:

```jsonc
// package.json
{
  "scripts": {
    "postinstall": "pyx-compose-schema",
    "generate": "pyx-compose-schema && prisma generate --schema=prisma/schema"
  },
  "devDependencies": {
    "@pyx-industries/core": "^0.1.0"
  }
}
```

Your `prisma/schema/00-datasource.prisma` owns the datasource + generator config; `pyx-compose-schema` populates the rest of `prisma/schema/` from `node_modules/@pyx-industries/*/prisma/*.prisma`. Prisma generate against the folder as usual.

## Peer dependencies

- `@prisma/client` `^6.19.0`
- `fastify` `^5.0.0` (optional; only needed if the consumer registers Fastify plugins from other `@pyx-industries/*` packages)

## License

Apache-2.0


## Peer dependencies

- `@prisma/client` `^6.19.0`
- `fastify` `^5.0.0`

## License

Apache-2.0
