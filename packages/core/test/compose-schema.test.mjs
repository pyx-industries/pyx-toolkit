import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('compose adds migrations once and refuses conflicting history', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'pyx-compose-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [
    join(import.meta.dirname, '../bin/pyx-compose-schema.js'), ...args,
  ], { cwd, encoding: 'utf8' });
  const migrations = join(cwd, 'prisma/migrations');
  function add(dir, name, sql) {
    mkdirSync(join(dir, name), { recursive: true });
    writeFileSync(join(dir, name, 'migration.sql'), sql);
  }
  for (const [pkg, name] of [['a-feature', '03_feature'], ['core', '01_core']]) {
    const dir = join(cwd, 'node_modules/@pyx-industries', pkg, 'prisma');
    add(join(dir, 'migrations'), name, pkg);
    writeFileSync(join(dir, pkg + '.prisma'), '// fixture');
  }
  // A folder without migration.sql is not a migration and is left out.
  mkdirSync(join(cwd, 'node_modules/@pyx-industries/core/prisma/migrations/stray'));

  assert.equal(run().status, 0);
  assert.ok(!existsSync(migrations));
  add(migrations, '02_app', 'app');
  const first = run('--with-migrations');
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /01_core[\s\S]*03_feature/);
  const fragment = join(cwd, 'prisma/schema/_from_pyx_core_core.prisma');
  const modified = statSync(fragment).mtimeMs;
  const files = () => readdirSync(migrations).sort().map(name => {
    const path = join(migrations, name, 'migration.sql');
    return [readFileSync(path, 'utf8'), statSync(path).mtimeMs];
  });
  const before = files();
  assert.deepEqual(before.map(([sql]) => sql), ['core', 'app', 'a-feature']);
  assert.ok(!existsSync(join(migrations, 'stray')));
  assert.equal(run('--with-migrations').status, 0);
  assert.deepEqual(files(), before);
  assert.equal(statSync(fragment).mtimeMs, modified);

  add(migrations, '03_feature', 'different');
  rmSync(join(migrations, '01_core'), { recursive: true });
  const conflict = run('--with-migrations');
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /Migration conflict: .*03_feature.*migration.sql/);
  assert.deepEqual(files().map(([sql]) => sql), ['app', 'different']);
});
