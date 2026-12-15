# Security Policy

## Reporting a vulnerability

Please do **NOT** file a public GitHub issue for security vulnerabilities in any `@pyx-industries/*` package.

Instead, report via one of:

1. **Email**: `security@pyx.io` — PGP-encrypted if possible (key available on request).
2. **GitHub Security Advisory**: use the "Report a vulnerability" button in the Security tab of this repo.

What to include:
- Affected package + version(s)
- Attack scenario or reproduction steps
- Impact assessment (what can an attacker do?)
- Whether the issue has been publicly disclosed anywhere

## What to expect

- **Acknowledgement** within 2 business days.
- **Initial triage + severity assessment** within 5 business days.
- **Fix timeline**: depends on severity. Critical issues targeting an active release get a patch release within 14 days; high-severity within 30 days.
- **Credit**: with your consent, we name reporters in the fix's release notes.

## Supported versions

As of Phase 1.5 (2026-12-10) only `0.x` pre-release versions exist. All packages are considered **pre-production** — security reports are still welcomed and acted on, but no SLA applies until the first `1.0` release.

Post-1.0: the two most recent minor versions of each package are supported. Older versions receive critical-only fixes on a best-effort basis.

## Scope

In scope:
- Vulnerabilities in any `@pyx-industries/*` package's code or published build
- Issues in the example-issuer app under `apps/`
- Issues in the compose-schema tooling

Out of scope:
- Vulnerabilities in UNTP itself — route to UN/CEFACT via their Rec 49 processes
- Vulnerabilities in the UNTP Reference Implementation (`tests-untp`) — route to UNICC
- Vulnerabilities in consumers of `@pyx-industries/*` packages (e.g. `ta-dash`, RBTP Credentials Portal) — route to those repos directly
- Denial-of-service against your own deployment (operational concern, not a library-level vulnerability)

## Security review commitment

Per `ARC-001-REQ-v1.1` BR-COM-005 and `ARC-001-PCM-v1.0` §3.2.1, security is a first-class value proposition of the Pyx ecosystem. Deployment-feature packages ship against a continuous security review discipline captured in each package's `EJECT.md` §11 (operational-support variations).
