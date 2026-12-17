#!/bin/bash
set -e

# Load .env
if [ -f .env ]; then
  set -a
  source .env
  set +a
else
  echo "❌ .env not found. Copy .env.example to .env first."
  exit 1
fi

# Validate required vars
if [ -z "$TARGET_URL" ] || [ -z "$NTFY_TOPIC" ] || [ -z "$PLAYWRIGHT_STORAGE_STATE_JSON" ]; then
  echo "❌ Missing required env vars in .env"
  exit 1
fi

INTERVAL=${1:-300}  # Default 5 minutes, or pass custom interval as first arg

echo "🔄 Altea Sniper Watch Mode"
echo "   Checking every ${INTERVAL}s"
echo "   Press Ctrl+C to stop"
echo ""

RUN=1
while true; do
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "🚀 Run #$RUN - $(date '+%Y-%m-%d %H:%M:%S')"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

  npm run sniper || echo "⚠️  Run failed or no spot available"

  NEXT_RUN=$(($(date +%s) + INTERVAL))
  NEXT_TIME=$(date -r $NEXT_RUN '+%H:%M:%S')

  echo ""
  echo "⏱️  Next run at $NEXT_TIME (waiting ${INTERVAL}s)..."
  echo ""

  sleep $INTERVAL
  RUN=$((RUN + 1))
done
