# @pyx-industries/dfr-issuer

UNTP **Digital Facility Record (DFR)** issuer. Per-user `did:web`, signing keys held by the UNTP Reference Implementation, library-record snapshot cached locally.

**Status**: 🚧 scaffold (Phase-1.5 pilot). First worked Issuer-class package per [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture). First `0.1.0` release unblocks the paused DFR feature-branch merge in `pyx-community-ta-dash`.

See [EJECT.md](./EJECT.md) for the per-feature eject documentation (how to self-host this package against your own UNTP RI).

## What it does

- Provisions a per-user tenant on an UNTP Reference Implementation
- Mints a managed `did:web:<your-domain>:users:<slug>` under that tenant
- Serves the user's DID document at `GET /users/<slug>/did.json`
- Issues DFR credentials via the RI (`POST /api/v1/credentials`) with `credentialType: "DigitalFacilityRecord"`
- Persists a library-record snapshot per issued DFR (`IssuedDfr` model), and asks the RI to check each credential when it's viewed
- Ships a React page (`IssueDfr.tsx`) for the authoring UX
- Issues new DFRs with display template v2 (`assets/render-templates/dfr-v2.html`), which any UNTP viewer can fill in. Serve it unchanged next to v1, at `/.well-known/render-templates/dfr-v2.html`, with `Access-Control-Allow-Origin: *`

## Installation

```bash
npm install @pyx-industries/dfr-issuer @pyx-industries/core @pyx-industries/ri-client
```

Boot (API side) — minimal example:

```ts
import Fastify from 'fastify';
import { pyxCore, pyxAuth } from '@pyx-industries/core';
import { createRiClient } from '@pyx-industries/ri-client';
import { dfrIssuer } from '@pyx-industries/dfr-issuer';

const app = Fastify();
await app.register(pyxCore, { prisma, config });
await app.register(pyxAuth, { oidc: config.oidc });
const riClient = createRiClient({
  baseUrl: process.env.RI_BASE_URL,
  auth: { mode: 'bearer', /* ... */ },
});
await app.register(dfrIssuer, { prisma, riClient });
await app.listen({ port: 8787 });
```

See the [example-issuer app](../../apps/example-issuer) for a full working reference.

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
