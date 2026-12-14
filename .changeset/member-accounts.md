---
"@pyx-industries/ri-client": minor
---

Add `requireUserToken`, which refuses to make a client without the member's own token. The lookup for a member's linked logins now uses Zitadel's `/idps/_search`. If it fails, no tenant role is given and the error says why.
