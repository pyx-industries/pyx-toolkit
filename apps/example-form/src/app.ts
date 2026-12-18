/**
 * The server half of example-form: checks a credential, has the Reference Implementation (RI) sign it,
 * and hosts the display templates the credentials point to.
 *
 *   - GET  /api/issuer             : who issues, and whether that's only a mock
 *   - POST /api/credentials        : check and issue
 *   - GET  /api/credentials/:id    : the signed credential
 *   - GET  /.well-known/render-templates/:file
 *
 * No auth wired: anyone who can open the page can issue. Real consumers put their own sign-in in front.
 */
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildCredential, check, readSchema, withNotice } from '@pyx-industries/credential-form';
import { RiHttpError, type RiClient } from '@pyx-industries/ri-client';
import { isTypeKey, TYPES, withAuto } from './types.js';

export interface AppOptions {
  riClient: RiClient;
  issuer: { id: string; name: string };
  /** Where this app is reached. Goes into each credential, as the address of its display template. */
  publicUrl: string;
  /** Signed by a mock RI, so the page has to say these are tests. */
  mock: boolean;
  /** Shown at the top of every display template. Leave it out for none. */
  notice?: string;
}

const templatePath = (file: string) => `/.well-known/render-templates/${file}`;

/** SHA-256 multihash in base58btc, the form the RI's own viewer compares against. */
export function digestMultibase(bytes: Buffer): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const hash = Buffer.concat([Buffer.from([0x12, 0x20]), createHash('sha256').update(bytes).digest()]);
  let out = '';
  for (let n = BigInt(`0x${hash.toString('hex')}`); n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
  return `z${out}`;
}

export function buildApp({ riClient, issuer, publicUrl, mock, notice = '' }: AppOptions): FastifyInstance {
  const app = Fastify();
  const { resolve } = createRequire(import.meta.url);
  // The notice goes in before the fingerprint is made, so each credential vouches for it too.
  const template = (file: string) => Buffer.from(withNotice(readFileSync(resolve(`@pyx-industries/credential-form/templates/${file}`), 'utf8'), notice));
  // Every template in the package, older versions too: a credential names the one it was made with, and
  // that page has to keep working. A type's templateFile only picks the template for new credentials.
  const folder = dirname(resolve(`@pyx-industries/credential-form/templates/${Object.values(TYPES)[0]!.templateFile}`));
  const templates = new Map(readdirSync(folder).filter((f) => f.endsWith('.html')).map((f) => [f, template(f)]));

  app.get('/api/issuer', async () => ({ ...issuer, mock }));

  app.post<{ Body: { type?: string; name?: string; subject?: unknown } | undefined }>('/api/credentials', async (req, reply) => {
    const { type: key, name, subject } = req.body ?? {};
    if (!isTypeKey(key)) return reply.code(400).send({ message: "There's no form for that type." });
    const type = TYPES[key];
    const credential = buildCredential({
      schema: type.schema,
      id: `urn:uuid:${randomUUID()}`,
      name: name?.trim() || type.title,
      issuer,
      subject: withAuto(key, subject, publicUrl, randomUUID()),
      template: { name: type.title, url: publicUrl + templatePath(type.templateFile), digestMultibase: digestMultibase(templates.get(type.templateFile)!) },
    });
    // The page checks too. This is the check that counts.
    const problems = check(type.schema, credential, readSchema(type.schema, type.wording));
    if (Object.keys(problems).length) return reply.code(400).send({ problems });
    try {
      const { credentialId } = await riClient.issueCredential({
        issuerDid: issuer.id,
        credentialType: type.credentialType,
        version: type.version,
        credentialPayload: credential,
        storageOptions: { encrypt: false },
      });
      return reply.code(201).send({ id: credentialId });
    } catch (err) {
      return reply.code(502).send({ message: whatWentWrong(err) });
    }
  });

  app.get<{ Params: { id: string } }>('/api/credentials/:id', async (req, reply) => {
    try {
      const { storageUri } = await riClient.getLibraryRecord(req.params.id);
      if (!storageUri) return reply.code(502).send({ message: "The Reference Implementation didn't say where the signed file is." });
      const stored = (await (await fetch(storageUri)).json()) as { id: string };
      // `data:application/vc+jwt,` and then the JWS, whose middle part is the credential.
      const payload = stored.id.split(',')[1]!.split('.')[1]!;
      return { credential: JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')), mock, storageUri };
    } catch (err) {
      if (err instanceof RiHttpError && err.status === 404) return reply.code(404).send({ message: "That credential isn't here." });
      return reply.code(502).send({ message: whatWentWrong(err) });
    }
  });

  // Any site's viewer has to be able to load this, so it's open to all origins.
  for (const [file, html] of templates) {
    app.get(templatePath(file), async (_req, reply) => reply.header('access-control-allow-origin', '*').type('text/html; charset=utf-8').send(html));
  }

  return app;
}

function whatWentWrong(err: unknown): string {
  if (!(err instanceof RiHttpError)) return "Couldn't reach the Reference Implementation.";
  const body = err.body as { message?: string; error?: string } | null;
  return body?.message ?? body?.error ?? `The Reference Implementation answered ${err.status}.`;
}
