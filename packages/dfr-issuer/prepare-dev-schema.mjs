#!/usr/bin/env node
// Refresh the dev-schema composition (keeps 10-core.prisma + 20-dfr.prisma
// in sync with their authoritative sources on every prisma:generate).
// See prisma/dev-schema/README.md for context.
import { copyFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
copyFileSync(
  resolve(here, '../core/prisma/core.prisma'),
  resolve(here, 'prisma/dev-schema/10-core.prisma'),
);
copyFileSync(
  resolve(here, 'prisma/dfr.prisma'),
  resolve(here, 'prisma/dev-schema/20-dfr.prisma'),
);
console.log('dev-schema composed from @pyx-industries/core + @pyx-industries/dfr-issuer fragments');
