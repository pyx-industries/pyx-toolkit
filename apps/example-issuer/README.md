# example-issuer

Minimal reference consumer of `@pyx-industries/*` packages. **This app IS the EJM §5 dogfood eject-test target** per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) D7 step 7.

## The promise

A stranger clones this repo and has a working UNTP DFR issuer running in under 30 seconds. Zero Pyx involvement. Zero infrastructure beyond Node.js.

## Quick demo (30 seconds, end-to-end)

```bash
git clone https://github.com/pyx-industries/pyx-toolkit
cd pyx-toolkit
npm install
npm run build                    # builds the packages in the order they need each other
cd apps/example-issuer
npm run demo
```

Watch it: boot the mock RI → push a Prisma schema to SQLite → boot the example-issuer → POST a DFR → GET it back verified → tear down. If this runs green on your machine, **ejection works**.

## What it demonstrates

- `@pyx-industries/ri-mock` as a dev-time stand-in for a real UNTP Reference Implementation
- `@pyx-industries/ri-client` talking to the RI (header-auth; swap to bearer-mode OIDC M2M for prod)
- `@pyx-industries/dfr-issuer`'s `ensureCommunityDid` + `issueDfr` + `loadAndVerifyDfr` end-to-end
- `@pyx-industries/core`'s `pyx-compose-schema` CLI composing Prisma fragments from installed `@pyx-industries/*` packages
- Prisma 7 multi-file schema via SQLite (zero infra)

## The architecture in one diagram

```
curl POST /credentials/dfr
     ↓
example-issuer (this app)
  Fastify route → issueDfr (@pyx-industries/dfr-issuer)
                   ├─ ensureCommunityDid (@pyx-industries/dfr-issuer)
                   │    └─ RiClient.listDids / createManagedDid (@pyx-industries/ri-client)
                   │         └─ HTTP → @pyx-industries/ri-mock on :4100
                   ├─ buildDfrPayload (@pyx-industries/dfr-issuer)
                   └─ RiClient.issueCredential (@pyx-industries/ri-client)
                        └─ HTTP → @pyx-industries/ri-mock on :4100
                   ├─ RiClient.getLibraryRecord → snapshot
                   └─ Prisma: persist IssuedDfr to SQLite
     ↓
reply 201 { id, credentialId, viewUrl }
```

## Routes

| Method | Path | Purpose |
|---|---|---|
| POST | `/credentials/dfr` | Issue a DFR for the stub dev user |
| GET  | `/credentials/dfr/:id` | Verify + fetch a DFR (public, no auth) |
| GET  | `/users/:slug/did.json` | Serve the user's did:web document |

## Ejecting to a real RI

Replace the mock RI with a real `tests-untp` instance. In `.env`:

```bash
RI_BASE_URL=https://ri.yours.com
RI_AUTH_MODE=bearer
RI_OIDC_ISSUER=https://auth.ri.yours.com
RI_OIDC_CLIENT_ID=your-m2m-client
RI_OIDC_CLIENT_SECRET=***
RI_OIDC_AUDIENCE=<your-ri-zitadel-project-id>
DFR_DID_HOST=yours.com
```

For Keycloak, set `RI_OIDC_ISSUER` to the realm URL and leave `RI_OIDC_AUDIENCE` blank.
Override the token URL and scopes independently. If unset, they default to
`<issuer>/oauth/v2/token` and the three Zitadel scopes. Use space-separated
scopes such as `RI_OIDC_SCOPES="openid profile"`, or an empty value to omit scope:

```bash
RI_OIDC_ISSUER=https://auth.example.com/realms/demo
RI_OIDC_TOKEN_ENDPOINT=https://auth.example.com/realms/demo/protocol/openid-connect/token
RI_OIDC_SCOPES=
```

Export the variables in your shell, then run `npm run dev`. Everything else — the Fastify routes, the Prisma schema, the `@pyx-industries/*` imports — stays identical. That's the whole point.

## What's NOT in this demo

Deliberately simplified to keep the eject-test readable:
- **No auth.** Hardcoded dev user. Plug in OIDC in a real deployment.
- **No UI.** curl-against-JSON only. Build whatever UX fits your audience.
- **SQLite.** To use Postgres, change the provider in `prisma/schema/00-datasource.prisma`, the address in `prisma.config.ts`, and the adapter in `src/server.ts` (`@prisma/adapter-pg`). `npm run demo` then stops, because it only runs on its own SQLite file.
- **No admin surface, workbench, or community features.** Those are Pyx-community-collab scope; use `pyx-community-ta-dash` as the reference if you want that pattern.

## CI integration

The repo's CI runs `npm run demo` in `example-issuer` on every PR touching a `@pyx-industries/*` deployment-feature package. A broken demo blocks merge — making the eject promise mechanically testable, not just documented.

## License

Apache-2.0
