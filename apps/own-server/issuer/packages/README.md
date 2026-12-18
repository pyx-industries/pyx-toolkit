# Where these two files come from

Both are packed (`npm pack`) from pyx-toolkit, https://github.com/pyx-industries/pyx-toolkit (Apache-2.0). They aren't on npm yet.

They were packed from a working branch (commit `e22b13e`) that isn't in this repo yet: `main` at `b81daf4` plus a setting for another login server than Zitadel, and the PostgreSQL migrations. Until that change is merged here, these two files can't be rebuilt from this repo's `main`. NOT-TRUE-YET.md lists this.

| File | Package |
|---|---|
| `pyx-industries-ri-client-0.1.0.tgz` | `@pyx-industries/ri-client`: talks to the UN's Reference Implementation |
| `pyx-industries-dfr-issuer-0.1.0.tgz` | `@pyx-industries/dfr-issuer`: makes and checks Digital Facility Records |

To make them again: `npm ci && npm run build` in the toolkit, then `npm pack -w packages/ri-client -w packages/dfr-issuer`.
Once they're on npm: change the two `file:` lines in `package.json` to a version number and remove this folder.
