# Contributing to pyx-toolkit

Thanks for considering a contribution. This repo hosts the open-source `@pyx-industries/*` deployment-feature packages for UN Transparency Protocol (UNTP) adoption — the components customer-CAP operators install to run their own UNTP infrastructure.

## Ways to contribute

- **File issues** — bugs, API inconsistencies, missing features, documentation gaps. Include the package name (`@pyx-industries/dfr-issuer`, etc.) and version in the title where relevant.
- **Propose features** — open a discussion first for anything non-trivial. For UNTP-spec-level gaps, follow the UNTP Extensions Methodology (Pyx publishes extensions via the UN/CEFACT `cap` register — see [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture) F-4 and `ARC-001-ROAD-v1.0` M12).
- **Pull requests** — see below.

## Pull request flow

1. **Start with an issue**. Before writing code, open an issue that says why the change is needed, what done looks like and how you plan to build it. For anything non-trivial, open a discussion first (see above), then an issue for the piece of work you agreed on.
2. **Fork + branch**. Name the branch `<package>/<short-description>` where `<package>` is the directory under `packages/` (or `apps/`) you're touching, e.g. `dfr-issuer/fix-did-doc-caching`. When you open the pull request, put `Closes #N` in its description, where `#N` is the issue from step 1.
3. **Changeset**. For any user-visible change, add a changeset (`npx changeset`) describing what changed at what semver level.
4. **Tests**. Every package has its own test suite. Add tests for behaviour changes.
5. **Eject-design invariants** (per [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture)):
   - **E-2**: no Pyx-domain hardcoding. Domain strings flow from config. CI will fail on `community.pyx.io` / `ri.community.pyx.io` / etc. literals outside of `*.env.example`, docs, and the single config file per package.
   - **E-3**: RI-native issuance. No parallel issuance stacks; everything goes through `@pyx-industries/ri-client`.
   - **E-5**: dependency contract. New external deps need a line in the package's README explaining why.
   - **E-7**: packaging. No new deployment-feature code starts in ta-dash or any other closed consumer — it starts here, in `packages/`.
6. **`@pyx-industries/core` additions** — every addition to `@pyx-industries/core`'s public surface must cite the consuming feature that demanded it (in the PR description AND the changeset entry). Graduate-to-core happens on *second use*, not first. See [ADR-002](https://github.com/pyx-industries/pyx-community-ta-dash/blob/main/docs/adr/002-monorepo-package-split.md) D7.

## Governance

- Package maintainers are listed in each package's `README.md`.
- Breaking-change policy: TBD (tracked as ADR-002-O7 in the ta-dash architecture repo).
- Release cadence: TBD (tracked as ADR-002-O5).

## Code of Conduct

Be kind, assume good intent, and follow UN/CEFACT working-group norms where applicable. Harassment of any kind is not tolerated.

## Security

For security issues, see [SECURITY.md](./SECURITY.md). **Do not file public issues for security vulnerabilities.**
