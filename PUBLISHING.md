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

# 0. See which versions the pending changesets will produce.
#    If they are not the ones you want, stop here (see "Which versions to expect").
npx changeset status --verbose

# 1. Consume the pending changesets and bump versions
npx changeset version

# 2. Review the version and CHANGELOG.md diffs, commit
git add . && git commit -m "release: version @pyx-industries/* packages"

# 3. Build everything
npm run build

# 4. Publish — changesets handles scope + access=public from .changeset/config.json
npx changeset publish

# 5. Push tags
git push origin main --follow-tags
```

`.changeset/config.json` has `"access": "public"` and `"ignore": ["example-issuer", "example-form"]`, so the example apps won't be published.

### Which versions to expect

The first release is not necessarily `0.1.0`. `changeset version` starts from the version in each `package.json` and applies every changeset in `.changeset/`. Step 0 lists the result, and that is what gets published. For example, with the changesets on main at 1f3835e it gives:

| Package | Before | After `changeset version` |
|---|---|---|
| @pyx-industries/core | 0.1.0 | 0.1.1 |
| @pyx-industries/ri-client | 0.1.0 | 0.2.0 |
| @pyx-industries/ri-mock | 0.1.0 | 0.2.0 |
| @pyx-industries/dfr-issuer | 0.1.0 | 1.0.0 |

dfr-issuer goes to 1.0.0 because `@pyx-industries/ri-client` is one of its peer dependencies: by default changesets gives a package a major bump when one of its peers gets a minor or major one. If the versions step 0 shows are not the ones you want, stop and sort that out before step 1.

## Verifying the publish

```bash
npm view @pyx-industries/core
npm view @pyx-industries/ri-client
npm view @pyx-industries/ri-mock
npm view @pyx-industries/dfr-issuer
```

Each should show the version in that package's `package.json` as committed in step 2 (the one step 0 listed), `license: Apache-2.0`, and the `main` / `types` entry points pointing at `dist/`.

## After first publish — swap `file:` deps in `pyx-community-ta-dash`

Today `pyx-community-ta-dash/apps/api/package.json` consumes the packages via `file:../../../../pyx-toolkit/packages/*`. Once published, swap each one for a caret range on the version that was published (for example `^0.2.0` if ri-client went out as 0.2.0; on 0.x a caret range only matches the same minor version, so `^0.1.0` would not install 0.2.0) and run `npm update` inside ta-dash.
