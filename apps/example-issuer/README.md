# example-issuer

Minimal reference consumer of `@pyx/*` packages. **This app IS the EJM §5 dogfood eject-test target** per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) D7 step 7.

**Status**: 🚧 scaffold. Will be wired up during Group 4 of the Phase-1.5 compliance plan — once `@pyx/core`, `@pyx/ri-client`, and `@pyx/dfr-issuer` are extracted (Group 3), this app boots them against a fresh UNTP Reference Implementation.

## The promise

When this app is live, a user ejecting the DFR issuer will be able to:

```bash
git clone https://github.com/pyx-industries/pyx-toolkit
cd pyx-toolkit/apps/example-issuer
npm install
cp .env.example .env    # fill in your own RI_BASE_URL, OIDC config, DFR_DID_HOST
npm run dev
```

…and have a working DFR issuer running on their own domain, against their own UNTP RI, signing under their own `did:web`, with ZERO Pyx involvement.

This is what the ejectability promise MEANS operationally. The example-issuer is the test.

## CI integration

CI will run this app end-to-end against a mock RI as part of every PR touching a `@pyx/*` deployment-feature package. A broken example-issuer blocks merge.

## Not for production

This app is deliberately minimal — auth stub, no observability, no admin UI. It exists to prove the `@pyx/*` packages compose correctly, not to be deployed. Real deployments (ta-dash, customer CAPs) wire the packages into their own application shell.
