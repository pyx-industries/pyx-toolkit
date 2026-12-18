---
"@pyx-industries/credential-form": minor
---

Quantities on the display pages read in short units: "500 kg", not "500 KGM". `UNIT_SYMBOLS` and `readableUnit` map UN/ECE Recommendation 20 codes (KGM, GRM, TNE, LTR, MTR, MTK, MTQ, H87, EA) to short units, and an unlisted code shows as it is. The DCC, DFR, DPP and DTE templates carry the same list in a "unit" partial, so their files (and digests) change. Display only: credentials keep the code they were signed with.
