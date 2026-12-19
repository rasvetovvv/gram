#!/usr/bin/env bash
# Verify public WSS, bound-ticket auth and live delivery with a disposable account.
set -euo pipefail
umask 077

PROJECT_DIR=${GRAM_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}
cd "$PROJECT_DIR"
container_for() {
  docker ps --filter "label=com.docker.compose.project.working_dir=$PROJECT_DIR" \
    --filter "label=com.docker.compose.service=$1" --format '{{.ID}}'
}
API_CONTAINER=${WIRE_API_CONTAINER:-$(container_for api)}
POSTGRES_CONTAINER=${WIRE_POSTGRES_CONTAINER:-$(container_for postgres)}
REDIS_CONTAINER=${WIRE_REDIS_CONTAINER:-$(container_for redis)}
PROBE_BIN=${WIRE_PROBE_BIN:-$PROJECT_DIR/gateway/bin/wire-wss-probe}
CANARY_TOOL=$PROJECT_DIR/api/tools/wire_canary_account.py

[ -n "$API_CONTAINER" ] && [ -n "$POSTGRES_CONTAINER" ] && [ -n "$REDIS_CONTAINER" ] || {
  echo "canary=failed reason=required_container_missing"; exit 1;
}
[ -x "$PROBE_BIN" ] || {
  echo "canary=failed reason=set_WIRE_PROBE_BIN_to_the_built_probe"; exit 1;
}
export WIRE_PROBE_ORIGIN=${WIRE_PROBE_ORIGIN:-$(docker exec "$API_CONTAINER" printenv SITE_PUBLIC_URL)}
export WIRE_PROBE_URL=${WIRE_PROBE_URL:-${WIRE_PROBE_ORIGIN/https:/wss:}/wire}
export WIRE_PROBE_IDENTITY_PUBLIC_KEY_FILE=${WIRE_PROBE_IDENTITY_PUBLIC_KEY_FILE:-$PROJECT_DIR/secrets/wire_identity_public_key_b64}
export WIRE_PROBE_EXPECT_LIVE_EVENT=true

work=$(mktemp -d)
user_id=''
probe_pid=''
cleanup() {
  result=$?
  set +e
  if [ -n "$probe_pid" ] && kill -0 "$probe_pid" 2>/dev/null; then
    kill "$probe_pid"
    wait "$probe_pid" 2>/dev/null
  fi
  if [ -n "$user_id" ]; then
    receipt_ids=$(docker exec "$POSTGRES_CONTAINER" psql -U gram -d gram -Atc "select id from realtime_outbox where user_id='$user_id';")
    docker exec -i -w /app -e PYTHONPATH=/app "$API_CONTAINER" /app/.venv/bin/python - drop "$user_id" < "$CANARY_TOOL"
    drop_result=$?
    docker exec "$REDIS_CONTAINER" redis-cli DEL "gram:wire:event-seq:$user_id" "gram:wire:events:$user_id" "gram:wire:live:$user_id" >/dev/null
    for receipt_id in $receipt_ids; do
      docker exec "$REDIS_CONTAINER" redis-cli DEL "gram:wire:outbox:$receipt_id" >/dev/null
    done
    remaining=$(docker exec "$POSTGRES_CONTAINER" psql -U gram -d gram -Atc "select count(*) from users where id='$user_id';")
    printf 'canary_accounts_remaining=%s\n' "$remaining"
    if [ "$drop_result" != 0 ] || [ "$remaining" != 0 ]; then result=1; fi
  fi
  rm -f -- "$work/account" "$work/access-token" "$work/probe.log"
  rmdir "$work"
  exit "$result"
}
trap cleanup EXIT

docker exec -i -w /app -e PYTHONPATH=/app "$API_CONTAINER" /app/.venv/bin/python - create < "$CANARY_TOOL" > "$work/account"
user_id=$(awk -F= '$1=="user_id"{print $2}' "$work/account")
if ! [[ "$user_id" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  user_id=''
  echo "canary=failed reason=invalid_synthetic_account_id"
  exit 1
fi
awk -F= '$1=="access_token"{print substr($0,index($0,"=")+1)}' "$work/account" > "$work/access-token"
export WIRE_PROBE_ACCESS_TOKEN_FILE=$work/access-token
"$PROBE_BIN" > "$work/probe.log" 2>&1 &
probe_pid=$!
for _ in $(seq 1 50); do
  grep -q awaiting_live_event "$work/probe.log" && break
  kill -0 "$probe_pid" 2>/dev/null || break
  sleep 0.3
done
if ! grep -q awaiting_live_event "$work/probe.log"; then
  cat "$work/probe.log"
  exit 1
fi
docker exec -i -w /app -e PYTHONPATH=/app "$API_CONTAINER" /app/.venv/bin/python - enqueue "$user_id" post_created < "$CANARY_TOOL"
set +e
wait "$probe_pid"
probe_result=$?
set -e
probe_pid=''
cat "$work/probe.log"
printf 'public_probe_exit=%s\n' "$probe_result"
exit "$probe_result"
