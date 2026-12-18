// The database: one SQLite file, through Node's own driver, so there's no package to compile for each kind of chip.
// `prisma` below has the same shape as the Prisma calls the toolkit's DFR issuer makes, and no more than those.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

const TABLES = `
CREATE TABLE IF NOT EXISTS user_did (
  id TEXT PRIMARY KEY, userId TEXT NOT NULL, kind TEXT NOT NULL, did TEXT NOT NULL, slug TEXT, riTenantId TEXT NOT NULL,
  publicKeyJwk TEXT, isActive INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL, rotatedAt TEXT);
CREATE TABLE IF NOT EXISTS issued_dfr (
  id TEXT PRIMARY KEY, userDidId TEXT NOT NULL REFERENCES user_did(id), credentialId TEXT UNIQUE, signedId TEXT UNIQUE, libraryRecord TEXT NOT NULL,
  internalName TEXT, credentialName TEXT, facilityName TEXT NOT NULL, facilityDesc TEXT, createdAt TEXT NOT NULL, revokedAt TEXT);
CREATE TABLE IF NOT EXISTS organisation (one INTEGER PRIMARY KEY CHECK (one = 1), name TEXT NOT NULL, slug TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS press (key TEXT PRIMARY KEY, credentialId TEXT NOT NULL, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS brought (id TEXT PRIMARY KEY, sha256 TEXT NOT NULL UNIQUE, body BLOB NOT NULL, source TEXT NOT NULL, recordId TEXT, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, name TEXT NOT NULL, allowed INTEGER NOT NULL, idToken TEXT NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login (id TEXT PRIMARY KEY, state TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL, next TEXT NOT NULL, until INTEGER NOT NULL);
`;

const json = new Set(['publicKeyJwk', 'libraryRecord']), dates = new Set(['createdAt', 'rotatedAt', 'revokedAt']);
const toRow = (data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined).map(([k, v]) =>
  [k, v === null ? null : json.has(k) ? JSON.stringify(v) : v instanceof Date ? v.toISOString() : typeof v === 'boolean' ? Number(v) : v]));
const fromRow = (r) => r && Object.fromEntries(Object.entries(r).map(([k, v]) =>
  [k, v === null ? null : json.has(k) ? JSON.parse(v) : dates.has(k) ? new Date(v) : k === 'isActive' ? Boolean(v) : v]));

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(TABLES);

  function where(w) {
    const parts = [], values = [];
    for (const [k, v] of Object.entries(w)) {
      if (v === null) parts.push(`"${k}" IS NULL`);
      else if (typeof v === 'object' && v.not === null) parts.push(`"${k}" IS NOT NULL`);
      else if (typeof v === 'object') { parts.push(`"${k}" <> ?`); values.push(v.not); }
      else { parts.push(`"${k}" = ?`); values.push(typeof v === 'boolean' ? Number(v) : v); }
    }
    return { sql: parts.join(' AND '), values };
  }
  const table = (name) => {
    const all = (w) => { const c = where(w); return db.prepare(`SELECT * FROM ${name} WHERE ${c.sql}`).all(...c.values).map(fromRow); };
    const one = (w) => all(w)[0] ?? null;
    return {
      findFirst: async ({ where: w }) => one(w),
      findMany: async ({ where: w }) => all(w),
      findUnique: async ({ where: w, include }) => {
        const r = one(w);
        return r && include?.userDid ? { ...r, userDid: prisma.userDid.one({ id: r.userDidId }) } : r;
      },
      create: async ({ data }) => {
        const r = toRow({ id: randomUUID(), createdAt: new Date(), ...data }), k = Object.keys(r);
        db.prepare(`INSERT INTO ${name} (${k.map((x) => `"${x}"`).join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).run(...Object.values(r));
        return one({ id: r.id });
      },
      update: async ({ where: w, data }) => {
        const r = toRow(data), c = where(w);
        db.prepare(`UPDATE ${name} SET ${Object.keys(r).map((x) => `"${x}" = ?`).join(', ')} WHERE ${c.sql}`).run(...Object.values(r), ...c.values);
        return one(w);
      },
      delete: async ({ where: w }) => { const r = one(w), c = where(w); db.prepare(`DELETE FROM ${name} WHERE ${c.sql}`).run(...c.values); return r; },
      one,
    };
  };
  const prisma = { userDid: table('user_did'), issuedDfr: table('issued_dfr') };

  const get = (sql, ...v) => db.prepare(sql).get(...v) ?? null, run = (sql, ...v) => db.prepare(sql).run(...v);
  const now = () => new Date().toISOString();
  return {
    prisma,
    close: () => db.close(),
    organisation: () => get('SELECT name, slug FROM organisation'),
    saveOrganisation: (name, slug) => run('INSERT INTO organisation (one, name, slug) VALUES (1, ?, ?) ON CONFLICT (one) DO UPDATE SET name = excluded.name, slug = excluded.slug', name, slug),
    did: () => prisma.userDid.one({ userId: 'this-server', isActive: true }),
    pressed: (key) => get('SELECT credentialId FROM press WHERE key = ?', key)?.credentialId ?? null,
    savePress: (key, credentialId) => run('INSERT OR IGNORE INTO press (key, credentialId, createdAt) VALUES (?, ?, ?)', key, credentialId, now()),
    issuedBySignedId: (signedId) => prisma.issuedDfr.one({ signedId }),
    issuedByCredentialId: (credentialId) => prisma.issuedDfr.one({ credentialId }),
    brought: (id) => get('SELECT * FROM brought WHERE id = ?', id),
    broughtBySha: (sha) => get('SELECT * FROM brought WHERE sha256 = ?', sha),
    broughtByRecord: (recordId) => get('SELECT * FROM brought WHERE recordId = ?', recordId),
    saveBrought: (b) => run('INSERT INTO brought (id, sha256, body, source, createdAt) VALUES (?, ?, ?, ?, ?)', b.id, b.sha256, b.body, b.source, now()),
    setBroughtRecord: (id, recordId) => run('UPDATE brought SET recordId = ? WHERE id = ?', recordId, id),
    saveSession: (s) => { run('DELETE FROM session WHERE until < ?', Date.now()); run('INSERT INTO session (id, name, allowed, idToken, until) VALUES (?, ?, ?, ?, ?)', s.id, s.name, Number(s.allowed), s.idToken, s.until); },
    session: (id) => get('SELECT * FROM session WHERE id = ? AND until > ?', id, Date.now()),
    endSession: (id) => run('DELETE FROM session WHERE id = ?', id),
    saveLogin: (l) => { run('DELETE FROM login WHERE until < ?', Date.now()); run('INSERT INTO login (id, state, nonce, verifier, next, until) VALUES (?, ?, ?, ?, ?, ?)', l.id, l.state, l.nonce, l.verifier, l.next, l.until); },
    takeLogin: (id) => { const l = get('SELECT * FROM login WHERE id = ? AND until > ?', id, Date.now()); run('DELETE FROM login WHERE id = ?', id); return l; },
  };
}
