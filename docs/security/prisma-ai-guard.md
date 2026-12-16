# Prisma AI-agent safety guard — project policy

## What it is

Prisma 7 (Nov 2025) added a safety fence that refuses destructive schema operations (`prisma migrate dev`, `prisma migrate reset`, `prisma db push --accept-data-loss`) when it detects that `prisma` was invoked by an AI coding tool. Detection is env-var based — the full list lives in `node_modules/prisma/build/cli.js` and currently covers:

- Claude Code (`CLAUDECODE`)
- Codex CLI (`CODEX_THREAD_ID`, `CODEX_CI`, `CODEX_SANDBOX`, `CODEX_SANDBOX_NETWORK_DISABLED`)
- Gemini CLI (`GEMINI_CLI`), Qwen Code (`QWEN_CODE`)
- Cursor (`CURSOR_AGENT`), GitHub Copilot CLI (`COPILOT_CLI`)
- OpenCode, Cline, Goose, Amp, Crush, Aider, Augment Code, Antigravity
- Replit Agent (`REPLIT_SESSION=agent-*`), Devin (`/opt/.devin` file present)
- Generic fallbacks (`AI_AGENT`, `AGENT`)

The guard exists because multiple documented incidents in 2025–2026 had AI agents accidentally destroying production databases — the agent's session had `DATABASE_URL` pointing at prod, and `migrate reset` or `db push --accept-data-loss` was a reasonable-looking step in a workflow.

## Bypass mechanism

Setting `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` to any non-empty value tells Prisma "a human consented to this run." By convention — and per Prisma's own on-error instruction text — the value **should be the exact text of the user's consent message**, so there is an audit trail in CI logs, shell history, and source control.

## Project policy

### No script sets the consent env var

Nothing in this repo sets `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`, and nothing needs to. `apps/example-issuer` runs `prisma db push` without `--accept-data-loss`, which the guard doesn't block. If a push would drop data, Prisma asks first, or refuses when there's no terminal to ask in. So don't add `--accept-data-loss` to `db:push`, `dev` or `start`.

`apps/example-issuer/demo.sh` creates and deletes a database, so it checks these facts itself and stops before it starts, pushes or deletes anything if one isn't true:

1. The schema's datasource is `provider = "sqlite"`.
2. The address in `prisma.config.ts`, as Prisma's own loader reads it, is the demo's file, `prisma/schema/demo.db`. The script sets `EXAMPLE_ISSUER_DB_URL` to that file itself, so a value from your shell can't redirect it.

`npm run dev` keeps its data in a separate `dev.db`, which the demo never opens.

### Refused — the broader rule

Do **NOT** bake consent env vars into any script that:

- Touches a database used by multiple consumers (any shared dev DB, any staging, any production).
- Reads its connection string from an env var (`DATABASE_URL`, etc.) — the destination is then runtime-configurable.
- Uses a network-capable provider (`postgresql`, `mysql`, `mongodb`, `sqlserver`, `cockroachdb`).
- Is ever expected to run with real data loaded.

For those scripts the rule is: **prompt the human each run**, don't bake. If an AI agent needs to run the destructive command, it must ask the user explicitly and pass the user's exact consent text as the env value for that one invocation.

### When Prisma lifts the guard upstream

If a future Prisma release changes the detection list, the env var name, or the bypass semantics, update this doc. If the guard starts blocking a plain `db push`, `demo.sh` will stop working under an AI agent. Review this policy then, rather than adding the consent to make it pass.

## See also

- `apps/example-issuer/demo.sh`: the check that keeps the demo on its own file.
- `node_modules/prisma/build/cli.js` — upstream detection source (grep for `DANGEROUS_AI_ACTION`).
