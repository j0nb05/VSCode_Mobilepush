#!/usr/bin/env bash
# Simulate a Claude Code PreToolUse hook call for testing

SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# Load env
if [ -f "$SCRIPT_DIR/.env" ]; then
  export $(grep -v '^#' "$SCRIPT_DIR/.env" | xargs)
fi

export MOBILE_APPROVE_TOKEN="$AUTH_TOKEN"
export MOBILE_APPROVE_SERVER="http://localhost:3000"

echo "Simulating a Bash tool approval request..."
echo "Approve or deny on your phone, then check the output here."
echo ""

echo '{"session_id":"test-session-123","tool_name":"Bash","tool_input":{"command":"echo hello world","description":"Print hello world"},"cwd":"/tmp","hook_event_name":"PreToolUse"}' \
  | bash "$SCRIPT_DIR/hook/mobile-approve.sh"

echo ""
echo "Done."
