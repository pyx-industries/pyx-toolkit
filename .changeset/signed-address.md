---
"@pyx-industries/dfr-issuer": minor
---

A credential now also opens at the address signed into it. `IssuedDfr` gets a nullable, unique `signedId` (`signed_id`), so add a migration for it. Rows from before this need it filled in from the stored credential's `id`.
