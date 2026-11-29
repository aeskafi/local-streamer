#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ICON_PATH="$PROJECT_DIR/build/icon.png"
LOG_FILE="/tmp/local-streamer-launch.log"

# Ensure Linuxbrew, local bin, and standard paths are available when launched from KDE Desktop
export PATH="/home/linuxbrew/.linuxbrew/bin:/home/linuxbrew/.linuxbrew/sbin:$HOME/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/bin:/bin:$PATH"

cd "$PROJECT_DIR"

exec > >(tee "$LOG_FILE") 2>&1
echo "=========================================================="
echo "[LocalStreamer] Launch started at $(date '+%Y-%m-%d %H:%M:%S')"
echo "=========================================================="

if command -v notify-send >/dev/null 2>&1; then
  notify-send -i "$ICON_PATH" -a "LocalStreamer Studio" -t 2500 \
    "LocalStreamer Studio" "Building latest version (~3s) and launching..." || true
fi

echo "[LocalStreamer] Building latest renderer & Electron bundle..."
if ! npm run build; then
  echo "[LocalStreamer] ERROR: Build failed. Check $LOG_FILE"
  if command -v kdialog >/dev/null 2>&1; then
    kdialog --title "LocalStreamer Build Error" --error "Failed to build LocalStreamer Studio.\nSee $LOG_FILE for details." || true
  fi
  exit 1
fi

echo "[LocalStreamer] Build complete. Launching LocalStreamer Studio..."
exec node "$PROJECT_DIR/scripts/run-electron.cjs"
