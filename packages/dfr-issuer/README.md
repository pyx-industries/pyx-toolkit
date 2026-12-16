# @pyx-industries/dfr-issuer

UNTP **Digital Facility Record (DFR)** issuer, for **UNTP 0.7.0**. Per-user `did:web`, signing keys held by the UNTP Reference Implementation, library-record snapshot cached locally.

**Status**: 🚧 scaffold (Phase-1.5 pilot). First worked Issuer-class package per [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture). First `0.1.0` release unblocks the paused DFR feature-branch merge in `pyx-community-ta-dash`.

See [EJECT.md](./EJECT.md) for the per-feature eject documentation (how to self-host this package against your own UNTP RI).

## What it does

- Provisions a per-user tenant on an UNTP Reference Implementation
- Mints a managed `did:web:<your-domain>:users:<slug>` under that tenant
- Builds the user's DID document, for your app to serve at `GET /users/<slug>/did.json`
- Issues DFR credentials via the RI (`POST /api/v1/credentials`) with `credentialType: "DigitalFacilityRecord"`
- Persists a library-record snapshot per issued DFR (`IssuedDfr` model), and asks the RI to check each credential when it's viewed
- Ships a React page (`IssueDfr.tsx`) for the authoring UX
- Issues new DFRs with display template v2 (`assets/render-templates/dfr-v2.html`), which any UNTP viewer can fill in. Serve it unchanged next to v1, at `/.well-known/render-templates/dfr-v2.html`, with `Access-Control-Allow-Origin: *`

## Installation

```bash
npm install @pyx-industries/dfr-issuer @pyx-industries/core @pyx-industries/ri-client
```

The package has no ready-made routes. Your app adds its own and calls `issueDfr`, `loadAndVerifyDfr` and `buildDidDocument` from them.

See the [example-issuer app](../../apps/example-issuer) for all three routes, working.

## Display template

Every DFR links to the display template it was issued with, under `<your site>/.well-known/render-templates/`, with a digest of the file. The package includes the templates (`@pyx-industries/dfr-issuer/templates/*`), and your app needs to serve each one unchanged at that address, with `Access-Control-Allow-Origin: *` so other UNTP viewers can load it. For template v1:

```ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DFR_V1_TEMPLATE_URL_PATH } from '@pyx-industries/dfr-issuer';

const template = readFileSync(fileURLToPath(import.meta.resolve('@pyx-industries/dfr-issuer/templates/dfr-v1.html')));
app.get(DFR_V1_TEMPLATE_URL_PATH, (_req, reply) => reply.type('text/html; charset=utf-8').send(template));
```

## Env vars

| Variable | Default | Purpose |
|---|---|---|
| `DFR_ISSUER_ENABLED` | `false` | Gate flag — set to `true` after your own security review |
| `DFR_DID_HOST` | (none; required) | `did:web:<DFR_DID_HOST>:users:<slug>` — your DID host |
| `DFR_ALIAS_SLUG_PREFIX` | (empty) | Non-prod prefix for minted aliases (dev/staging only) |

Plus the usual `@pyx-industries/ri-client` env surface (`RI_BASE_URL`, `RI_AUTH_MODE`, `RI_OIDC_*`) and `@pyx-industries/core` config.

## Prisma fragment

Owns two models — `UserDid` (DID registry per user, cached public key JWK) and `IssuedDfr` (per-DFR library-record snapshot). The fragment lives at `prisma/dfr.prisma` and is composed into consumer apps' Prisma schema via `@pyx-industries/core`'s compose-schema CLI.

## Eject / self-host

See [EJECT.md](./EJECT.md). Current packaging level: 🚧 pre-first-release (scaffold). Target packaging level: isolated package.

## License

Apache-2.0
