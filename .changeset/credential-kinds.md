---
"@pyx-industries/dfr-issuer": minor
---

Issue and verify other UNTP credential types the same way as the DFR, starting with the Digital Product Passport. `issueCredential` and `loadAndVerifyCredential` take a credential kind (`DPP_KIND`, or `credentialKind('dpp')`) and keep their rows in a new `IssuedCredential` model. `issueDfr`, `loadAndVerifyDfr` and the `IssuedDfr` table are unchanged.
