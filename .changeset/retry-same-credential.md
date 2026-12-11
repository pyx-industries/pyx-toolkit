---
"@pyx-industries/dfr-issuer": minor
"@pyx-industries/ri-client": minor
"@pyx-industries/ri-mock": minor
---

Trying again after a failure no longer issues a second credential. `issueDfr` saves an unfinished `IssuedDfr` row (a `signedId` but no `credentialId`) before signing, so leave those out of lists. Pass `retryKey` when your input differs on each try, for example because of a generated `facility.id`. `issueCredential` takes an `idempotencyKey`, which needs an RI that supports the `Idempotency-Key` header.
