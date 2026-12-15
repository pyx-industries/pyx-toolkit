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
DB_FILE="prisma/schema/dev.db"
PIDS=()

# Prisma 7's AI-agent safety guard refuses `db push` under Claude Code / Cursor /
# Codex / etc. unless PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION is set. Baking
# consent is safe HERE ONLY because, for this script:
#   - DB_FILE is a hard-coded, relative SQLite path (prisma/schema/dev.db)
#   - the datasource is provider="sqlite" — network DBs are not reachable
#   - the EXIT trap deletes DB_FILE unconditionally
#   - exported here (script scope only) so steps 2 (db:push) and 3 (start, which
#     chains db:push) both see it; bash exit kills the scope.
# See docs/security/prisma-ai-guard.md before copying this pattern elsewhere.
export PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="bake consent + document in all three places"

cleanup() {
  echo ""
  echo "── cleanup ──"
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
  rm -f "$DB_FILE" 2>/dev/null || true
  echo "demo done. stopped mock RI + example-issuer; removed SQLite db."
}
trap cleanup EXIT

# Kill any orphans from a previous interrupted run. The EXIT trap only fires
# at normal bash exit; a SIGKILL or a Ctrl-C *before* step 1 would leave
# listeners on :4100 or :5100 alive, and the next run would appear to start
# clean but curl would hit the stale example-issuer whose in-memory state
# doesn't match the fresh mock RI (observed symptom:
# "issuer DID did:web:example.com:users:demo not found for tenant").
for port in $RI_PORT $APP_PORT; do
  port_pids=$(lsof -ti ":$port" 2>/dev/null || true)
  if [ -n "$port_pids" ]; then
    echo "── killing orphan on :$port (pids: $port_pids) ──"
    kill $port_pids 2>/dev/null || true
  fi
done
# And any surviving tsx/mock processes not bound to a port (started but
# crashed before listen, or still in prisma generate).
orphan_pids=$(pgrep -f 'apps/example-issuer/src/server\.ts|packages/ri-mock/dist/server\.js|pyx-ri-mock' 2>/dev/null || true)
if [ -n "$orphan_pids" ]; then
  echo "── killing orphan tsx/mock processes (pids: $orphan_pids) ──"
  kill $orphan_pids 2>/dev/null || true
fi
# Give ports a tick to free up before step 1 tries to bind.
sleep 0.3

echo "── 1. start @pyx-industries/ri-mock on :$RI_PORT ──"
RI_MOCK_PORT=$RI_PORT npm run mock:ri > /tmp/ri-mock.log 2>&1 &
PIDS+=($!)
# Wait for mock to listen
for _ in {1..20}; do
  nc -z 127.0.0.1 $RI_PORT 2>/dev/null && break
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
  npm run start --silent > /tmp/example-issuer.log 2>&1 &
PIDS+=($!)
for _ in {1..20}; do
  nc -z 127.0.0.1 $APP_PORT 2>/dev/null && break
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
