# @pyx-industries/credential-form

A React form that builds itself from a UNTP credential schema, and checks what people type against that schema. It comes ready for the five UNTP 0.7.0 types: Digital Product Passport (DPP), Digital Facility Record (DFR), Digital Conformity Credential (DCC), Digital Traceability Event (DTE) and Digital Identity Anchor (DIA). A DCC can also be made as a locked self-declaration. There is a Digital Corporate Record (DCR) as well, built on the UNTP 1.0 **draft** schema: see [The DCR is a draft](#the-dcr-is-a-draft).

**Status**: first version, not on npm yet. It makes the credential but doesn't sign it. Signing is the job of your UNTP Reference Implementation (RI), and [`@pyx-industries/ri-client`](../ri-client) is how you reach one.

## Where it sits

In Pyx Community (the `pyx-community-ta-dash` app), a member fills in this form in the browser and presses Issue. For a DCC, the app's server runs `check` again. For every type, it then hands the subject to [`@pyx-industries/dfr-issuer`](../dfr-issuer), which checks the credential against its schema before signing. That package signs it through the member's own tenant on the RI and keeps a row for it. This package is only the first step: it never calls the RI and has no database, so it works the same in any app.

The browser's check is for the person typing. The rules that hold are on the server, in `@pyx-industries/dfr-issuer`'s credential kinds:

- **DCC:** only as the member's own declaration. `DCC_SELF_DECLARATION` here (and `selfDeclarationProblems`, exported from pyx-toolkit #55 on: see [A DCC as a self-declaration](#a-dcc-as-a-self-declaration)), and the issuer's DCC kind refuses anything else with `CredentialRuleError`.
- **DCR:** only the member's own record. Nothing here checks that: `check` passes a schema-valid DCR about any company. The issuer's DCR kind refuses a record whose `credentialSubject.id` isn't the issuer's DID, and the four fields only a register can state.
- **DIA:** it's in `TYPES`, because the form itself is harmless, but UNTP has a register issue it after checking who controls the DID. The issuer signs one when asked and checks nothing about that, so leave it out of what members can pick. Pyx Community keeps each type off until its `CREDENTIAL_TYPES` setting lists it, and the DIA needs a second setting on top of that.

## See it running

You need Node 22 or newer.

```bash
git clone https://github.com/pyx-industries/pyx-toolkit
cd pyx-toolkit
npm install
npm run build
cd apps/example-form
npm run dev
```

Open http://127.0.0.1:5200, pick a type at the top, fill it in and press Issue. The example starts its own mock RI, so what you get is a test and not a real credential. [Its README](../../apps/example-form) has the settings.

## What you get

| Import | What's in it |
|---|---|
| `@pyx-industries/credential-form` | Reads a schema into a list of fields, turns what was typed into a credential, and checks it. No React, so a server can use it too. |
| `@pyx-industries/credential-form/react` | `CredentialForm`, the form itself. |
| `@pyx-industries/credential-form/types` | `DPP`, `DFR`, `DCC`, `DTE` and `DIA` (or all of them as `TYPES`): each one's schema, wording and the name of its display template, plus the lists they share. Also `DCC_SELF_DECLARATION` and, apart from the others, the draft `DCR` (in `DRAFT_TYPES`). |
| `@pyx-industries/credential-form/form.css` | A starting look. It goes dark on pages that set a dark `color-scheme`. Leave it out and style the `cf-` class names yourself if you like. |
| `@pyx-industries/credential-form/templates/*` | One HTML page per type that shows an issued credential. |

The form opens with the fields UNTP requires. Everything else the schema allows is under "Add a field".

It keeps nothing, calls nothing over the network and reads no settings. Your app holds what was typed and decides where it goes.

## Use it in your own React app

Until it's on npm, make an installable file from your copy of this repo. In the `pyx-toolkit` folder, after `npm install` and `npm run build`:

```bash
npm pack -w packages/credential-form --pack-destination ..
```

Then, next to that folder, make an app (or use your own, with React 19) and install the file:

```bash
cd ..
npm create vite@latest my-form -- --template react-ts --no-interactive
cd my-form
npm install
npm install ../pyx-industries-credential-form-0.0.0.tgz
```

Put this in `src/App.tsx` and start it with `npm run dev`:

```tsx
import { useState } from 'react';
import { buildCredential, check, emptyValue, readSchema, toCredential, type Problems, type Value } from '@pyx-industries/credential-form';
import { CredentialForm } from '@pyx-industries/credential-form/react';
import { DIA } from '@pyx-industries/credential-form/types';
import '@pyx-industries/credential-form/form.css';

const form = readSchema(DIA.schema, DIA.wording);

export default function App() {
  const [value, setValue] = useState<Value>(() => emptyValue(form));
  const [problems, setProblems] = useState<Problems>({});
  const [made, setMade] = useState('');

  function finish() {
    const credential = buildCredential({
      schema: DIA.schema,
      id: `urn:uuid:${crypto.randomUUID()}`,
      name: 'Example registration',
      issuer: { id: 'did:web:example.com', name: 'Example Register' },
      subject: toCredential(form, value),
    });
    const found = check(DIA.schema, credential, form);
    setProblems(found); // each one shows up next to its field
    setMade(Object.keys(found).length ? '' : JSON.stringify(credential, null, 2));
  }

  return (
    <main style={{ maxWidth: 640, margin: '2rem auto', textAlign: 'left' }}>
      <h1>{DIA.title}</h1>
      <CredentialForm field={form} value={value} problems={problems} onChange={setValue} />
      <button type="button" onClick={finish}>Make the credential</button>
      {made && <pre style={{ overflow: 'auto' }}>{made}</pre>}
    </main>
  );
}
```

That gives you an unsigned credential. To have it signed, send it to your own server, run `check` again there (a browser can send anything), and pass it to `issueCredential` from `@pyx-industries/ri-client`. [`apps/example-form/src/app.ts`](../../apps/example-form/src/app.ts) does all of that, and points the credential at its display template.

One type needs something from you. A DFR has to carry the facility's ID, an address of your own, so the form doesn't ask for it. Add it before you check: `subject: { ...toCredential(form, value) as object, id: 'https://example.com/facilities/1' }`.

## Change the wording, hide fields, change the order

Wording is a plain object, with each field's path as the key. Copy a type's wording, change what you want and give it to `readSchema`:

```ts
import { readSchema, type Wording } from '@pyx-industries/credential-form';
import { DIA } from '@pyx-industries/credential-form/types';

const wording: Wording = {
  ...DIA.wording,
  registeredName: { label: 'Business name', help: 'As it is on your certificate.' },
  registeredId: { ...DIA.wording.registeredId, label: 'Member number' },
  publicInformation: { ...DIA.wording.publicInformation, show: true },
  registrar: { auto: true },
  '': { order: ['registeredId', 'registeredName', 'idScheme'] },
};

const form = readSchema(DIA.schema, wording);
```

| Setting | What it does |
|---|---|
| `label`, `help`, `example` | The words on the field. Left out, the schema's own are used. |
| `auto: true` | Hides the field. If UNTP requires it, your app has to fill it in. |
| `auto: 'uuid'` | Hides the field and fills in a new ID. |
| `show: true` | Opens an optional field from the start. |
| `order` | On a group (`''` is the whole form), which fields come first. Required fields always come before optional ones. |
| `pick` | A list to choose from. Each entry has a `label` and the `value` that goes in the credential. |
| `percent: true` | People type 70, the credential gets 0.7. |
| `another` | On a list, the words on its "Add another" button. |

A path uses dots, such as `idScheme.name`. Lists don't add anything to it, so the name of every claim in a DPP is `performanceClaim.name`. In a DTE the path starts with the kind of event, such as `MakeEvent.madeAtFacility.name`.

## Bring your own lists

Some parts of a credential hold a code from a published list: the kind of product, activity or step, and the unit of an amount. This package doesn't have those lists, because we found no licence that lets us include them in an Apache-2.0 package ([details below](#where-the-schemas-and-lists-come-from)). So out of the box people type them. For a product that's its name, its code, and which list they're from. For a unit it's the code, such as `KGM` for kilograms.

If your app has a list, hand it over with `pick` and people choose from it instead. This is a whole file, `src/form.ts`:

```ts
import { readSchema, type Wording } from '@pyx-industries/credential-form';
import { DPP } from '@pyx-industries/credential-form/types';

// `label` is what people see. `value` goes in the credential as it is.
const product = (code: string, name: string) => ({
  label: name,
  value: { code, name, schemeName: 'Example product list', schemeId: 'https://example.com/lists/products' },
});
const PRODUCTS = [product('YARN', 'Wool yarn'), product('CLOTH', 'Wool cloth')];
const UNITS = [{ label: 'Kilogram', value: 'KGM' }, { label: 'Tonne', value: 'TNE' }];

const wording: Wording = { ...DPP.wording };
wording.productCategory = { label: 'Product category', pick: PRODUCTS };
// Materials and units turn up in many places, so find them by the end of their path.
for (const path of Object.keys(wording)) {
  if (path.endsWith('.materialType')) wording[path] = { label: 'Type', pick: PRODUCTS };
  if (path.endsWith('.unit')) wording[path] = { label: 'Unit', pick: UNITS };
}

export const form = readSchema(DPP.schema, wording);
```

To use it in the app above, take out its `const form = ...` line and the `readSchema` import, add `import { form } from './form';` and change `DIA` to `DPP`. The fields that take a list are `productCategory`, `materialType`, `processCategory`, `industryCategory`, `activityType` and `unit`. Labels have to be different from each other, and a `group` on an entry puts it under a heading. Before you copy somebody's list into your app, check that its terms let you.

## Add a type

Give `readSchema` another schema. It needs a `credentialSubject` under `properties`, and that's enough to get a form with the schema's own words:

```ts
const form = readSchema(mySchema);
```

Then add wording where the schema's words aren't clear. [`src/types/dia.ts`](./src/types/dia.ts) is the shortest one to copy. `@pyx-industries/credential-form/types` also exports the lists it has (countries, roles, topics and metrics) and the wording for parts that several types share, such as an address or a claim.

The reader understands what the UNTP schemas here use: objects, lists, text, numbers, yes or no, `enum`, `oneOf`, `$ref` to `#/$defs/...`, and the formats `uri`, `date`, `date-time` and `byte`. It doesn't know `anyOf`, `allOf` or patterns. The check still applies those, but the form won't show them.

## A DCC as a self-declaration

UNTP lets an organisation issue a conformity credential about itself, a "first-party declaration". `DCC_SELF_DECLARATION` is the DCC set up for that and nothing else. The form doesn't ask what kind of credential it is, who assessed it or who backs the assessor. It fills in `attestationType: declaration`, `assessorLevel: self` and `assessmentLevel: no-endorsement`, and `check` refuses any other value there. It also has no place for what only an outside party can stand behind: who authorised the assessor (`authorisation`), a printable certificate, a trust mark, or the assessor confirming which product or facility it was (`idVerifiedByCAB`). The form doesn't offer them and `check` refuses them, so a self-claim can't be passed off as a certificate or a third party's report. To make that hold, the subject and the assessed product and facility don't take fields of your own either, as they would on a plain DCC. (`self` is the 0.7.0 code for what the UNTP 1.0 pages call `first-party`.)

It has to be issued to the issuer itself, under the same ID and name. `check` can't see that, because it compares two parts of the credential, so run `selfDeclarationProblems` as well:

**Exported from pyx-toolkit #55 on.** Before #55, `selfDeclarationProblems` is only in [`src/types/dcc.ts`](./src/types/dcc.ts) and the import below fails. Either way, the issuer's DCC kind makes both checks on the server: `issuedToParty` has to carry the issuer's own DID and name.

```ts
import { check } from '@pyx-industries/credential-form';
import { DCC_SELF_DECLARATION, selfDeclarationProblems } from '@pyx-industries/credential-form/types';

const found = { ...check(DCC_SELF_DECLARATION.schema, credential, form), ...selfDeclarationProblems(credential) };
```

It uses the DCC's display template, which shows it as a declaration by the organisation itself.

## The DCR is a draft

UNTP 0.7.0 has no Digital Corporate Record. `DCR` uses the schema in UNTP's `artefacts/schema/v0.8.0/dcr/DigitalCorporateRecord.json`, which is where UNTP keeps the 1.0 work before it's released. UNTP's own page calls it "a working draft pending working group review", so it may change before 1.0, and a DCR made from it may not match the final one.

So it's kept apart: it isn't in `TYPES`, its `title` says "(draft)", its `draft` field says what that means (show it to people filling in the form), and its display template carries the same note. Import `DCR` or `DRAFT_TYPES` only if you've decided to use it.

The form opens with the five fields UNTP requires: registered name, registration number, the register, country of registration and the organisation's ID. Corporate-level claims (`performanceClaim`) are left out for now, because the draft's claim shape is new and still changing; a Digital Conformity Credential covers that in the meantime. When UNTP releases 1.0, the schema gets replaced and checked again.

## Display templates

A UNTP credential can carry the address and fingerprint of a page that shows it. The ones here are Handlebars templates with no scripts and nobody's name or logo on them. Host them yourself and leave a published one as it is, because credentials already issued hold its fingerprint. For a new look, use a new file name.

Each type's `templateFile` names its newest template. The DCC, DFR, DPP and DTE have a `-v2`, where quantities read in short units ("500 kg", not "500 KGM"); their `-v1` stays exactly as it was. Keep hosting every `-v1` you've published, so credentials issued with it still show and still match their fingerprint.

To put a notice at the top, such as for a training site, run the template through `withNotice` before you host it:

```ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withNotice } from '@pyx-industries/credential-form';

const file = fileURLToPath(import.meta.resolve('@pyx-industries/credential-form/templates/untp-dpp-v2.html'));
const html = withNotice(readFileSync(file, 'utf8'), 'For training only. Not a real credential.');
```

Host `html` and make the fingerprint from it, so the credential vouches for the notice too. HTML in your text shows up as plain text. There's no notice unless you do this.

## What it doesn't do yet

- Open a saved credential to change it. It only makes new ones.
- Let people add fields that aren't in the schema.
- Any language but English.
- A display template shows a unit by its code, so `2 KGM` and not `2 kg`.
- "All details" on a display template still uses UNTP's field names.
- A share finer than a tenth of a percent shows in a template as `0.3333 of 1`, because templates can't do sums.

## How it relates to @pyx-industries/dfr-issuer

[`@pyx-industries/dfr-issuer`](../dfr-issuer) is a server package: it gives each user a DID, has their facility records issued and stores them in your database. This package is the form, for all the types, and stores nothing. Neither needs the other.

## Run the tests

From the `pyx-toolkit` folder, after `npm install`:

```bash
npm run build
npm test -w packages/credential-form
npm run typecheck -w packages/credential-form
```

The tests need no network and no services. Each type gets the same checks: the form asks for or fills in every field its schema requires, a filled-in credential passes the schema, and the display template shows what was typed. The DCR's schema has a test of its own that fails if the file changes by a byte.

[`apps/example-form`](../../apps/example-form) has tests of the whole round trip on a mock RI (`npm test -w apps/example-form`). Its tests against a real RI are skipped unless `RI_E2E_BASE_URL`, `RI_E2E_TOKEN` and `RI_E2E_ISSUER_DID` are set; never point those at a live RI.

## Dependencies

- `ajv`: checks a credential against its JSON Schema. `@pyx-industries/dfr-issuer` uses the same one.
- `ajv-formats`: teaches `ajv` what a date and a web address look like.
- `react` 19, as a peer dependency. Only `@pyx-industries/credential-form/react` needs it.

For the tests only: `handlebars` fills in the display templates, `jsdom` stands in for a browser and `react-dom` draws the form in it.

## Where the schemas and lists come from

Checked on 11 December 2026, and the DCR on 18 December 2026. What's included:

| What | Source |
|---|---|
| The five schemas | UNTP 0.7.0, from [`artefacts/schema/v0.7.0`](https://opensource.unicc.org/un/unece/uncefact/spec-untp) in UNTP's repository. Unchanged, apart from line breaks. The DCC's matches the `v0.7.0` tag; the other four were taken from later on `main`, where only two `example` values in `IssuingSoftware` differ from the tag, which changes nothing a credential can be. Copyright UN/CEFACT, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| The DCR schema (draft) | `artefacts/schema/v0.8.0/dcr/DigitalCorporateRecord.json` in the same repository, as last changed in commit `6d56c9a7d770bf182471f82d4a1621d6218e29e7` (19 October 2026) and unchanged at `d3112334e7bce92900e701cc0272851a2854096e` (14 December 2026). Copied byte for byte; a test checks its SHA-256. Copyright UN/CEFACT, CC BY 4.0. |
| 90 topics and 69 metrics | `untp-topics.jsonld` and `untp-metrics.jsonld`, from `artefacts/vocabularies` in the same repository. We took the IDs, names and groups. Copyright UN/CEFACT, CC BY 4.0. UNTP still calls both working versions. |
| Roles, kinds of certificate and so on | The codes in those schemas, with our own words for them. |
| Countries | ISO 3166-1 codes, with the names your browser or Node gives them. No list is copied. |

What isn't, and why:

| List | Why not |
|---|---|
| The UN's product (CPC) and activity (ISIC) classifications | We found no open licence for them. |
| UN/CEFACT unit codes (Recommendation 20) | UN/CEFACT's [repository of code lists](https://github.com/uncefact/vocab-codes) is under GPL-3.0, which doesn't fit in an Apache-2.0 package. The [terms](https://vocabulary.uncefact.org/terms) of the site that publishes them don't allow passing them on. |
| GS1's business steps | GS1's [IP policy](https://ref.gs1.org/gs1/ip-policy) gives people who implement its standards a licence, but one that can't be passed on. |

There are no fonts, icons or logos in this package.

## License

Apache-2.0, except the UNTP schemas and lists marked CC BY 4.0 above.
