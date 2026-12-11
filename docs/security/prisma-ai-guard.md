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

### Granted — scope is narrow

The consent env var is baked into **ONE script**:

```
apps/example-issuer/demo.sh
```

Exported at the top of the script with `export PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION=…`. The scope is therefore the bash process running the demo — the variable dies with the shell. It covers both the explicit `npm run db:push` in step 2 and the `db:push` that `npm run start` chains in step 3. The safety story rests on five facts about `demo.sh`:

1. The SQLite path is **hard-coded and relative** (`prisma/schema/demo.db`). The script sets `EXAMPLE_ISSUER_DB_URL` itself, so a value from your shell can't redirect it.
2. The schema's datasource is `provider = "sqlite"` — network databases are not reachable.
3. The script's `rm -f "$DB_FILE"` **runs before `db push`** and the cleanup trap deletes the file **after** the script exits.
4. The DB is read by exactly one consumer — the `example-issuer` server started + killed by the same script. `npm run dev` keeps its data in a separate `dev.db`.
5. No `DATABASE_URL` is read anywhere in the chain (not in the schema, not in `prisma.config.ts`, not in `src/server.ts`).

### Refused — the broader rule

Do **NOT** bake consent env vars into any script that:

- Touches a database used by multiple consumers (any shared dev DB, any staging, any production).
- Reads its connection string from an env var (`DATABASE_URL`, etc.) — the destination is then runtime-configurable.
- Uses a network-capable provider (`postgresql`, `mysql`, `mongodb`, `sqlserver`, `cockroachdb`).
- Is ever expected to run with real data loaded.

For those scripts the rule is: **prompt the human each run**, don't bake. If an AI agent needs to run the destructive command, it must ask the user explicitly and pass the user's exact consent text as the env value for that one invocation.

### Copying the pattern — don't

If you're writing a new script that looks like `demo.sh`, do not copy the baked `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` line without re-evaluating all five facts above against your new script. The consent is scoped to `demo.sh`'s specific, provable-safe shape — it is not a general-purpose "shut Prisma up" switch.

### When Prisma lifts the guard upstream

If a future Prisma release changes the detection list, the env var name, or the bypass semantics, update this doc and the comment in `demo.sh`. If the detection becomes more aggressive (e.g., firing on CI without a known AI env), audit whether `demo.sh` still works unattended and whether the consent pattern needs to extend to the `test` script or similar.

## See also

- `apps/example-issuer/demo.sh` — the one authorized bypass site.
- `node_modules/prisma/build/cli.js` — upstream detection source (grep for `DANGEROUS_AI_ACTION`).
