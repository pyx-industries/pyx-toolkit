---
"@pyx-industries/core": minor
"@pyx-industries/dfr-issuer": minor
---

Ship PostgreSQL migrations for UserProfile and the DFR issuer. Use
`pyx-compose-schema --with-migrations` to add them to the application's Prisma
history. Baseline existing tables before deploying.
