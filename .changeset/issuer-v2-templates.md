---
"@pyx-industries/dfr-issuer": minor
---

New DPPs, DCCs and DTEs sign with display template v2 (`untp-dpp-v2.html`, `untp-dcc-v2.html`, `untp-dte-v2.html`, from `@pyx-industries/credential-form`), where quantities read in short units ("500 kg", not "500 KGM"). Each kind lists its v1 template in `earlierTemplates`, and `kindTemplates(kind)` gives every template an app has to serve: credentials already issued name v1 and its fingerprint, so keep serving it unchanged. The `*_V2_TEMPLATE_URL_PATH` and `*_V2_TEMPLATE_DIGEST` constants are exported next to the v1 ones. The DFR, DIA and DCR sign exactly as before.
