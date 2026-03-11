#!/usr/bin/env bash
# Sets up the Mobile Approval system:
# 1. Generates auth token if not set
# 2. Generates VAPID keys
# 3. Configures Claude Code hook in ~/.claude/settings.json

set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$PROJECT_DIR/.env"
HOOK_SCRIPT="$PROJECT_DIR/hook/mobile-approve.sh"
CLAUDE_SETTINGS="$HOME/.claude/settings.json"

echo "=== Mobile Approval Setup ==="
echo ""

# 1. Generate auth token
if grep -q "^AUTH_TOKEN=" "$ENV_FILE" 2>/dev/null; then
  echo "[ok] Auth token already exists in .env"
  AUTH_TOKEN=$(grep "^AUTH_TOKEN=" "$ENV_FILE" | cut -d= -f2)
else
  AUTH_TOKEN=$(openssl rand -hex 32)
  echo "AUTH_TOKEN=$AUTH_TOKEN" >> "$ENV_FILE"
  echo "[ok] Generated auth token"
fi

# 2. Ensure PORT is set
if ! grep -q "^PORT=" "$ENV_FILE" 2>/dev/null; then
  echo "PORT=3000" >> "$ENV_FILE"
fi

# 3. Ensure VAPID email is set
if ! grep -q "^VAPID_EMAIL=" "$ENV_FILE" 2>/dev/null; then
  echo "VAPID_EMAIL=mailto:admin@example.com" >> "$ENV_FILE"
fi

# 4. Generate VAPID keys
if grep -q "^VAPID_PUBLIC_KEY=" "$ENV_FILE" 2>/dev/null; then
  echo "[ok] VAPID keys already exist"
else
  echo "[..] Generating VAPID keys..."
  # Find node binary
  NODE_BIN=$(which node 2>/dev/null || find /opt/homebrew -name "node" -type f 2>/dev/null | head -1 || echo "node")
  "$NODE_BIN" "$PROJECT_DIR/scripts/generate-vapid.js"
  echo "[ok] VAPID keys generated"
fi

# 5. Make hook script executable
chmod +x "$HOOK_SCRIPT"
echo "[ok] Hook script is executable"

# 6. Configure Claude Code hook
echo ""
echo "[..] Configuring Claude Code hook..."

mkdir -p "$HOME/.claude"

# Hook script loads its own .env, so no need to pass env vars in command
HOOK_CMD="$HOOK_SCRIPT"

if [ -f "$CLAUDE_SETTINGS" ]; then
  # Check if hooks already configured
  if python3 -c "
import json, sys
with open('$CLAUDE_SETTINGS') as f:
    s = json.load(f)
hooks = s.get('hooks', {})
pre = hooks.get('PreToolUse', [])
for entry in pre:
    for h in entry.get('hooks', []):
        if 'mobile-approve' in h.get('command', ''):
            print('exists')
            sys.exit(0)
print('not_found')
" 2>/dev/null | grep -q "exists"; then
    echo "[ok] Hook already configured in settings"
  else
    # Add hook to existing settings
    python3 -c "
import json
with open('$CLAUDE_SETTINGS') as f:
    s = json.load(f)
if 'hooks' not in s:
    s['hooks'] = {}
if 'PreToolUse' not in s['hooks']:
    s['hooks']['PreToolUse'] = []
s['hooks']['PreToolUse'].append({
    'hooks': [{
        'type': 'command',
        'command': '''$HOOK_CMD''',
        'timeout': 300
    }]
})
with open('$CLAUDE_SETTINGS', 'w') as f:
    json.dump(s, f, indent=2)
print('[ok] Hook added to ' + '$CLAUDE_SETTINGS')
"
  fi
else
  # Create new settings file
  python3 -c "
import json
s = {
    'hooks': {
        'PreToolUse': [{
            'hooks': [{
                'type': 'command',
                'command': '''$HOOK_CMD''',
                'timeout': 300
            }]
        }]
    }
}
with open('$CLAUDE_SETTINGS', 'w') as f:
    json.dump(s, f, indent=2)
print('[ok] Created ' + '$CLAUDE_SETTINGS' + ' with hook config')
"
fi

echo ""
echo "=== Setup Complete ==="
echo ""
echo "To start the server:"
echo "  cd $PROJECT_DIR"
echo "  npm start"
echo ""
echo "Then scan the QR code on your phone to connect."
echo ""
