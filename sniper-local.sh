#!/bin/bash
set -e

# Load .env if it exists
if [ -f .env ]; then
  echo "📁 Loading .env..."
  set -a
  source .env
  set +a
else
  echo "⚠️  .env not found. Copy .env.example to .env and fill in your values."
  exit 1
fi

# Validate required vars
if [ -z "$TARGET_URL" ]; then
  echo "❌ TARGET_URL not set"
  exit 1
fi

if [ -z "$NTFY_TOPIC" ]; then
  echo "❌ NTFY_TOPIC not set"
  exit 1
fi

if [ -z "$SESSION_STATE_FILE" ]; then
  echo "❌ SESSION_STATE_FILE not set"
  exit 1
fi

echo "✅ Configuration loaded"
echo "   TARGET_URL: $TARGET_URL"
echo "   NTFY_TOPIC: $NTFY_TOPIC"
echo ""

# Run sniper
npm run sniper
