---
"@pyx-industries/core": patch
"@pyx-industries/ri-client": patch
"@pyx-industries/ri-mock": patch
"@pyx-industries/dfr-issuer": patch
---

`npm run build` builds the packages in the order they need each other, so a new copy builds and installs on the first try.
