# @pyx-industries/ri-mock

Mock UNTP Reference Implementation. In-memory state, real Ed25519/JWS signing via `jose`, no OIDC (accepts `x-tenant-id` header).

**Status**: 🚧 scaffold (Phase-1.5 pilot). Extracted from `pyx-community-ta-dash/apps/ri-mock/`.

## What it does

Mirrors the UNTP Reference Implementation (`tests-untp`) HTTP shape closely enough that a client coded against the real RI (via `@pyx-industries/ri-client`) targets the mock without branching. Primary use cases:

- **Integration testing** — `@pyx-industries/ri-client`'s own tests spin this up on an ephemeral port to exercise the end-to-end wire shape.
- **Dev loops** — run a Fastify server locally that accepts DFR issuance + DID minting without needing Zitadel or Postgres.
- **CI** — bring up the mock in `example-issuer`'s dogfood eject-test target.

**Answers like the real RI.** `test/real-ri-contract.test.ts` compares the mock's answers with answers recorded from the real RI v0.7.3 (`test/fixtures/real-ri-v0.7.3.json`), for every call `@pyx-industries/ri-client` makes: the same keys, the same kinds of value, and the same codes and type names. A library record says `DFR`, not `DigitalFacilityRecord`, as the real RI does. Issuing needs a `credentialType`, a `version` and the payload's own `issuer`, as on the real RI (`test/refusals.test.ts`). What the mock still does its own way: the `x-tenant-id` header instead of a login, a DID address made from the alias as it is, and a stored file served by the mock itself.

**NOT for production**: no persistence, no OIDC, no real tenant isolation. Use the real `tests-untp` for anything approaching production.

## Installation

```bash
npm install @pyx-industries/ri-mock
```

## Use as a library

```ts
import { buildMockRi } from '@pyx-industries/ri-mock';

const app = buildMockRi();
const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
// talk to baseUrl via your @pyx-industries/ri-client in auth-mode: 'header' with any x-tenant-id
```

## Use as a standalone server

```bash
RI_MOCK_PORT=4100 npx pyx-ri-mock
```

## Dependencies

- `fastify` `^5.2.0`
- `jose` `^5.9.6`

## License

Apache-2.0
