---
"@pyx-industries/ri-client": patch
"@pyx-industries/ri-mock": minor
"@pyx-industries/dfr-issuer": patch
---

The mock shows DIDs the way the real RI does: without the public key and without the alias.

`createManagedDid` now finds an existing DID after a 409 by its address, which ends with the alias the way the RI normalises it, because the real RI doesn't return the alias. New export: `managedDidSuffix`.

Because the RI keeps the key, `buildDidDocument` returns null for DIDs it makes. Those DIDs' documents are published at the DID's own address, so your app doesn't need to serve them.
