#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
TOKEN="${WECHAT_TOKEN:-local-dev-token}"
OPENID="${OPENID:-openid_local_tester}"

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

echo "== health =="
curl -fsS "$BASE_URL/health"
echo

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
  local ts nonce sig body
  ts="$(date +%s)"
  nonce="nonce-$msgid"
  sig="$(sign "$ts" "$nonce")"
  body="$(cat <<EOF
{"ToUserName":"gh_qinghe_workshop","FromUserName":"$OPENID","CreateTime":$ts,"MsgType":"text","Content":"$content","MsgId":"$msgid"}
EOF
)"
  curl -fsS -X POST "$BASE_URL/wechat?signature=$sig&timestamp=$ts&nonce=$nonce" \
    -H "Content-Type: application/json" \
    --data "$body"
}

echo "== POST first message =="
FIRST="$(post_text "smoke-msg-1" "你们卖什么产品")"
if [[ "$FIRST" != "success" ]]; then
  echo "POST did not return success: $FIRST" >&2
  exit 1
fi
echo "$FIRST"

echo "== wait for async stub reply =="
for _ in 1 2 3 4 5 6 7 8 9 10; do
  COUNT="$(curl -fsS "$BASE_URL/dev/outbox" | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.parse(d).count));')"
  if [[ "$COUNT" -ge 1 ]]; then
    break
  fi
  sleep 0.3
done
curl -fsS "$BASE_URL/dev/outbox"
echo

echo "== duplicate MsgId should not send a second reply =="
DUP="$(post_text "smoke-msg-1" "你们卖什么产品")"
if [[ "$DUP" != "success" ]]; then
  echo "duplicate POST did not return success: $DUP" >&2
  exit 1
fi
sleep 0.5
COUNT_AFTER_DUP="$(curl -fsS "$BASE_URL/dev/outbox" | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.parse(d).count));')"
if [[ "$COUNT_AFTER_DUP" != "1" ]]; then
  echo "dedup failed, outbox count=$COUNT_AFTER_DUP" >&2
  exit 1
fi
echo "dedup kept outbox at 1"

echo "== second turn reuses conversation_id =="
CONV1="$(curl -fsS "$BASE_URL/dev/conversations/$OPENID" | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.parse(d).conversationId || ""));')"
if [[ -z "$CONV1" ]]; then
  echo "missing conversation mapping after first turn" >&2
  exit 1
fi
post_text "smoke-msg-2" "那价格呢" >/dev/null
for _ in 1 2 3 4 5 6 7 8 9 10; do
  COUNT="$(curl -fsS "$BASE_URL/dev/outbox" | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.parse(d).count));')"
  if [[ "$COUNT" -ge 2 ]]; then
    break
  fi
  sleep 0.3
done
CONV2="$(curl -fsS "$BASE_URL/dev/conversations/$OPENID" | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.parse(d).conversationId || ""));')"
if [[ "$CONV1" != "$CONV2" ]]; then
  echo "conversation_id changed: $CONV1 -> $CONV2" >&2
  exit 1
fi
echo "conversation_id=$CONV2"
curl -fsS "$BASE_URL/dev/outbox"
echo
echo "SMOKE OK"
