#!/bin/bash
set -e

# Load .env
if [ -f .env ]; then
  echo "📁 Loading .env..."
  set -a
  source .env
  set +a
else
  echo "⚠️  .env not found. Copy .env.example to .env first."
  exit 1
fi

# Validate required vars
if [ -z "$NTFY_TOPIC" ]; then
  echo "❌ NTFY_TOPIC not set"
  exit 1
fi

if [ -z "$SESSION_STATE_FILE" ]; then
  echo "❌ SESSION_STATE_FILE not set"
  exit 1
fi

echo "✅ Configuration loaded"
echo "   NTFY_TOPIC: $NTFY_TOPIC"
echo "   BOOKINGS: bookings.json"
echo ""

# Run multi-sniper
npm run sniper:multi
