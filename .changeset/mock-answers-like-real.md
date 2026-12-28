---
"@pyx-industries/ri-mock": minor
"@pyx-industries/ri-client": patch
---

The mock answers like the real RI v0.7.3, key for key, and a test compares it with recorded real answers.

- A library record gives the short type name the real RI stores (`DFR`, `DPP`, ...), not the full one, and has every key the real one has. `revokedAt` is gone from it, as on the real RI.
- Issuing needs a `credentialType`, a `version` and the payload's own `issuer`, as on the real RI; the top-level `issuer` is ignored. A DID that isn't ACTIVE or VERIFIED can't sign, and the default DID can't be deleted. The signed credential gets a `credentialStatus` entry and no JWT claims of its own.
- A new DID is the default only when asked, has `updatedAt` and `serviceInstanceId`, and is named after its DID when no name is sent.
- The DID list is paged (`pagination`), `DELETE /api/v1/dids/{id}` works, and errors have the real RI's `{ error, code }` shape. Verifying gives back `credential`, and `error.type` when it fails.

`ri-client`: a library record's `credentialType` may be null, which the real RI sends for a type that is not a UNTP core type.
