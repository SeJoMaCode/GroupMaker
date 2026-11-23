#!/usr/bin/env bash
# Runs tests/ui.html in headless Chromium and prints PASS/FAIL lines.
# Needs network access for the SheetJS CDN. Set CHROMIUM to override the binary.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8765}"
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 0.5
OUT=$("${CHROMIUM:-chromium}" --headless --disable-gpu --no-sandbox \
    --virtual-time-budget=30000 --dump-dom "http://127.0.0.1:$PORT/tests/ui.html" 2>/dev/null)
echo "$OUT" | sed -n '/<pre id="log">/,/<\/pre>/p' | sed 's/<[^>]*>//g'
echo "$OUT" | grep -q '<div id="done">ALL PASSED</div>'
