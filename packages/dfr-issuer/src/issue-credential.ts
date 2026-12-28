/**
 * Issue a credential of any kind but the DFR: DPP, DCC (self-declarations only), DIA, DTE, DCR (draft).
 *
 * The same flow as `issueDfr`: mint the member's DID if they have none,
 * build the payload, write an unfinished `issued_credential` row, have the RI
 * sign it as the kind's type, finish the row with the library record. The
 * differences are what a kind brings: the subject comes in already shaped by
 * the kind's schema (the form in `@pyx-industries/credential-form` builds it),
 * and the whole payload is checked against that schema before anything is
 * signed, because nothing else here knows its fields.
 *
 * DFRs keep `issueDfr` and their own table; asking for one here is refused, so
 * a member's DFRs are never split between two tables.
 */

import { randomUUID } from 'node:crypto';
import type { PrismaClient, IssuedCredential, UserProfile } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import type { RiClient, RiLibraryRecord } from '@pyx-industries/ri-client';
import type { ErrorObject } from 'ajv/dist/2020.js';
import { ensureCommunityDid, type DfrIssuerConfig } from './user-did.js';
import {
  DFR_KIND,
  renderMethodFor,
  validateCredential,
  type CredentialKind,
  type CredentialSubject,
} from './credential-kinds.js';
import { signAndStore, type StoredRows } from './sign-and-store.js';
import { CredentialNameRequiredError } from './issue-dfr.js';

/** A DFR was asked of the generic path. Use `issueDfr`. */
export class UseIssueDfrError extends Error {
  constructor() {
    super('DFRs are issued with issueDfr, into their own table');
  }
}

/**
 * The credential was refused for what's in it, so trying again won't help.
 * Nothing was signed, and no credential row was written. Catch this to catch
 * both kinds of refusal below.
 */
export class CredentialRefusedError extends Error {
  constructor(readonly kind: CredentialKind, message: string) {
    super(message);
  }
}

/** The payload meets the schema but breaks one of the kind's own rules (`kind.rules`). */
export class CredentialRuleError extends CredentialRefusedError {
  constructor(kind: CredentialKind, readonly problems: string[]) {
    super(kind, `not a ${kind.credentialType} we can issue: ${problems.join('; ')}`);
  }
}

/** The payload doesn't meet the kind's UNTP schema. */
export class CredentialSchemaError extends CredentialRefusedError {
  constructor(kind: CredentialKind, readonly errors: ErrorObject[]) {
    super(kind, `not a valid ${kind.credentialType} ${kind.version}: ${errors.map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ')}`);
  }
}

export interface IssueCredentialDeps {
  prisma: PrismaClient;
  riClient: RiClient;
  user: Pick<UserProfile, 'id' | 'username' | 'displayName'>;
  appPublicUrl: string;
  config: DfrIssuerConfig;
  /** Which kind of credential: `DPP_KIND`, or `credentialKind('dpp')`. */
  kind: CredentialKind;
  /** The credential's name (its `name`). */
  credentialName: string;
  /** The member's own reference. Not signed. */
  internalName?: string;
  /** `credentialSubject`, shaped by the kind's schema: an object, or a list of events for a DTE. */
  subject: CredentialSubject;
  /** See `IssueDfrDeps.retryKey`. Defaults to the kind, names, subject and the schemas named in `credentialSchema`. */
  retryKey?: string;
  /**
   * The schemas the credential says it meets, as W3C `credentialSchema` entries: for a credential
   * with an extension, UNTP's schema and the extension's. Left out of the credential when empty.
   * The payload is still checked against `kind.schema` here; these are only named in it.
   */
  credentialSchema?: CredentialSchemaRef[] | undefined;
}

/** One W3C `credentialSchema` entry: a JSON Schema at a plain https address. */
export interface CredentialSchemaRef {
  id: string;
  type: 'JsonSchema';
}

/** Refuses anything but https JSON Schema entries, each once. Throws: a caller's mistake, not a member's. */
function credentialSchemaPart(refs: CredentialSchemaRef[] | undefined): { credentialSchema?: CredentialSchemaRef[] } {
  if (refs === undefined || refs.length === 0) return {};
  const ids = new Set<string>();
  for (const ref of refs) {
    const keys = ref && typeof ref === 'object' ? Object.keys(ref).sort().join(',') : '';
    let https = false;
    try {
      const url = new URL(ref.id);
      https = url.protocol === 'https:' && url.href === ref.id && !url.username && !url.password;
    } catch {
      https = false;
    }
    if (keys !== 'id,type' || ref.type !== 'JsonSchema' || !https || ids.has(ref.id)) {
      throw new TypeError('credentialSchema takes https JsonSchema entries, each once');
    }
    ids.add(ref.id);
  }
  return { credentialSchema: refs.map((ref) => ({ id: ref.id, type: ref.type })) };
}

export interface IssueCredentialResult {
  issuedCredential: IssuedCredential;
  /** Unsigned payload sent to the RI. */
  payload: Record<string, unknown>;
  /** RI-assigned credentialId. */
  credentialId: string;
  /** Library-record snapshot persisted alongside the row. */
  libraryRecord: RiLibraryRecord;
  /** Set when the kind's schema is a draft (the DCR): says so in words. Null otherwise. */
  draft: string | null;
}

type SchemaPart = { default?: unknown; $ref?: string; properties?: Record<string, SchemaPart> };
type SchemaShape = SchemaPart & { $defs?: Record<string, SchemaPart> };

/** The issuer's `type` as the schema has it: `CredentialIssuer` in UNTP 0.7.0, `Party` in the 1.0 drafts. */
function issuerType(schema: SchemaShape): unknown {
  const ref = schema.properties?.issuer?.$ref?.replace('#/$defs/', '');
  return (ref ? schema.$defs?.[ref]?.properties?.type?.default : undefined) ?? ['CredentialIssuer'];
}

/** The payload for a kind: the parts every UNTP credential shares around the subject. */
export function buildCredentialPayload(args: {
  kind: CredentialKind;
  /** The UUID in the credential's own address. */
  credentialId: string;
  issuerDid: string;
  issuerName: string;
  appPublicUrl: string;
  credentialName: string;
  subject: CredentialSubject;
  issuedAt?: Date;
  /** See `IssueCredentialDeps.credentialSchema`. */
  credentialSchema?: CredentialSchemaRef[] | undefined;
}): Record<string, unknown> {
  const base = args.appPublicUrl.replace(/\/$/, '');
  const schema = args.kind.schema as SchemaShape;
  const fixed = (key: string) => schema.properties?.[key]?.default;
  return {
    type: fixed('type') ?? [args.kind.credentialType, 'VerifiableCredential'],
    '@context': fixed('@context'),
    id: `${base}/credentials/${args.kind.key}/${args.credentialId}`,
    issuer: { type: issuerType(schema), id: args.issuerDid, name: args.issuerName },
    validFrom: (args.issuedAt ?? new Date()).toISOString(),
    name: args.credentialName,
    credentialSubject: args.subject,
    renderMethod: [renderMethodFor(args.kind, args.appPublicUrl)],
    ...credentialSchemaPart(args.credentialSchema),
  };
}

/** The subject's `name`, or the first one's for a list. */
function defaultSubjectName(subject: CredentialSubject): string | null {
  const name = (Array.isArray(subject) ? subject[0] : subject)?.name;
  return typeof name === 'string' ? name.trim() || null : null;
}

export async function issueCredential(deps: IssueCredentialDeps): Promise<IssueCredentialResult> {
  const { kind, prisma } = deps;
  if (kind.key === DFR_KIND.key || kind.credentialType === DFR_KIND.credentialType) throw new UseIssueDfrError();
  const credentialName = deps.credentialName?.trim();
  if (!credentialName) throw new CredentialNameRequiredError();

  const userDid = await ensureCommunityDid({
    prisma,
    riClient: deps.riClient,
    user: deps.user,
    config: deps.config,
  });

  const signedId = randomUUID();
  const newPayload = buildCredentialPayload({
    kind,
    credentialId: signedId,
    issuerDid: userDid.did,
    issuerName: deps.user.displayName ?? deps.user.username ?? 'Unknown issuer',
    appPublicUrl: deps.appPublicUrl,
    credentialName,
    subject: deps.subject,
    credentialSchema: deps.credentialSchema,
  });
  const checked = validateCredential(kind, newPayload);
  if (!checked.valid) throw new CredentialSchemaError(kind, checked.errors ?? []);
  const problems = kind.rules?.(newPayload) ?? [];
  if (problems.length) throw new CredentialRuleError(kind, problems);

  const subjectName = (kind.subjectName ?? defaultSubjectName)(deps.subject);
  const rows: StoredRows<IssuedCredential> = {
    findUnfinished: (userDidId) =>
      prisma.issuedCredential.findMany({
        where: { userDidId, kind: kind.key, credentialId: null, signedId: { not: null } },
      }),
    createUnfinished: ({ userDidId, signedId: id, unfinished }) =>
      prisma.issuedCredential.create({
        data: {
          userDidId,
          kind: kind.key,
          credentialType: kind.credentialType,
          untpVersion: kind.version,
          signedId: id,
          draftSchema: Boolean(kind.draft),
          libraryRecord: { ...unfinished },
          internalName: deps.internalName?.trim() || null,
          credentialName,
          subjectName,
        },
      }),
    finish: (id, credentialId, libraryRecord) =>
      prisma.issuedCredential.update({
        where: { id },
        data: { credentialId, libraryRecord: libraryRecord as unknown as Prisma.InputJsonValue },
      }),
    remove: async (id) => {
      await prisma.issuedCredential.delete({ where: { id } });
    },
  };

  const { row, payload, credentialId, libraryRecord } = await signAndStore({
    kind,
    riClient: deps.riClient,
    rows,
    userDid,
    signedId,
    newPayload,
    retryKey:
      deps.retryKey ??
      JSON.stringify([
        kind.key,
        credentialName,
        deps.internalName ?? '',
        deps.subject,
        // Only when given, so the key of a credential without schemas stays as it was.
        ...(deps.credentialSchema?.length ? [deps.credentialSchema] : []),
      ]),
  });

  return { issuedCredential: row, payload, credentialId, libraryRecord, draft: kind.draft ?? null };
}
