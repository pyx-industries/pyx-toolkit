---
"@pyx-industries/ri-client": patch
"@pyx-industries/dfr-issuer": patch
---

Linking or unlinking a login (Google, GitHub) can't change a member's tenant any more.

- `ensureTenantRole` keeps the tenant role a member already has and never adds a second. A new member's role uses their own ID on the login server, not the ID of a linked login. `resolveCentralSub` and `getUserIdpLinks` are gone.
- `ensureCommunityDid` refuses a DID that's already saved for another member, with a `DidOfAnotherMemberError`. If your members share one tenant in development, set `allowSharedDid: true`.
