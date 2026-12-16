# Eject Guide — `@pyx-industries/*` deployment-feature packages

Welcome. This guide is for anyone who wants to run a Pyx-built UNTP deployment feature **on their own infrastructure**, with no ongoing dependency on Pyx. If you're here, you've probably hit one of:

- You want your own DFR issuer (DCR, DPP, DCC, DIA, DTE, etc.), running under your own domain, against your own UNTP Reference Implementation.
- You're evaluating whether adopting `@pyx-industries/*` packages creates lock-in (it doesn't — this document is how we prove it).
- You're a customer-CAP operator standing up your own UNTP stack and want the Pyx-provided components without being a Pyx customer.
- You're a security auditor confirming the eject promise is real (not nominal).

**TL;DR**: install the `@pyx-industries/*` packages, compose the Prisma schema, write your routes around the package functions, configure env, and point it at your own RI. The packages are not on npm yet, so install them from packed tarballs. The steps are below, and per-feature `EJECT.md` files carry the specifics.

## What's ejectable

Every `@pyx-industries/*` deployment-feature package is ejectable. Features belong to one of four classes defined in [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture) §2:

| Class | Packages | Typical eject shape |
|---|---|---|
| **Issuer** | `@pyx-industries/dfr-issuer`, future `@pyx-industries/dcr-issuer`, `@pyx-industries/dpp-issuer`, `@pyx-industries/dcc-issuer`, `@pyx-industries/dia-issuer`, `@pyx-industries/dte-issuer`, Pyx extensions | Own RI tenant, own DID host, own signing keys (subject to the CUG-eject upstream work — see §Known Limits per package) |
| **Streamer / Aggregator** | Future `@pyx-industries/idr-streamer`, `@pyx-industries/credential-graph` | Reconfigure watch sources; swap API keys; re-point feed URLs |
| **Verifier** | Future `@pyx-industries/verifier` (+ optional `@pyx-industries/verifier-server` wrapper) | Run the verification library against your own RI / trust anchors; browser-compatible by default |
| **Authoring** | Future `@pyx-industries/cvc-authoring`, `@pyx-industries/extension-authoring` | Host your own canonical artefact at your own namespace; register pointer in the UN/CEFACT `cap`/`cvc` register |

**What's NOT ejectable from this toolkit**: Pyx-community collaboration surfaces (water cooler, Spaces, messaging v1, member profiles, Trust Architect Workbench). Those live in Pyx's own community application (closed source) and have a different eject path: operator-eject / white-labelling, governed by [ARC-001-ROAD-v1.0](https://github.com/pyx-industries/pyx-trust-architecture) M13. If you want to run your own community platform for your own community, ROAD M13 is your conversation, not this guide.

## Prerequisites

Before ejecting any `@pyx-industries/*` feature, you'll need:

1. **A UNTP Reference Implementation** you operate yourself. Source: [UNICC / UN/CEFACT `tests-untp`](https://github.com/uncefact/tests-untp). Pyx operates an instance at `ri.community.pyx.io` for its own community; you operate yours wherever you want.
2. **An OIDC provider** for member authentication (your own Zitadel, Keycloak, Auth0 or similar). `@pyx-industries/ri-client`'s built-in machine login defaults to Zitadel. For Keycloak, set `RiConfig.oidcIssuer` to the realm URL, `oidcTokenEndpoint` to `<realm URL>/protocol/openid-connect/token` and `oidcScopes` to `[]` to omit scope. Supply a list of strings if your provider requires scopes. See the [example settings](../../apps/example-issuer/README.md#ejecting-to-a-real-ri).
3. **A domain you control** for the `did:web` host (if you're ejecting an Issuer-class feature).
4. **Postgres** for the consuming application's state. (Each `@pyx-industries/*` feature ships a Prisma schema fragment; `@pyx-industries/core`'s compose-schema CLI merges them.)
5. **Node.js 22+**.

## The three eject patterns

For any single `@pyx-industries/*` Issuer-class feature:

| Pattern | What you run | What Pyx continues to run | Difficulty |
|---|---|---|---|
| **BYO DID** (Pyx commercial tier primitive) | Just your own DID host — `did:web:yours.com` | Pyx RI (keys, issuance, library) | Lowest. Config change. |
| **Partial — own stack with Pyx's packages** | Your own RI, DID host, Fastify + React app; `@pyx-industries/*` installed locally | Nothing new; past library records continue to live on Pyx's RI subject to the durability policy | Medium. The realistic path today for anyone who wants real sovereignty. |
| **Full eject** | Own everything; past credentials migrated to your RI | Nothing, eventually | High. Blocked today by upstream RI limitations — see per-package `EJECT.md` §Known Limits. |

Most people want **Partial**. It gives you sovereignty over new issuance + verification without the complexity of migrating past credentials (which has upstream unknowns around key export).

## How to eject — the shape

Every Issuer-class package follows this shape:

```bash
# 1. Install into your own Node app. The packages are not on npm yet: in this repo run
#    `npm install && npm run build`, then `npm pack` in each package, and install the tarballs.
npm install ./pyx-industries-core-0.1.0.tgz ./pyx-industries-ri-client-0.1.0.tgz ./pyx-industries-<feature>-0.1.0.tgz
npm install prisma@7 @prisma/client@7 @prisma/config@7 tsx   # plus the Prisma driver adapter for your database

# 2. Configure env. Start from apps/example-issuer/.env.example.
# edit: RI_BASE_URL, RI_OIDC_*, DFR_DID_HOST / <feature>_*, etc.

# 3. Compose Prisma schema (the compose step)
npx pyx-compose-schema --out prisma/schema

# 4. Copy prisma.config.ts and prisma/schema/00-datasource.prisma from apps/example-issuer, and set
#    your own database in both. Then create the tables. The packages ship schema fragments, not migrations.
npx prisma generate --schema=prisma/schema
npx prisma db push --schema=prisma/schema

# 5. Write your routes around the package functions. For the DFR issuer: ensureCommunityDid,
#    issueDfr, loadAndVerifyDfr and buildDidDocument. Start from apps/example-issuer/src/server.ts.

# 6. Start your app
npx tsx src/server.ts
```

That's the full eject for everything except moving signing keys (Issuer-class Full Eject pattern). Past credentials can be registered in your own RI's library with `POST /api/v1/library`; see the per-feature `EJECT.md`. For a worked example, see [`apps/example-issuer`](../../apps/example-issuer) in this repo: `npm run demo` runs it end to end against `@pyx-industries/ri-mock`. To use a real RI, set `RI_BASE_URL` and `RI_OIDC_*` to point at it.

## Per-feature guides

Start with the `EJECT.md` inside the package you're ejecting:

- [`@pyx-industries/dfr-issuer/EJECT.md`](../../packages/dfr-issuer/EJECT.md) — Digital Facility Record issuer (first Issuer-class instance)

More as they ship.

## Support

See [ARC-001-PCM-v1.0 §3.2.1](https://github.com/pyx-industries/pyx-trust-architecture) for the full tier-support commitments. Short version:

- **Free tier (self-service)** — you're reading it. Docs-only. Community forum for questions.
- **BYO DID tier** — docs + best-effort email support from Pyx ops.
- **Basic / Standard tier** — SLA-bound support ticket; hands-off migration support available on request.
- **Enterprise tier** — hands-on migration service; dedicated success manager.

All tiers get the same code (BC-3 eject-compatibility invariant). What differs is the ops support you get when things break.

## Prisma strategy

Every `@pyx-industries/*` feature package owns its own Prisma schema fragment (`packages/<feature>/prisma/<name>.prisma`). The consumer app assembles these fragments into its own `prisma/schema/` folder via `@pyx-industries/core`'s `compose-schema` CLI. This uses Prisma 6.x's built-in multi-file schema support (formerly `prismaSchemaFolder` preview feature, now default behaviour).

Validated against the Prisma spike in `/tmp/pyx-prisma-spike/` on 2026-12-10 — see the spike report for the evidence.

## Didn't find what you need?

- **File an issue** against this repo if the docs are wrong, confusing, or incomplete.
- **Email `security@pyx.io`** for anything security-sensitive.
- **Join the Pyx Community forum** (free tier support) — link on https://pyx.io.

## Licensing + attribution

Everything in this repo is Apache-2.0. You can fork it, deploy it, modify it, re-license your forks (subject to Apache-2.0 notice requirements). You do NOT need Pyx's permission to run this code — the whole point is that you don't.
