import Fastify, { type FastifyInstance } from 'fastify';
import { decodeJwt } from 'jose';
import type { MockRiStore } from './state.js';
import {
  createStore,
  createDid,
  deleteDid,
  findDidById,
  listDids,
  issueCredential,
  IssueRefusedError,
  toLibraryRecord,
  toStorageArtifact,
  verifyCredential,
} from './state.js';
import { DID_METHODS, DID_TYPES, type CreateDidRequest, type DidRecord, type IssueCredentialRequest } from './types.js';

/** A DID as the real RI shows it: no public key and no alias. The key is only in the DID's own document. */
const shown = ({ publicKeyJwk: _key, alias: _alias, ...record }: DidRecord) => record;

/**
 * Factory for the mock RI Fastify app. Each call returns an independent
 * app with its own in-memory store — tests use this for isolation.
 *
 * Auth: no OIDC. Every request must carry an `x-tenant-id` header; it's
 * used verbatim as the tenant id (the real RI derives this from the
 * OIDC token's `groups` claim). The header is a deliberate dev shortcut
 * and matches no production code path.
 */
export function buildMockRi(opts: { store?: MockRiStore; logger?: boolean } = {}): FastifyInstance {
  const store = opts.store ?? createStore();
  const app = Fastify({ logger: opts.logger ?? false });

  // An empty JSON body is no body, as on the real RI: the RI client sends its
  // JSON content type on a DELETE too.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    if (body === '') return done(null, undefined);
    try {
      done(null, JSON.parse(body as string));
    } catch (err) {
      (err as { statusCode?: number }).statusCode = 400;
      done(err as Error, undefined);
    }
  });

  // Attach the store so routes (and tests) can reach it.
  app.decorate('store', store);

  app.get('/api/health', async () => {
    return { status: 'ok', ts: new Date().toISOString(), mock: true };
  });

  // Dev-only reset: clears in-memory state WITHOUT restarting the process.
  // Pair with `npm run dfr:reset` at the root to also truncate ta-dash's
  // Postgres rows so the two stores stay in sync.
  app.delete('/__dev/reset', async () => {
    store.dids.clear();
    store.defaultDid.clear();
    store.privateKeys.clear();
    store.credentials.clear();
    store.idempotencyKeys.clear();
    store.statusLists.clear();
    return { ok: true, cleared: ['dids', 'defaultDid', 'privateKeys', 'credentials', 'idempotencyKeys', 'statusLists'] };
  });

  // Tenant resolver. In the real RI this comes from withTenantAuth +
  // OIDC token. Here, pass x-tenant-id.
  function requireTenantId(headers: Record<string, string | string[] | undefined>): string | null {
    const raw = headers['x-tenant-id'];
    const id = Array.isArray(raw) ? raw[0] : raw;
    return id && id.trim() ? id.trim() : null;
  }

  app.post('/api/v1/dids', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant', message: 'x-tenant-id header required' });

    // Errors are `{ error }` only, as the real RI answers them.
    const body = req.body as Partial<CreateDidRequest>;
    if (!body || typeof body !== 'object') {
      return reply.code(400).send({ error: 'Request body must be a JSON object' });
    }
    if (!body.type || !DID_TYPES.includes(body.type)) {
      return reply.code(400).send({ error: `type: must be one of ${DID_TYPES.join(', ')}` });
    }
    if (!body.method || !DID_METHODS.includes(body.method)) {
      return reply.code(400).send({ error: `method: must be one of ${DID_METHODS.join(', ')}` });
    }
    if (!body.alias || typeof body.alias !== 'string') {
      return reply.code(400).send({ error: 'alias: is required' });
    }

    // Conflict check: duplicate alias within tenant.
    const existing = listDids(store, tenantId).find((d) => d.alias === body.alias);
    if (existing) {
      return reply.code(409).send({ error: `A DID with alias "${body.alias}" already exists on this service instance` });
    }

    const record = await createDid(store, tenantId, body as CreateDidRequest);
    return reply.code(201).send(shown(record));
  });

  app.get('/api/v1/dids/:id', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const { id } = req.params as { id: string };
    const record = findDidById(store, tenantId, id);
    if (!record) return reply.code(404).send({ error: 'DID not found' });
    return shown(record);
  });

  app.delete('/api/v1/dids/:id', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const { id } = req.params as { id: string };
    try {
      if (!deleteDid(store, tenantId, id)) return reply.code(404).send({ error: 'DID not found' });
    } catch (err) {
      if (!(err instanceof IssueRefusedError)) throw err;
      return reply.code(400).send({ error: err.message });
    }
    return reply.code(204).send();
  });

  // Paged like the real RI: 20 at a time unless `limit` says otherwise.
  app.get('/api/v1/dids', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const query = req.query as { limit?: string; offset?: string };
    const limit = Math.max(1, Number.parseInt(query.limit ?? '', 10) || 20);
    const offset = Math.max(0, Number.parseInt(query.offset ?? '', 10) || 0);
    const all = listDids(store, tenantId);
    return {
      data: all.slice(offset, offset + limit).map(shown),
      pagination: { total: all.length, limit, offset, hasMore: offset + limit < all.length },
    };
  });

  app.post('/api/v1/credentials', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const body = req.body as Partial<IssueCredentialRequest>;
    if (!body || !body.credentialPayload || typeof body.credentialPayload !== 'object') {
      return reply.code(400).send({ error: 'credentialPayload: is required' });
    }
    // Like the real RI: the same key and body give back the same credential.
    const key = req.headers['idempotency-key'] && `${tenantId} ${req.headers['idempotency-key']}`;
    const sent = JSON.stringify(body);
    const earlier = key && store.idempotencyKeys.get(key);
    if (earlier) {
      if (earlier.body === sent) return reply.code(201).send({ credentialId: earlier.credentialId });
      return reply.code(422).send({ error: 'This Idempotency-Key was already used with a different request body.', code: 'IDEMPOTENCY_KEY_MISMATCH' });
    }
    try {
      const record = await issueCredential(store, tenantId, body as IssueCredentialRequest);
      if (key) store.idempotencyKeys.set(key, { body: sent, credentialId: record.id });
      // Match the real RI v0.7.x response shape: only `{ credentialId }`.
      // The full artifact is reachable via GET /api/v1/library/{id}.
      return reply.code(201).send({ credentialId: record.id });
    } catch (err) {
      if (!(err instanceof IssueRefusedError)) throw err;
      return reply.code(400).send({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    }
  });

  // Public, like the real one: no tenant needed.
  app.post('/api/v1/credentials/verify', async (req, reply) => {
    const { uri, digestMultibase } = (req.body ?? {}) as { uri?: unknown; digestMultibase?: unknown };
    if (typeof uri !== 'string' || !uri) return reply.code(400).send({ error: 'uri: is required' });
    const id = typeof uri === 'string' ? /\/__mock-storage\/([^/]+)\.json$/.exec(uri)?.[1] : undefined;
    const record = id && store.credentials.get(id);
    if (!record) return reply.code(502).send({ error: 'Failed to fetch credential', code: 'UPSTREAM_ERROR' });
    if (digestMultibase !== undefined && digestMultibase !== toLibraryRecord(record, '').digestMultibase) {
      return reply.code(422).send({ error: 'Credential digest does not match the expected digest', code: 'DIGEST_MISMATCH' });
    }
    const { verified, error } = await verifyCredential(store, record);
    // Like the real RI: what was fetched, what it says, and why it failed.
    return { verified, credential: toStorageArtifact(record), decodedCredential: decodeJwt(record.jws), ...(error ? { error } : {}) };
  });

  // Library record — maps to the real RI's GET /api/v1/library/{id}.
  // Scoped to the tenant (404 for other tenants' credentials).
  app.get('/api/v1/library/:id', async (req, reply) => {
    const tenantId = requireTenantId(req.headers);
    if (!tenantId) return reply.code(401).send({ error: 'missing_tenant' });
    const { id } = req.params as { id: string };
    const record = store.credentials.get(id);
    if (!record || record.tenantId !== tenantId) {
      return reply.code(404).send({ error: 'No such credential record.', code: 'NOT_FOUND' });
    }
    // Resolve the mock's own base URL so the storage URI points back here.
    // Use the Host header (includes the port) rather than req.hostname.
    const host = req.headers.host ?? 'localhost';
    const storageBaseUrl = `${req.protocol}://${host}`;
    return toLibraryRecord(record, storageBaseUrl);
  });

  // Mock storage endpoint — the real RI's storage service lives on a
  // different host, but the mock stays single-process. Serves the stored
  // EnvelopedVerifiableCredential as application/vc+ld+json.
  app.get('/__mock-storage/:id.json', async (req, reply) => {
    const { id } = req.params as { id: string };
    const record = store.credentials.get(id);
    if (!record) return reply.code(404).send({ error: 'not_found' });
    reply.header('Content-Type', 'application/vc+ld+json');
    return toStorageArtifact(record);
  });

  return app;
}

// Augment Fastify's instance type with the store decorator so tests/
// integrations can reach it.
declare module 'fastify' {
  interface FastifyInstance {
    store: MockRiStore;
  }
}
