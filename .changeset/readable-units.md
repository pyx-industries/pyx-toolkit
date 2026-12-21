---
"@pyx-industries/credential-form": minor
---

Quantities on the display pages read in short units: "500 kg", not "500 KGM". `UNIT_SYMBOLS` and `readableUnit` map UN/ECE Recommendation 20 codes (KGM, GRM, TNE, LTR, MTR, MTK, MTQ, H87, EA) to short units, and an unlisted code shows as it is. This comes as new templates, `untp-dcc-v2.html`, `untp-dfr-v2.html`, `untp-dpp-v2.html` and `untp-dte-v2.html`, which those types' `templateFile` now names. Every `-v1` template is unchanged, byte for byte, so credentials that carry its fingerprint still match it. Display only: credentials keep the unit code they were signed with. The example app now serves every template in the package, older versions too, and uses `templateFile` only to choose the template for new credentials.

This alone doesn't change the community site: a credential shows the template it names, and the issuer (`@pyx-industries/dfr-issuer`, pyx-toolkit #52) still names the `-v1` files. "kg" shows there only once #52 adds the `-v2` paths and fingerprints and the community app hosts the `-v2` files. Credentials already issued keep their `-v1` for good.

The units list is in `src/units.ts` and in each `-v2` template's `unit` partial (a test keeps them equal). Adding a unit later means a `-v3` of each of those templates, not a change to `-v2`.
