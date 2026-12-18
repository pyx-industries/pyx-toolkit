---
"@pyx-industries/dfr-issuer": minor
---

Four more credential kinds for `issueCredential` and `loadAndVerifyCredential`: `DCC_KIND` (Digital Conformity Credential, only as the member's own declaration with no outside backing), `DIA_KIND` (Digital Identity Anchor) and `DTE_KIND` (Digital Traceability Event, whose subject is a list of at least one event), each with its UNTP 0.7.0 schema and display template, and `DCR_KIND` (Digital Corporate Record) on the UNTP 1.0 working draft, marked `draft`. `@context` and the issuer's `type` now come from the kind's schema. A kind can now carry its own `rules` (refused with `CredentialRuleError`) and a `subjectName`. `IssuedCredential` gets a `draftSchema` column (default false) marking rows signed on a draft schema; apps that already created the table need a migration adding `draft_schema boolean NOT NULL DEFAULT false`.
