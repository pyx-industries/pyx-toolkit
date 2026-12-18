#!/usr/bin/env node
/**
 * npx pyx-compose-schema [--out prisma/schema] [--with-migrations]
 * Refresh installed schema fragments. Optionally add PostgreSQL migrations
 * alongside the schema directory, keeping existing migration history intact.
 */

import { readdirSync, existsSync, mkdirSync, copyFileSync, readFileSync, constants } from 'node:fs';
import { resolve, join } from 'node:path';
import { argv, exit, cwd } from 'node:process';

interface ComposeOptions {
  outDir: string;
  nodeModulesDir: string;
  withMigrations?: boolean;
}

function findNodeModulesDir(startDir: string): string {
  // Walk up looking for node_modules/@pyx-industries — mirrors Node's resolution so
  // the CLI works whether packages are installed locally or hoisted by a
  // monorepo tool (npm workspaces, pnpm, yarn).
  let dir = startDir;
  while (true) {
    const candidate = resolve(dir, 'node_modules/@pyx-industries');
    if (existsSync(candidate)) return candidate;
    const parent = resolve(dir, '..');
    if (parent === dir) {
      // Hit the filesystem root; return cwd-relative so the "not found"
      // error message still makes sense to the user.
      return resolve(startDir, 'node_modules/@pyx-industries');
    }
    dir = parent;
  }
}

function parseArgs(args: readonly string[]): ComposeOptions {
  const outIdx = args.indexOf('--out');
  const outDir = outIdx >= 0 && args[outIdx + 1]
    ? resolve(cwd(), args[outIdx + 1] as string)
    : resolve(cwd(), 'prisma/schema');
  const nodeModulesDir = findNodeModulesDir(cwd());
  return { outDir, nodeModulesDir, withMigrations: args.includes('--with-migrations') };
}

function listPyxPackages(nodeModulesDir: string): string[] {
  if (!existsSync(nodeModulesDir)) return [];
  // Accept both directories AND symlinks — npm workspaces materialises linked
  // packages as symlinks, which `isDirectory()` returns false on. Use `statSync`
  // via `existsSync` on the prisma/ subdirectory as a cheap way to validate.
  return readdirSync(nodeModulesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() || d.isSymbolicLink())
    .map((d) => d.name);
}

function copyMigrations(opts: ComposeOptions, packages: string[]): void {
  const target = resolve(opts.outDir, '../migrations');
  const pending = new Map<string, string>();

  // Check all names before writing. Prisma uses the directory name as the migration ID.
  for (const pkg of packages) {
    const dir = join(opts.nodeModulesDir, pkg, 'prisma/migrations');
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const src = join(dir, entry.name, 'migration.sql');
      if (!entry.isDirectory() || !existsSync(src)) continue;
      const dst = join(target, entry.name, 'migration.sql');
      const existing = pending.get(entry.name) ?? (existsSync(dst) ? dst : undefined);
      if (existing) {
        if (!readFileSync(existing).equals(readFileSync(src))) {
          throw new Error(`Migration conflict: ${existing} differs from ${src}. No migrations copied.`);
        }
      } else {
        pending.set(entry.name, src);
      }
    }
  }

  for (const name of [...pending.keys()].sort()) {
    const dir = join(target, name);
    mkdirSync(dir, { recursive: true });
    copyFileSync(pending.get(name)!, join(dir, 'migration.sql'), constants.COPYFILE_EXCL);
    console.log(`Added migration: ${name}`);
  }
}

function composeSchema(opts: ComposeOptions): { composed: number; skipped: number } {
  mkdirSync(opts.outDir, { recursive: true });
  let composed = 0;
  let skipped = 0;

  const packages = listPyxPackages(opts.nodeModulesDir);
  if (packages.length === 0) {
    console.error(`No @pyx-industries/* packages found under ${opts.nodeModulesDir}`);
    console.error('Install @pyx-industries/* packages first, then re-run compose-schema.');
    return { composed, skipped };
  }

  if (opts.withMigrations) copyMigrations(opts, packages);

  for (const pkgName of packages) {
    const prismaDir = resolve(opts.nodeModulesDir, pkgName, 'prisma');
    if (!existsSync(prismaDir)) {
      skipped += 1;
      continue;
    }

    const prismaFiles = readdirSync(prismaDir).filter((f) => f.endsWith('.prisma'));
    if (prismaFiles.length === 0) {
      skipped += 1;
      continue;
    }

    for (const file of prismaFiles) {
      const src = join(prismaDir, file);
      // Prefix with package origin to avoid name collisions across fragments.
      const dst = join(opts.outDir, `_from_pyx_${pkgName}_${file}`);
      const unchanged = existsSync(dst) && readFileSync(dst).equals(readFileSync(src));
      if (!unchanged) copyFileSync(src, dst);
      composed += 1;
      console.log(`${unchanged ? 'unchanged' : 'composed'}: @pyx-industries/${pkgName} → ${dst}`);
    }
  }

  return { composed, skipped };
}

function main(): void {
  const opts = parseArgs(argv.slice(2));
  const { composed, skipped } = composeSchema(opts);
  if (composed === 0) {
    console.error('No @pyx-industries/* Prisma fragments composed.');
    exit(1);
  }
  console.log(`\nSchema composition complete: ${composed} fragment(s) composed, ${skipped} package(s) with no Prisma fragment.`);
  console.log(opts.withMigrations
    ? 'Next: review migration history before running prisma migrate deploy.'
    : `Next: run prisma generate --schema=${opts.outDir}`);
}

// bin/pyx-compose-schema.js runs main().
export { composeSchema, main, type ComposeOptions };
