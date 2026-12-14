---
"@pyx-industries/dfr-issuer": minor
---

New DFRs use display template v2, which reads the signed credential directly, so any UNTP viewer can fill it in. Credentials already issued with v1 keep v1.

When you update: serve `dfr-v2.html` unchanged at `/.well-known/render-templates/dfr-v2.html`, with `Access-Control-Allow-Origin: *`, before you issue with it. The template is filled from the new `claims` field.
