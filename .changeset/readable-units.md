---
"@pyx-industries/credential-form": minor
---

Quantities on the display pages read in short units: "500 kg", not "500 KGM". `UNIT_SYMBOLS` and `readableUnit` map UN/ECE Recommendation 20 codes (KGM, GRM, TNE, LTR, MTR, MTK, MTQ, H87, EA) to short units, and an unlisted code shows as it is. This comes as new templates, `untp-dcc-v2.html`, `untp-dfr-v2.html`, `untp-dpp-v2.html` and `untp-dte-v2.html`, which those types' `templateFile` now names. Every `-v1` template is unchanged, byte for byte, so credentials that carry its fingerprint still match it. Display only: credentials keep the unit code they were signed with.
