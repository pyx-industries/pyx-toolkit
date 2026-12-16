/** A member's tenant holds their DID and keys, so the role that names it must stay the same and be theirs alone. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { ZitadelAdminClient } from '../src/index.js';

let server: Server;
/** Requests the login server got. */
let asked: { path: string; body: unknown }[] = [];

/** A login server with one member, who may have linked logins and a grant on the project. It behaves like Zitadel's Management API. */
async function loginServer(member: { links?: string[]; grant?: string[]; searchStatus?: number }) {
  asked = [];
  let grant = member.grant;
  server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = text ? JSON.parse(text) : null;
    asked.push({ path: `${req.method} ${req.url}`, body });
    const answer = (status: number, data: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (req.url === '/management/v1/users/member-1/idps/_search') return answer(200, { result: (member.links ?? []).map((id) => ({ idpId: 'idp-1', providedUserId: id })) });
    if (req.url === '/management/v1/projects/p1/roles') return answer(200, {});
    if (req.url === '/management/v1/users/grants/_search') return answer(member.searchStatus ?? 200, member.searchStatus ? { message: 'sam@example.com may not do this' } : { result: grant ? [{ id: 'grant-1', projectId: 'p1', roleKeys: grant }] : [] });
    if (req.url === '/management/v1/users/member-1/grants') {
      if (grant) return answer(409, { code: 6, message: 'User grant already exists (USER-x)' });
      grant = body.roleKeys;
      return answer(200, {});
    }
    if (req.method === 'PUT' && req.url === '/management/v1/users/member-1/grants/grant-1') {
      grant = body.roleKeys;
      return answer(200, {});
    }
    return answer(404, { code: 5, message: 'Not Found' });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const admin = new ZitadelAdminClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'made-up');
  return { admin, roles: () => grant, changed: () => asked.filter((a) => !a.path.endsWith('/_search')) };
}

afterEach(() => server.close());

it("bases a new member's role on their own ID", async () => {
  const { admin, roles } = await loginServer({});
  expect(await admin.ensureTenantRole('member-1', 'p1')).toMatchObject({ roleKey: 'tenant:member-1', grantedRole: true });
  expect(roles()).toEqual(['tenant:member-1']);
});

it("doesn't base it on a linked login, because members can add and remove those", async () => {
  const { admin, roles } = await loginServer({ links: ['google-1'] });
  expect(await admin.ensureTenantRole('member-1', 'p1')).toMatchObject({ roleKey: 'tenant:member-1' });
  expect(roles()).toEqual(['tenant:member-1']);
});

it('changes nothing for a member who links another login later', async () => {
  const { admin, roles, changed } = await loginServer({ links: ['google-1'], grant: ['tenant:member-1'] });
  expect(await admin.ensureTenantRole('member-1', 'p1')).toMatchObject({ roleKey: 'tenant:member-1', grantedRole: false });
  expect(roles()).toEqual(['tenant:member-1']);
  expect(changed()).toEqual([]);
});

it('keeps the tenant role a member already has, whatever it was based on, and never adds a second', async () => {
  const { admin, roles, changed } = await loginServer({ links: ['google-2'], grant: ['admin', 'tenant:google-1'] });
  expect(await admin.ensureTenantRole('member-1', 'p1')).toMatchObject({ centralSub: 'google-1', roleKey: 'tenant:google-1', createdRole: false, grantedRole: false });
  expect(roles()).toEqual(['admin', 'tenant:google-1']);
  expect(changed()).toEqual([]);
});

it('adds the tenant role to a grant the member already has on the project', async () => {
  const { admin, roles } = await loginServer({ grant: ['admin'] });
  expect(await admin.ensureTenantRole('member-1', 'p1')).toMatchObject({ roleKey: 'tenant:member-1', grantedRole: true });
  expect(roles()).toEqual(['admin', 'tenant:member-1']);
});

it("gives no role when it can't see the roles they have, and says so without personal data", async () => {
  const { admin, changed } = await loginServer({ searchStatus: 403 });
  const error = await admin.ensureTenantRole('member-1', 'p1').catch((err: Error) => err);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toBe("Couldn't look up the member's roles (HTTP 403)");
  expect(JSON.stringify([(error as Error).stack, (error as Error).cause])).not.toMatch(/member-1|sam@|made-up/);
  expect(changed()).toEqual([]);
});

it('does not take an error that only mentions 409 as "already exists"', async () => {
  asked = [];
  server = createServer(async (req, res) => {
    for await (const _ of req);
    res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ message: 'project 4090 is unavailable' }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const admin = new ZitadelAdminClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'made-up');
  await expect(admin.grantUserProjectRole('local-1', 'p1', 'tenant:x')).rejects.toThrow(/500/);
  await expect(admin.ensureProjectRole('p1', 'tenant:x', 'x')).rejects.toThrow(/500/);
});
