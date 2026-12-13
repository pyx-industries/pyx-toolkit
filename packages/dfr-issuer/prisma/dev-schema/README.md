# dev-schema — @pyx-industries/dfr-issuer's internal Prisma schema

**Not shipped**. Not consumed by downstream apps. Exists only so this package can typecheck + test against Prisma-generated models.

Composition (regenerated automatically on every `npm run prisma:generate`):
- `00-datasource.prisma` — placeholder datasource + generator (static, not touched)
- `10-core.prisma` — copied from `../../../core/prisma/core.prisma` (@pyx-industries/core's UserProfile fragment)
- `20-dfr.prisma` — copied from `../dfr.prisma` (this package's own DFR fragment)

Consumer applications (ta-dash, example-issuer, customer CAPs) do NOT use this directory. They compose fragments from their own `node_modules/@pyx-industries/*/prisma/*.prisma` via `pyx-compose-schema` (shipped with @pyx-industries/core).
