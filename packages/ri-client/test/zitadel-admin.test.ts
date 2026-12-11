/** The tenant role has to be based on the central login's ID, or not be given at all. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { ZitadelAdminClient } from '../src/index.js';

let server: Server;
/** Requests the login server got. */
let asked: { path: string; body: unknown }[] = [];

/** Answers like Zitadel's Management API: an unknown address is a 404. */
async function adminFor(links: { status: number; body: unknown }) {
  asked = [];
  server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    asked.push({ path: `${req.method} ${req.url}`, body: JSON.parse(body) });
    const answer =
      req.url === '/management/v1/users/local-1/idps/_search' ? links
      : /\/(roles|grants)$/.test(req.url!) ? { status: 200, body: {} }
      : { status: 404, body: { code: 5, message: 'Not Found' } };
    res.writeHead(answer.status, { 'content-type': 'application/json' }).end(JSON.stringify(answer.body));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return new ZitadelAdminClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'made-up');
}

afterEach(() => server.close());

it("bases the role on the linked login's ID", async () => {
  const result = [{ userId: 'local-1', idpId: 'idp-1', idpName: 'Central', providedUserId: 'central-1', providedUserName: 'sam@example.com' }];
  const admin = await adminFor({ status: 200, body: { details: { totalResult: '1' }, result } });
  expect(await admin.ensureTenantRole('local-1', 'p1')).toMatchObject({ centralSub: 'central-1', roleKey: 'tenant:central-1' });
  expect(asked.at(-1)).toEqual({ path: 'POST /management/v1/users/local-1/grants', body: { projectId: 'p1', roleKeys: ['tenant:central-1'] } });
});

it('uses their own ID when they have no linked login', async () => {
  const admin = await adminFor({ status: 200, body: { details: {} } });
  expect(await admin.ensureTenantRole('local-1', 'p1')).toMatchObject({ roleKey: 'tenant:local-1' });
});

it('gives no role when the lookup fails, and says so without personal data', async () => {
  const admin = await adminFor({ status: 403, body: { message: 'sam@example.com may not do this' } });
  const error = await admin.ensureTenantRole('local-1', 'p1').catch((err: Error) => err);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toBe("Couldn't look up the user's linked login (HTTP 403)");
  expect(JSON.stringify([(error as Error).stack, (error as Error).cause])).not.toMatch(/local-1|sam@|made-up/);
  expect(asked).toHaveLength(1);
});
