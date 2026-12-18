---
"@pyx-industries/dfr-issuer": minor
---

Three more credential kinds for `issueCredential` and `loadAndVerifyCredential`: `DCC_KIND` (Digital Conformity Credential, self-declarations only), `DIA_KIND` (Digital Identity Anchor) and `DTE_KIND` (Digital Traceability Event, whose subject is a list of events), each with its UNTP 0.7.0 schema and display template. A kind can now carry its own `rules` (refused with `CredentialRuleError`) and a `subjectName`.
