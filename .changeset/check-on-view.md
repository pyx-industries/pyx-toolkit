---
"@pyx-industries/dfr-issuer": minor
"@pyx-industries/ri-client": minor
---

`loadAndVerifyDfr` asks the RI's public verify endpoint each time a credential is viewed, and compares the issuer and the saved digest. Without an answer the badge says "Not checked". `RiClient` has a new `verifyCredential` method.
