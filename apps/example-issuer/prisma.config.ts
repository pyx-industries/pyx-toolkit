import { defineConfig } from '@prisma/config';

// Prisma 7 config — the `url` previously in the datasource block lives here.
// Used by the `prisma` CLI (migrate, db push); runtime PrismaClient uses the
// driver adapter in src/server.ts and ignores this file entirely.
// demo.sh sets EXAMPLE_ISSUER_DB_URL to use its own demo.db.

export default defineConfig({
  schema: 'prisma/schema',
  datasource: {
    url: process.env.EXAMPLE_ISSUER_DB_URL ?? 'file:./prisma/schema/dev.db',
  },
});
