import { defineConfig } from '@prisma/config';

// Dev-only — drives `prisma generate` for this package's tests + typecheck.
// The schema is composed into prisma/dev-schema/ by prepare-dev-schema.mjs.
// No runtime PrismaClient instantiation uses this — the `url` would have
// pointed at a real DB if we were running migrations, which we aren't.

export default defineConfig({
  schema: 'prisma/dev-schema',
  datasource: {
    url: 'postgresql://placeholder:placeholder@localhost:5432/placeholder',
  },
});
