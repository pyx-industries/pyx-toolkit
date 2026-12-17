# Publishing `@pyx-industries/*` packages

Who runs this: **a maintainer with npm publish rights to the `@pyx-industries` scope and 2FA enabled.** Not Claude; not CI (yet). Each `npm publish` is a non-reversible shared-state action and must be explicitly initiated.

## Gate before any `npm publish`

Per [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) D7 step 9, publishing initial 0.x releases requires:

1. **Internal senior-architect review complete.** This is the review of the arch PR (`pyx-trust-architecture#40`) and the ta-dash implementation PR (`pyx-community-ta-dash#16`) — both merged to their respective `main` branches.
2. **CI green on `main`.** `npm run build` + `npm run typecheck` + `npm run demo` (from `apps/example-issuer`) all pass.
3. **E-2 domain-literal grep clean.** No `community.pyx.io` string literals outside `apps/example-issuer/.env.example` README examples. CI enforces this.
4. **Credentials rotated** for anything that leaked during development (notably: Zitadel admin PATs that were surfaced in dev logs).

## Mechanics

```bash
# From repo root, with a clean working tree on main:

# 1. Consume the pending changeset and bump versions
npx changeset version

# 2. Review the generated CHANGELOG.md diffs, commit
git add . && git commit -m "release: @pyx-industries/* 0.1.0 initial"

# 3. Build everything
npm run build

# 4. Publish — changesets handles scope + access=public from .changeset/config.json
npx changeset publish

# 5. Push tags
git push origin main --follow-tags
```

`.changeset/config.json` has `"access": "public"` and `"ignore": ["example-issuer", "example-form"]`, so the example apps won't be published.

## Verifying the publish

```bash
npm view @pyx-industries/core
npm view @pyx-industries/ri-client
npm view @pyx-industries/ri-mock
npm view @pyx-industries/dfr-issuer
```

Each should show version `0.1.0`, `license: Apache-2.0`, and the `main` / `types` entry points pointing at `dist/`.

## After first publish — swap `file:` deps in `pyx-community-ta-dash`

Today `pyx-community-ta-dash/apps/api/package.json` consumes the packages via `file:../../../../pyx-toolkit/packages/*`. Once published, swap those for `^0.1.0` version ranges and run `npm update` inside ta-dash.
