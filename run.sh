#!/usr/bin/env bash
# Two ways to have a login, and the same questions asked of both.
#
#   ./run.sh
#
# Needs Docker and Node 22. The backend is destroyed and rebuilt every run.
set -uo pipefail
cd "$(dirname "$0")"

# Fail here rather than three minutes from now with an empty result.
docker info >/dev/null 2>&1 || {
  echo ""
  echo "  Docker is not running. Start Docker Desktop (or your daemon) and run this again."
  echo ""
  exit 1
}
ready() { for _ in $(seq 1 120); do
    c=$(curl -s -o /dev/null -w '%{http_code}' -H 'X-Parse-Application-Id: auth' \
      'http://127.0.0.1:1346/parse/classes/Account?limit=0'); [ "$c" != 000 ] && return; sleep 0.5
  done; echo "    !! the backend never answered" >&2; exit 1; }

rm -f outbox/mail.log
docker compose down -v >/dev/null 2>&1
docker compose up -d >/dev/null 2>&1
ready
node run.mjs
echo "    the same check, as audit-storage.mjs prints it (verdicts only):"
BASE=http://127.0.0.1:1346/parse APP_ID=auth MASTER_KEY=auth-master-key CLASS=Account \
  AUDIT_EMAIL=ana@example.com AUDIT_PASSWORD=correct-horse-1 node audit-storage.mjs | sed 's/^/      /'
echo ""

echo "  [5/8] WITH E-MAIL VERIFICATION SWITCHED ON"
echo ""
docker compose down >/dev/null 2>&1
docker compose -f compose.yml -f compose.verify.yml up -d >/dev/null 2>&1
ready
node verify.mjs

echo "  [6/8] DOES THE RESPONSE GIVE AWAY WHO HAS AN ACCOUNT?"
echo ""
node enumerate.mjs

# The corrected settings. Same database: the accounts made above are still there.
# Only the Parse container is recreated, so the database survives the switch.
fixed() { PARSE_CONFIG="$1" docker compose -f compose.yml -f compose.fixed.yml up -d --force-recreate parse >/dev/null 2>&1
  sleep 2; ready; }

echo "  [7/8] THE SAME BACKEND, CORRECTED"
fixed parse-config.fixed.json
node fixed.mjs
fixed parse-config.plain-path.json   # a fresh rate-limit window each time
LIMIT_PATH=/login node ratelimit.mjs
fixed parse-config.fixed.json
LIMIT_PATH='/login(.*)' node ratelimit.mjs

echo "  [8/8] A FIVE-SECOND SESSION"
echo ""
fixed parse-config.expiry.json
node expiry.mjs

docker compose down -v >/dev/null 2>&1
