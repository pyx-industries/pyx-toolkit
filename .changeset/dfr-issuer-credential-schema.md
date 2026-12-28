---
"@pyx-industries/dfr-issuer": minor
---

`issueCredential` takes an optional `credentialSchema` list (new type `CredentialSchemaRef`), so a credential can name the schemas it meets, an extension's next to UNTP's. Without it a credential is the same as before. A retry that names other schemas signs a new credential instead of finishing the old one.
