# @pyx-industries/dfr-issuer

UNTP **Digital Facility Record (DFR)** issuer, for **UNTP 0.7.0**. Per-user `did:web`, signing keys held by the UNTP Reference Implementation, library-record snapshot cached locally.

**Status**: scaffold (Phase-1.5 pilot). First worked Issuer-class package per [ARC-001-EJM-v1.0](https://github.com/pyx-industries/pyx-trust-architecture). First `0.1.0` release unblocks the paused DFR feature-branch merge in `pyx-community-ta-dash`.

See [EJECT.md](./EJECT.md) for the per-feature eject documentation (how to self-host this package against your own UNTP RI).

## Where it sits

Pyx Community (the `pyx-community-ta-dash` app) is where members sign in and press Issue. This package is its server side for credentials: it gives each member a DID, has the UNTP Reference Implementation (RI) sign as that member, keeps a row per credential and asks the RI to check it again whenever it's viewed. The member's signing keys stay in their own tenant on the RI; this package never holds a key. The form people fill in is a separate package, [`@pyx-industries/credential-form`](../credential-form), and the two don't depend on each other.

The DFR was the first credential and has its own entry points (`issueDfr`, `loadAndVerifyDfr`). The other UNTP types go through `issueCredential` and `loadAndVerifyCredential` with a credential kind: see [Other credential types](#other-credential-types).

## What it does

- Provisions a per-user tenant on an UNTP Reference Implementation
- Mints a managed `did:web:<your-domain>:users:<slug>` under that tenant
- Builds the user's DID document, for your app to serve at `GET /users/<slug>/did.json`
- Issues DFR credentials via the RI (`POST /api/v1/credentials`) with `credentialType: "DigitalFacilityRecord"`
- Persists a library-record snapshot per issued DFR (`IssuedDfr` model), and asks the RI to check each credential when it's viewed
- Issues new DFRs with display template v2 (`assets/render-templates/dfr-v2.html`), which any UNTP viewer can fill in. Serve it unchanged next to v1, at `/.well-known/render-templates/dfr-v2.html`, with `Access-Control-Allow-Origin: *`

## Installation

```bash
npm install @pyx-industries/dfr-issuer @pyx-industries/core @pyx-industries/ri-client
```

It isn't on npm yet. Until it is, pack the three from your copy of this repo and install the files. In the `pyx-toolkit` folder:

```bash
npm install
npm run build
npm pack -w packages/core -w packages/ri-client -w packages/dfr-issuer --pack-destination ..
```

Then in your app, with its peer dependencies (`@prisma/client` 7 and `fastify` 5):

```bash
npm install ../pyx-industries-core-0.1.0.tgz ../pyx-industries-ri-client-0.1.0.tgz ../pyx-industries-dfr-issuer-0.1.0.tgz @prisma/client@^7.10.1 fastify@^5
npm install -D prisma@^7.10.1
```

The package has no ready-made routes. Your app adds its own and calls `issueDfr`, `loadAndVerifyDfr` and `buildDidDocument` from them.

See the [example-issuer app](../../apps/example-issuer) for all three routes, working.

## Members and their DIDs

A member's signing keys are in their own tenant on the RI, so these have to stay true in your app and in any change to these packages. The tests here cover all but the second, which is up to your routes.

- **One tenant role for each member, named after their own ID on your login server.** Never name it after a linked login, such as Google or GitHub: members can add and remove those. A member who already has a `tenant:` role keeps it (`ensureTenantRole` in `ri-client`).
- **Act as the member, with their own access token.** Without one, `buildRiClient` uses your app's own account, and members would share its tenant. Ask them to sign in again instead. Test this in your app.
- **Once a DID is saved for a member, it stays theirs.** `ensureCommunityDid` returns the saved one, and throws `DidOfAnotherMemberError` when the RI offers one that belongs to someone else. Don't catch that and carry on. `allowSharedDid` is only for development.
- **A record is saved before it's signed.** When something fails halfway, `issueDfr` finishes that record on the next try instead of signing a second one. Pass a `retryKey` if your input has something new in it each time.
- **A record is checked each time it's viewed.** `loadAndVerifyDfr` asks the RI, then compares the issuer and the contents with what you saved. Never show a stored result as verified.

## Display template

Every DFR links to the display template it was issued with, under `<your site>/.well-known/render-templates/`, with a digest of the file. The package includes the templates (`@pyx-industries/dfr-issuer/templates/*`), and your app needs to serve each one unchanged at that address, with `Access-Control-Allow-Origin: *` so other UNTP viewers can load it. For template v1:

```ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DFR_V1_TEMPLATE_URL_PATH } from '@pyx-industries/dfr-issuer';

const template = readFileSync(fileURLToPath(import.meta.resolve('@pyx-industries/dfr-issuer/templates/dfr-v1.html')));
app.get(DFR_V1_TEMPLATE_URL_PATH, (_req, reply) => reply.type('text/html; charset=utf-8').send(template));
```

## Other credential types

The DFR is one credential kind. The others go through the same steps (the member's DID, signing through the RI, a row a retry can finish, a check with the RI on every view) with their own schema and display template:

```ts
import { issueCredential, loadAndVerifyCredential, DPP_KIND } from '@pyx-industries/dfr-issuer';

const { issuedCredential } = await issueCredential({
  prisma, riClient, user, appPublicUrl, config,
  kind: DPP_KIND,
  credentialName: 'Yarn passport',
  subject, // credentialSubject, shaped by the UNTP 0.7.0 DPP schema
});
const verified = await loadAndVerifyCredential(prisma, 'dpp', issuedCredential.id, appPublicUrl, riClient);
```

The payload is checked against the kind's schema before anything is signed (`CredentialSchemaError`). Rows go in `IssuedCredential` (see the Prisma fragment); DFRs stay in `IssuedDfr` with `issueDfr`, and asking `issueCredential` for one throws `UseIssueDfrError`. Host every template a kind lists (`kindTemplates(kind)`: the current one, then the earlier ones), each unchanged at its path, with `Access-Control-Allow-Origin: *`. New DPPs, DCCs and DTEs sign with `untp-<key>-v2.html` (quantities in short units, "500 kg" not "500 KGM"); credentials issued before name `untp-<key>-v1.html` and its fingerprint, so keep serving every v1 too.

Kinds so far, UNTP 0.7.0 except the DCR:

| Key | Type | Template, served at `/.well-known/render-templates/` | Notes |
|---|---|---|---|
| `dfr` | DigitalFacilityRecord | `dfr-v2.html` | `issueDfr`, own table |
| `dpp` | DigitalProductPassport | `untp-dpp-v2.html` (and `untp-dpp-v1.html` for earlier ones) | |
| `dcc` | DigitalConformityCredential | `untp-dcc-v2.html` (and `untp-dcc-v1.html` for earlier ones) | Self-declarations only: `attestationType: declaration`, `assessorLevel: self`, `assessmentLevel: no-endorsement`; no `authorisation`, `conformityCertificate`, `trustmark` or `idVerifiedByCAB`; `issuedToParty`, and any `assessedOrganisation`, has the issuer's DID and name and no other fields. Every object in the subject, at any depth, carries only the keys the schema lists for it, and any `type` is exactly the schema's own (`["Party"]` for a party). The product and facility verification wrappers, which the schema leaves open on purpose, stay open. Products and facilities aren't tied to the member. Otherwise `CredentialRuleError` |
| `dia` | DigitalIdentityAnchor | `untp-dia-v1.html` | UNTP has a register issue these, after checking the subject controls the DID. This package doesn't check that: don't offer it to members until your app does |
| `dte` | DigitalTraceabilityEvent | `untp-dte-v2.html` (and `untp-dte-v1.html` for earlier ones) | The subject is a list of at least one event. UNTP 1.0 replaces this format with GS1 EPCIS 2.0 |
| `dcr` | DigitalCorporateRecord | `untp-dcr-v1.html` | **Draft.** UNTP 1.0 working draft schema (`v0.8.0`), signed as version `0.8.0`. It can change before 1.0; `DCR_KIND.draft` says so in words, the row has `draftSchema: true`, and `issueCredential` and `loadAndVerifyCredential` return the words as `draft`. Only the member's own record: `credentialSubject.id` is the issuer's DID, and no `recognitionScope`, `immediateParent`, `ultimateParent` or `subsidiaryRecords`. Even so, a DCR is normally a register's statement: don't offer it to members until it's decided that they may issue their own |

### What the server refuses

`issueCredential` checks the payload it built, with the issuer set from the member's own DID, before it signs anything or saves a row. It makes sure the member has a DID first, so a refused credential can still leave a new DID behind.

| Thrown | When |
|---|---|
| `CredentialSchemaError` | The payload doesn't meet the kind's UNTP schema. `errors` has ajv's list |
| `CredentialRuleError` | The payload meets the schema but breaks the kind's own `rules`. `problems` has one sentence per rule, with the path. Today that's the DCC (`dccSelfDeclarationRules`), the DCR (`dcrOwnRecordRules`) and a DTE with no events |
| `CredentialNameRequiredError` | `credentialName` is empty. Checked before the DID is made |
| `UseIssueDfrError` | You asked `issueCredential` for a DFR |

`CredentialSchemaError` and `CredentialRuleError` both extend `CredentialRefusedError`. Trying again won't help with either, so if your app answers them the same way, catch that one class.

So in a route:

```ts
try {
  const { issuedCredential, draft } = await issueCredential({ prisma, riClient, user, appPublicUrl, config, kind, credentialName, subject });
  return reply.send({ id: issuedCredential.id, draft });
} catch (err) {
  if (err instanceof CredentialSchemaError) return reply.code(422).send({ errors: err.errors });
  if (err instanceof CredentialRuleError) return reply.code(422).send({ problems: err.problems });
  if (err instanceof CredentialNameRequiredError) return reply.code(422).send({ error: 'credential_name_required' });
  throw err;
}
```

If you don't need `errors` and `problems` apart, `err instanceof CredentialRefusedError` covers both.

You can run checks in the browser too, but only the server's hold. [`@pyx-industries/credential-form`](../credential-form) has some of the DCC's: it checks who a declaration is issued to. It doesn't check the organisation a declaration assesses; only `dccSelfDeclarationRules` here does that. A DCR about another company passes the form's `check` as well, and only `dcrOwnRecordRules` here turns it down.

### Which kinds your app offers

Every kind is in `CREDENTIAL_KINDS`, and `credentialKind('dia')` finds the DIA as readily as the DPP. Nothing in this package switches a kind off. So keep your own list of the kinds members may use, and check the key from a request against it before you call `credentialKind`:

- **DIA:** leave it off. UNTP has a register issue it after checking who controls the DID, and this package checks nothing about that.
- **DCR:** opt in only once you've decided members may issue their own, knowing it's on the UNTP 1.0 working draft. Rows are marked `draftSchema: true`, and `issueCredential` and `loadAndVerifyCredential` return the kind's `draft` words, so show them next to the record. The subject's `id` has to be the member's own DID, which a member who has never issued doesn't have yet: call `ensureCommunityDid` first (it returns the saved DID, or makes one) and put its `did` in `credentialSubject.id`.

Pyx Community does it with settings: a type stays off until its `CREDENTIAL_TYPES` setting lists it, and the DIA needs a second setting on top of that.

A kind can carry `rules` of its own on top of the schema (checked before signing, `CredentialRuleError`). `CredentialRuleError` and `CredentialSchemaError` both extend `CredentialRefusedError`. Catch that one to handle those two the same way, since trying again won't help with either. `CredentialNameRequiredError` and `UseIssueDfrError` aren't part of it, so catch them on their own. A kind can also carry a `subjectName` for the stored row. The schemas and templates are copies from `@pyx-industries/credential-form` (pyx-toolkit #13; the DCR's, and the DCC template's "ID" label, from #51), which also has the form that builds each subject. `@context` and the issuer's `type` come from each kind's schema, so a 1.0 draft kind gets its own.

## Env vars

| Variable | Default | Purpose |
|---|---|---|
| `DFR_ISSUER_ENABLED` | `false` | Gate flag: set to `true` after your own security review |
| `DFR_DID_HOST` | (none; required) | `did:web:<DFR_DID_HOST>:users:<slug>`: your DID host |
| `DFR_ALIAS_SLUG_PREFIX` | (empty) | Non-prod prefix for minted aliases (dev/staging only) |

Plus the usual `@pyx-industries/ri-client` env surface (`RI_BASE_URL`, `RI_AUTH_MODE`, `RI_OIDC_*`) and `@pyx-industries/core` config.

## Prisma fragment

Owns three models: `UserDid` (each member's DID, with the cached public key), `IssuedDfr` (one row per DFR, with the RI's library record) and `IssuedCredential` (the same for every other kind, with `kind`, `untpVersion` and `draftSchema`). The fragment lives at `prisma/dfr.prisma`. Copy it into your app's Prisma schema folder with `@pyx-industries/core`'s command, run in your app after installing:

```bash
npx pyx-compose-schema
```

It writes `prisma/schema/_from_pyx_dfr-issuer_dfr.prisma` (and core's fragment) next to your own files. Your own files in that folder need the `generator` and `datasource` blocks, and Prisma 7 takes the database address from a `prisma.config.ts` (`schema: 'prisma/schema'`, `datasource.url`), not from the schema. Then make a migration as usual.

### The `draftSchema` column

`IssuedCredential.draftSchema` (`draft_schema`, default false) is new with the DCR. An app that made the `issued_credential` table before it needs this migration:

```sql
ALTER TABLE "issued_credential" ADD COLUMN "draft_schema" BOOLEAN NOT NULL DEFAULT false;
```

That's what `prisma migrate diff` gives between the fragment before and after. Rows already there get `false`, which is right: none of them was signed on a draft. If your app hasn't made the table yet, the migration generated from the fragment has the column already.

## Run the tests

From the `pyx-toolkit` folder:

```bash
npm install
npm run build
npm test -w packages/dfr-issuer
npm run typecheck -w packages/dfr-issuer
```

They need no database and no outside network: `@pyx-industries/ri-mock` stands in for the RI on `127.0.0.1`. `pretest` regenerates the Prisma client from `prisma/dev-schema`, which `prepare-dev-schema.mjs` builds from core's fragment and this one.

The two skipped tests are in `test/real-ri.test.ts`. They run only when `RI_E2E_BASE_URL` is a `localhost` or `127.0.0.1` address and `RI_E2E_TOKEN` is set (see the top of that file). One more check, in `test/schema-validate.test.ts`, compares against the RI's own DFR example only when the RI's source (`tests-untp`) is checked out at the path at the top of that file. Without it that test passes with a warning in the output, not as skipped.

## Eject / self-host

See [EJECT.md](./EJECT.md). Current packaging level: pre-first-release (scaffold). Target packaging level: isolated package.

## License

Apache-2.0
