#!/usr/bin/env node
/**
 * @pyx-industries/core compose-schema — walks node_modules/@pyx-industries-industries/* and copies each
 * installed package's `prisma/*.prisma` fragment into the consumer app's
 * `prisma/schema/` folder. Prisma 6.x's built-in multi-file schema support
 * (formerly the `prismaSchemaFolder` preview feature, now default) picks
 * them up on the next `prisma generate` or `prisma migrate` call.
 *
 * Validated against the Prisma spike 2026-12-10 — see
 * https://github.com/pyx-industries/pyx-toolkit for the methodology.
 *
 * Usage:
 *   # from a consumer app (ta-dash, example-issuer, customer CAP):
 *   npx @pyx-industries/core compose-schema [--out <dir>]
 *
 * Default output directory: ./prisma/schema/
 *
 * Idempotent: re-running overwrites the per-package fragment files only;
 * other files in the schema directory (e.g. the consumer's own
 * 00-datasource.prisma) are left alone.
 */

import { readdirSync, existsSync, mkdirSync, copyFileSync, realpathSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { argv, exit, cwd } from 'node:process';

interface ComposeOptions {
  outDir: string;
  nodeModulesDir: string;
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
  return { outDir, nodeModulesDir };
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
      copyFileSync(src, dst);
      composed += 1;
      console.log(`composed: @pyx-industries/${pkgName} → ${dst}`);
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
  console.log(`Next: run \`prisma generate\` (or \`prisma migrate dev\`) with --schema=${opts.outDir}`);
}

// Only run when invoked directly as a CLI; keep importable for programmatic use.
// Use realpath on argv[1] so symlinked bins (npm's node_modules/.bin/*) match
// the fileURLToPath of import.meta.url correctly.
import { fileURLToPath } from 'node:url';
const invokedPath = argv[1] ? realpathSync(argv[1]) : '';
if (fileURLToPath(import.meta.url) === invokedPath) {
  main();
}

export { composeSchema, type ComposeOptions };
