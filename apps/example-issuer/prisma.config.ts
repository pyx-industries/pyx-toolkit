import { defineConfig } from '@prisma/config';

// Prisma 7 config — the `url` previously in the datasource block lives here.
// Used by the `prisma` CLI (migrate, db push); runtime PrismaClient uses the
// driver adapter in src/server.ts and ignores this file entirely.

export default defineConfig({
  schema: 'prisma/schema',
  datasource: {
    url: 'file:./prisma/schema/dev.db',
  },
});
