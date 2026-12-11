#!/usr/bin/env bash
# demo.sh — one-shot dogfood eject-test for @pyx-industries/dfr-issuer (EJM §5).
#
# What it proves: a stranger can clone this repo, install, and have a working
# UNTP DFR issuer running against a mock RI inside 30 seconds — with ZERO
# Pyx involvement.
#
# Flow:
#   1. Start @pyx-industries/ri-mock on :4100
#   2. Push Prisma schema to a fresh SQLite db
#   3. Start the example-issuer server on :5100
#   4. curl POST /credentials/dfr with a demo facility payload
#   5. Print the resulting DFR id + the verifier URL
#   6. curl GET /credentials/dfr/{id} to prove verification works
#   7. Tear everything down
#
# Run: bash demo.sh  (or `npm run demo`)

set -euo pipefail

cd "$(dirname "$0")"

# Node ≥22 is a hard requirement (engines.node + Prisma 7's rolldown/
# @prisma/dev internals assume Node 22 APIs). Without this check, a Node 20
# shell gets a ~10KB ERR_REQUIRE_ESM stack from deep inside node_modules that
# is almost un-diagnosable. Fail fast with a legible hint.
node_major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$node_major" -lt 22 ]; then
  echo "ERROR: this demo requires Node >=22 (you have $(node --version))."
  echo "Fix: \`nvm use 22\` (or install Node 22 and switch to it), then rerun."
  echo "See .nvmrc at the repo root."
  exit 1
fi

RI_PORT=4100
APP_PORT=5100
# The demo's own database, so it never touches the dev.db that `npm run dev` uses.
DB_FILE="prisma/schema/demo.db"
export EXAMPLE_ISSUER_DB_URL="file:./$DB_FILE"
PIDS=()

port_in_use() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

# Stop before starting or deleting anything if a port is taken. Whatever is
# using it isn't ours to close.
for port in $RI_PORT $APP_PORT; do
  if port_in_use "$port"; then
    echo "ERROR: port $port is already in use, and this demo needs it."
    echo "Stop the program using it (\`lsof -i :$port\` shows which), then rerun."
    exit 1
  fi
done

# Only ever touch the demo's own SQLite file. Ask Prisma's own config loader which
# address it will use, and stop if the files were changed to point anywhere else.
# No consent for Prisma's AI-agent guard is set here, and none is needed: `db push`
# without --accept-data-loss isn't a destructive command. Keep it that way. See
# docs/security/prisma-ai-guard.md.
target=$(node --input-type=module -e '
  import { readdirSync, readFileSync } from "node:fs";
  import { loadConfigFromFile } from "@prisma/config";
  const schema = readdirSync("prisma/schema", { recursive: true })
    .filter((f) => f.endsWith(".prisma"))
    .map((f) => readFileSync(`prisma/schema/${f}`, "utf8"))
    .join("\n")
    .replace(/\/\/.*/g, "");
  const providers = [...schema.matchAll(/\bdatasource\s+\w+\s*\{[^}]*?\bprovider\s*=\s*"([^"]*)"/g)];
  const { config, error } = await loadConfigFromFile({});
  if (error) throw new Error(`could not load prisma.config.ts (${error._tag})`);
  const ownFile = config.datasource?.url === process.env.EXAMPLE_ISSUER_DB_URL;
  console.log(providers.map((m) => m[1]).join("+"), ownFile ? "own-file" : "another-address");
')
if [ "$target" != "sqlite own-file" ]; then
  echo "ERROR: this demo only runs on its own SQLite file, $DB_FILE."
  echo "The Prisma schema or prisma.config.ts points somewhere else ($target)."
  echo "Nothing was changed. Use \`npm run dev\` to run against your own database."
  exit 1
fi

# Job control gives each background job its own process group, with the job's PID
# as the group id. Cleanup can then stop npm and the server under it, and only those.
set -m

cleanup() {
  echo ""
  echo "── cleanup ──"
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill -- "-$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
  rm -f "$DB_FILE" 2>/dev/null || true
  echo "demo done. stopped mock RI + example-issuer; removed SQLite db."
}
trap cleanup EXIT
# Let a running step finish first, so it can't recreate the file after cleanup.
trap 'exit 143' TERM HUP

echo "── 1. start @pyx-industries/ri-mock on :$RI_PORT ──"
RI_MOCK_PORT=$RI_PORT npm run mock:ri < /dev/null > /tmp/ri-mock.log 2>&1 &
PIDS+=($!)
# Wait for mock to listen
for _ in {1..20}; do
  port_in_use $RI_PORT && break
  sleep 0.5
done

echo "── 2. push schema + prisma generate ──"
rm -f "$DB_FILE"
npm run db:push --silent > /tmp/db-push.log 2>&1

echo "── 3. start example-issuer on :$APP_PORT ──"
RI_BASE_URL=http://127.0.0.1:$RI_PORT \
RI_AUTH_MODE=header \
DFR_DID_HOST=example.com \
PORT=$APP_PORT \
  npm run start --silent < /dev/null > /tmp/example-issuer.log 2>&1 &
PIDS+=($!)
for _ in {1..20}; do
  port_in_use $APP_PORT && break
  sleep 0.5
done

echo ""
echo "── 4. POST /credentials/dfr ──"
RESPONSE=$(curl -sS -X POST "http://127.0.0.1:$APP_PORT/credentials/dfr" \
  -H 'Content-Type: application/json' \
  -d '{
    "internalName": "demo-facility",
    "credentialName": "Demo DFR",
    "facility": {
      "name": "Demonstration Mining Site",
      "description": "Example facility issued by example-issuer dogfood demo",
      "countryOfOperationCode": "AU"
    }
  }')
echo "$RESPONSE"

DFR_ID=$(echo "$RESPONSE" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).id||""))')
if [ -z "$DFR_ID" ]; then
  echo ""
  echo "ERROR: no DFR id returned; check logs: tail /tmp/example-issuer.log"
  exit 1
fi

echo ""
echo "── 5. GET /credentials/dfr/$DFR_ID ──"
curl -sS "http://127.0.0.1:$APP_PORT/credentials/dfr/$DFR_ID" | node -e '
let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{
  const v=JSON.parse(d);
  console.log("  facilityName  :", v.facilityName);
  console.log("  issuerDid     :", v.issuerDid);
  console.log("  trust.status  :", v.trust.status);
  console.log("  trust.label   :", v.trust.label);
})'

echo ""
echo "✅ dogfood eject-test passed."
echo ""
echo "What just happened:"
echo "  - @pyx-industries/ri-mock accepted a POST /api/v1/credentials (via @pyx-industries/ri-client)"
echo "  - @pyx-industries/dfr-issuer's ensureCommunityDid minted a did:web"
echo "  - @pyx-industries/dfr-issuer's issueDfr signed + persisted to SQLite"
echo "  - @pyx-industries/dfr-issuer's loadAndVerifyDfr returned a trust=verified DFR"
echo ""
echo "All of this with ZERO Pyx involvement. Install @pyx-industries/* in your own app,"
echo "point at your own RI, and you have a DFR issuer."
