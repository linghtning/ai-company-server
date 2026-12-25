#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
TOKEN="${WECHAT_TOKEN:-local-dev-token}"
OPENID="${OPENID:-openid_local_tester}"
STAMP="$(date +%s)"
OPENID="${OPENID}-${STAMP}"

sign() {
  local timestamp="$1"
  local nonce="$2"
  node -e '
    const { createHash } = require("crypto");
    const token = process.argv[1];
    const timestamp = process.argv[2];
    const nonce = process.argv[3];
    process.stdout.write(createHash("sha1").update([token, timestamp, nonce].sort().join("")).digest("hex"));
  ' "$TOKEN" "$timestamp" "$nonce"
}

json_get() {
  local url="$1"
  local expr="$2"
  curl -fsS "$url" | node -e '
    let d = "";
    process.stdin.on("data", (c) => (d += c));
    process.stdin.on("end", () => {
      const data = JSON.parse(d);
      const value = Function("data", "return (" + process.argv[1] + ")")(data);
      process.stdout.write(value === undefined || value === null ? "" : String(value));
    });
  ' "$expr"
}

echo "== health =="
HEALTH="$(curl -fsS "$BASE_URL/health")"
echo "$HEALTH"
echo "$HEALTH" | grep -q '"postgres":"ok"'

echo "== GET verify =="
TS="$(date +%s)"
NONCE="nonce-get"
SIG="$(sign "$TS" "$NONCE")"
ECHO="$(curl -fsS "$BASE_URL/wechat?signature=$SIG&timestamp=$TS&nonce=$NONCE&echostr=ping-ok")"
if [[ "$ECHO" != "ping-ok" ]]; then
  echo "GET verify failed: $ECHO" >&2
  exit 1
fi
echo "echostr=$ECHO"

echo "== GET verify rejects bad signature =="
BAD_CODE="$(curl -sS -o /tmp/wechat-bad.txt -w "%{http_code}" "$BASE_URL/wechat?signature=deadbeef&timestamp=$TS&nonce=$NONCE&echostr=ping-ok")"
if [[ "$BAD_CODE" != "403" ]]; then
  echo "expected 403, got $BAD_CODE" >&2
  exit 1
fi
echo "bad signature rejected"

echo "== reset stub outbox =="
curl -fsS -X DELETE "$BASE_URL/dev/outbox"
echo

post_text() {
  local msgid="$1"
  local content="$2"
  local openid="${3:-$OPENID}"
  local ts nonce sig body
  ts="$(date +%s)"
  nonce="nonce-$msgid"
  sig="$(sign "$ts" "$nonce")"
  body="$(cat <<EOF
{"ToUserName":"gh_qinghe_workshop","FromUserName":"$openid","CreateTime":$ts,"MsgType":"text","Content":"$content","MsgId":"$msgid"}
EOF
)"
  curl -fsS -X POST "$BASE_URL/wechat?signature=$sig&timestamp=$ts&nonce=$nonce" \
    -H "Content-Type: application/json" \
    --data "$body"
}

wait_outbox() {
  local expected="$1"
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
    COUNT="$(json_get "$BASE_URL/dev/outbox" "data.count")"
    if [[ "$COUNT" -ge "$expected" ]]; then
      return 0
    fi
    sleep 0.3
  done
  echo "outbox did not reach $expected" >&2
  exit 1
}

echo "== POST first message =="
FIRST="$(post_text "smoke-msg-1-$STAMP" "你们卖什么产品")"
if [[ "$FIRST" != "success" ]]; then
  echo "POST did not return success: $FIRST" >&2
  exit 1
fi
echo "$FIRST"

echo "== wait for async stub reply =="
wait_outbox 1
curl -fsS "$BASE_URL/dev/outbox"
echo

echo "== duplicate MsgId should not send a second reply =="
DUP="$(post_text "smoke-msg-1-$STAMP" "你们卖什么产品")"
if [[ "$DUP" != "success" ]]; then
  echo "duplicate POST did not return success: $DUP" >&2
  exit 1
fi
sleep 0.5
COUNT_AFTER_DUP="$(json_get "$BASE_URL/dev/outbox" "data.count")"
if [[ "$COUNT_AFTER_DUP" != "1" ]]; then
  echo "dedup failed, outbox count=$COUNT_AFTER_DUP" >&2
  exit 1
fi
echo "dedup kept outbox at 1"

echo "== second turn reuses conversation_id =="
CONV1="$(json_get "$BASE_URL/dev/conversations/$OPENID" "data.conversationId")"
if [[ -z "$CONV1" ]]; then
  echo "missing conversation mapping after first turn" >&2
  exit 1
fi
post_text "smoke-msg-2-$STAMP" "那价格呢" >/dev/null
wait_outbox 2
CONV2="$(json_get "$BASE_URL/dev/conversations/$OPENID" "data.conversationId")"
if [[ "$CONV1" != "$CONV2" ]]; then
  echo "conversation_id changed: $CONV1 -> $CONV2" >&2
  exit 1
fi
echo "conversation_id=$CONV2"

echo "== chat persisted and Redis last-active updated =="
SESSION_JSON="$(curl -fsS "$BASE_URL/dev/sessions/$OPENID")"
echo "$SESSION_JSON"
MSG_COUNT="$(node -e 'const data=JSON.parse(process.argv[1]); console.log((data.session && data.session.messages || []).length)' "$SESSION_JSON")"
LAST_ACTIVE="$(node -e 'const data=JSON.parse(process.argv[1]); console.log(data.lastActiveRedis || "")' "$SESSION_JSON")"
if [[ "$MSG_COUNT" -lt 4 ]]; then
  echo "expected persisted customer and assistant messages, got $MSG_COUNT" >&2
  exit 1
fi
if [[ -z "$LAST_ACTIVE" ]]; then
  echo "Redis last-active timestamp missing" >&2
  exit 1
fi
echo "persisted messages=$MSG_COUNT lastActiveRedis=$LAST_ACTIVE"

echo "== extract demand ticket =="
EXTRACT="$(curl -fsS -X POST "$BASE_URL/dev/extract/$OPENID")"
echo "$EXTRACT"
TICKET_ID="$(node -e 'const data=JSON.parse(process.argv[1]); console.log((data.ticket && data.ticket.id) || "")' "$EXTRACT")"
if [[ -z "$TICKET_ID" ]]; then
  echo "demand ticket was not created" >&2
  exit 1
fi

echo "== admin board and follow-up status =="
BOARD="$(curl -fsSL "$BASE_URL/admin")"
echo "$BOARD" | grep -q "客户需求看板"
TICKETS="$(curl -fsS "$BASE_URL/admin/api/tickets")"
echo "$TICKETS" | grep -q "$TICKET_ID"
DETAIL="$(curl -fsS "$BASE_URL/admin/api/tickets/$TICKET_ID")"
echo "$DETAIL" | grep -q "那价格呢"
PATCH="$(curl -fsS -X PATCH "$BASE_URL/admin/api/tickets/$TICKET_ID" -H "Content-Type: application/json" --data '{"followUpStatus":"IN_PROGRESS"}')"
echo "$PATCH" | grep -q '"ok":true'

echo "== knowledge upload without Dify key =="
KPAGE="$(curl -fsSL "$BASE_URL/admin/knowledge")"
echo "$KPAGE" | grep -q "知识库管理"
TMPFILE="$(mktemp)"
echo "青禾工坊测试知识库片段" > "$TMPFILE"
UPLOAD="$(curl -fsS -X POST "$BASE_URL/admin/api/knowledge" -F "file=@${TMPFILE};filename=qinghe-smoke.txt")"
rm -f "$TMPFILE"
echo "$UPLOAD"
echo "$UPLOAD" | grep -q '"ok":true'

echo "== handoff extracts immediately =="
HANDOFF_OPENID="openid_handoff_${STAMP}"
post_text "smoke-handoff-$STAMP" "请转人工，电话 13900001111" "$HANDOFF_OPENID" >/dev/null
for _ in 1 2 3 4 5 6 7 8 9 10; do
  HANDOFF_SESSION="$(curl -fsS "$BASE_URL/dev/sessions/$HANDOFF_OPENID")"
  HANDOFF_TICKET="$(node -e 'const data=JSON.parse(process.argv[1]); console.log((data.session && data.session.demandTicket && data.session.demandTicket.id) || "")' "$HANDOFF_SESSION")"
  if [[ -n "$HANDOFF_TICKET" ]]; then
    break
  fi
  sleep 0.3
done
if [[ -z "${HANDOFF_TICKET:-}" ]]; then
  echo "handoff did not create a demand ticket" >&2
  echo "$HANDOFF_SESSION" >&2
  exit 1
fi
echo "handoff ticket=$HANDOFF_TICKET"

SILENCE_MS="$(json_get "$BASE_URL/dev/status" "data.sessionSilenceMs")"
if [[ "$SILENCE_MS" -le 5000 ]]; then
  echo "== silence shorter than 5s, waiting for scanner =="
  SILENCE_OPENID="openid_silence_${STAMP}"
  post_text "smoke-silence-$STAMP" "礼盒怎么卖" "$SILENCE_OPENID" >/dev/null
  sleep "$(node -e "console.log(Math.ceil(($SILENCE_MS + 1500) / 1000))")"
  curl -fsS -X POST "$BASE_URL/dev/scan-silence" >/dev/null
  SILENCE_SESSION="$(curl -fsS "$BASE_URL/dev/sessions/$SILENCE_OPENID")"
  SILENCE_TICKET="$(node -e 'const data=JSON.parse(process.argv[1]); console.log((data.session && data.session.demandTicket && data.session.demandTicket.id) || "")' "$SILENCE_SESSION")"
  if [[ -z "$SILENCE_TICKET" ]]; then
    echo "silence scanner did not create a demand ticket" >&2
    echo "$SILENCE_SESSION" >&2
    exit 1
  fi
  echo "silence ticket=$SILENCE_TICKET"
fi

echo "SMOKE OK"
