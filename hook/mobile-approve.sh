#!/usr/bin/env bash
# Claude Code PreToolUse hook — routes approval requests to mobile
# Reads JSON from stdin, POSTs to relay server, returns decision JSON

# Load .env from project directory if env vars not already set
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
if [ -f "$PROJECT_DIR/.env" ]; then
  set -a
  . "$PROJECT_DIR/.env"
  set +a
fi

SERVER_URL="${MOBILE_APPROVE_SERVER:-http://localhost:${PORT:-3000}}"
AUTH_TOKEN="${MOBILE_APPROVE_TOKEN:-$AUTH_TOKEN}"
TIMEOUT="${MOBILE_APPROVE_TIMEOUT:-300}"

# Read hook input from stdin
INPUT=$(cat)

# Extract tool name using python3 (available on macOS)
TOOL_NAME=$(echo "$INPUT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('tool_name',''))" 2>/dev/null)

# Auto-approve read-only tools locally — no server round-trip
case "$TOOL_NAME" in
  Read|Glob|Grep|WebSearch|WebFetch)
    echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"Auto-approved read-only tool"}}'
    exit 0
    ;;
esac

# Check for auth token
if [ -z "$AUTH_TOKEN" ]; then
  echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"MOBILE_APPROVE_TOKEN not set, falling back to terminal"}}'
  exit 0
fi

# Send to relay server (long-poll — blocks until mobile responds or timeout)
RESPONSE=$(curl -s -m "$TIMEOUT" \
  -X POST "${SERVER_URL}/api/approvals" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${AUTH_TOKEN}" \
  -d "$INPUT" 2>/dev/null)

CURL_EXIT=$?

# If server unreachable or timeout, fall back to normal Claude Code prompt
if [ $CURL_EXIT -ne 0 ] || [ -z "$RESPONSE" ]; then
  echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"Mobile approval server unreachable, falling back to terminal"}}'
  exit 0
fi

# Parse decision from server response
DECISION=$(echo "$RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin).get('decision','deny'))" 2>/dev/null)
REASON=$(echo "$RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin).get('reason','No reason provided'))" 2>/dev/null)

# Validate decision
case "$DECISION" in
  allow|deny|ask)
    ;;
  *)
    DECISION="ask"
    REASON="Unexpected response from server, falling back to terminal"
    ;;
esac

# Output hook response JSON
python3 -c "
import json, sys
out = {
    'hookSpecificOutput': {
        'hookEventName': 'PreToolUse',
        'permissionDecision': sys.argv[1],
        'permissionDecisionReason': sys.argv[2]
    }
}
print(json.dumps(out))
" "$DECISION" "$REASON"

exit 0
