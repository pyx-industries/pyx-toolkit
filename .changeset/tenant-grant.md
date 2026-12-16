---
"@pyx-industries/ri-client": patch
---

`ensureTenantRole` adds the tenant role to a grant the member already has on the project, instead of skipping it. Only an HTTP 409 counts as "already exists".
