---
"@pyx-industries/dfr-issuer": minor
---

Three more credential kinds for `issueCredential` and `loadAndVerifyCredential`: `DCC_KIND` (Digital Conformity Credential, only as the member's own declaration with no outside backing), `DIA_KIND` (Digital Identity Anchor) and `DTE_KIND` (Digital Traceability Event, whose subject is a list of at least one event), each with its UNTP 0.7.0 schema and display template. A kind can now carry its own `rules` (refused with `CredentialRuleError`) and a `subjectName`.
