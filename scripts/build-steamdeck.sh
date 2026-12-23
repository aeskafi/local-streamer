#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

cd "$PROJECT_DIR"

VERSION="$(node -p "require('./package.json').version")"
RELEASE_VER_DIR="$PROJECT_DIR/release/$VERSION"
OUT_DIR="$PROJECT_DIR/release/steam-deck"

SKIP_BUILD=false
for arg in "$@"; do
  if [ "$arg" = "--skip-build" ]; then
    SKIP_BUILD=true
  fi
done

echo "============================================================"
echo "[LocalStreamer] Building Steam Deck (Linux x64) package v$VERSION"
echo "============================================================"

if [ "$SKIP_BUILD" = "false" ]; then
  echo "[1/3] Building renderer & Electron main bundle..."
  npm run build

  echo "[2/3] Packaging standalone Linux x64 AppImage..."
  node scripts/prepare-ffmpeg.cjs --platform linux --arch x64
  npx electron-builder --linux AppImage --x64 --publish never
else
  echo "[1-2/3] Reusing prebuilt AppImage in $RELEASE_VER_DIR (--skip-build)"
fi

APPIMAGE_SRC=""
for candidate in \
  "$RELEASE_VER_DIR/LocalStreamer-${VERSION}-linux-x86_64.AppImage" \
  "$RELEASE_VER_DIR/LocalStreamer-${VERSION}-linux-x64.AppImage"; do
  if [ -f "$candidate" ]; then
    APPIMAGE_SRC="$candidate"
    break
  fi
done
if [ -z "$APPIMAGE_SRC" ]; then
  APPIMAGE_SRC="$(find "$RELEASE_VER_DIR" -maxdepth 1 -type f -name 'LocalStreamer-*.AppImage' ! -name '*arm64*' ! -name '*aarch64*' | head -n 1 || true)"
fi
if [ -z "$APPIMAGE_SRC" ] || [ ! -f "$APPIMAGE_SRC" ]; then
  echo "[LocalStreamer] ERROR: Built Linux x64 AppImage not found in $RELEASE_VER_DIR" >&2
  exit 1
fi

APPIMAGE_NAME="$(basename "$APPIMAGE_SRC")"

echo "[3/3] Assembling Steam Deck transfer folder at $OUT_DIR..."
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

cp "$APPIMAGE_SRC" "$OUT_DIR/$APPIMAGE_NAME"
chmod +x "$OUT_DIR/$APPIMAGE_NAME"

cp "$PROJECT_DIR/build/icon.png" "$OUT_DIR/icon.png"

cat > "$OUT_DIR/launch-steamdeck.sh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPIMAGE="$(find "$SCRIPT_DIR" -maxdepth 1 -type f -name 'LocalStreamer-*.AppImage' | head -n 1 || true)"
LOG_FILE="/tmp/local-streamer-steamdeck.log"

export PATH="$HOME/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/bin:/bin:$PATH"

if [ -z "$APPIMAGE" ] || [ ! -f "$APPIMAGE" ]; then
  echo "[LocalStreamer] ERROR: AppImage not found in $SCRIPT_DIR" | tee "$LOG_FILE" >&2
  if command -v kdialog >/dev/null 2>&1; then
    kdialog --title "LocalStreamer Error" --error "LocalStreamer AppImage not found in:\n$SCRIPT_DIR" || true
  fi
  exit 1
fi

chmod +x "$APPIMAGE" 2>/dev/null || true

# Fall back to extract-and-run if FUSE2 is unavailable on SteamOS
has_fuse2() {
  [ -e /dev/fuse ] || return 1
  if command -v ldconfig >/dev/null 2>&1 && ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
    return 0
  fi
  [ -e /usr/lib/libfuse.so.2 ] || [ -e /usr/lib64/libfuse.so.2 ] || [ -e /usr/lib/x86_64-linux-gnu/libfuse.so.2 ]
}

if ! has_fuse2; then
  export APPIMAGE_EXTRACT_AND_RUN=1
fi

exec "$APPIMAGE" --no-sandbox "$@" >>"$LOG_FILE" 2>&1
EOF
chmod +x "$OUT_DIR/launch-steamdeck.sh"

cat > "$OUT_DIR/Local Streamer.desktop" << 'EOF'
[Desktop Entry]
Type=Application
Version=1.0
Name=Local Streamer
GenericName=Multi-Target Live Broadcast Studio
Comment=Launch LocalStreamer Studio (YouTube, Twitch, Kick & RTMP) on Steam Deck
Exec=sh -c "RAW=\\"\\$1\\"; RAW=\\"\\${RAW#file://}\\"; DIR=\\$(dirname \\"\\$RAW\\"); if [ -x \\"\\$DIR/launch-steamdeck.sh\\" ]; then exec \\"\\$DIR/launch-steamdeck.sh\\"; else exec \\"\\$HOME/Applications/LocalStreamer/launch-steamdeck.sh\\"; fi" _ %k
Icon=/home/deck/Applications/LocalStreamer/icon.png
Terminal=false
Categories=AudioVideo;Video;Recorder;
StartupNotify=true
StartupWMClass=local-streamer
EOF
chmod +x "$OUT_DIR/Local Streamer.desktop"

cat > "$OUT_DIR/install-steamdeck.sh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail

SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="$HOME/Applications/LocalStreamer"
DESKTOP_DIR="${XDG_DESKTOP_DIR:-$HOME/Desktop}"
APPS_DIR="$HOME/.local/share/applications"

APPIMAGE_SRC="$(find "$SRC_DIR" -maxdepth 1 -type f -name 'LocalStreamer-*.AppImage' | head -n 1 || true)"
if [ -z "$APPIMAGE_SRC" ] || [ ! -f "$APPIMAGE_SRC" ]; then
  echo "ERROR: LocalStreamer AppImage not found next to install-steamdeck.sh" >&2
  exit 1
fi
APPIMAGE_NAME="$(basename "$APPIMAGE_SRC")"

mkdir -p "$INSTALL_DIR" "$DESKTOP_DIR" "$APPS_DIR"

rm -f "$INSTALL_DIR"/LocalStreamer-*.AppImage
cp -f "$APPIMAGE_SRC" "$INSTALL_DIR/$APPIMAGE_NAME"
cp -f "$SRC_DIR/launch-steamdeck.sh" "$INSTALL_DIR/launch-steamdeck.sh"
cp -f "$SRC_DIR/icon.png" "$INSTALL_DIR/icon.png"
chmod +x "$INSTALL_DIR/$APPIMAGE_NAME" "$INSTALL_DIR/launch-steamdeck.sh"

DESKTOP_CONTENT="[Desktop Entry]
Type=Application
Version=1.0
Name=Local Streamer
GenericName=Multi-Target Live Broadcast Studio
Comment=Launch LocalStreamer Studio (YouTube, Twitch, Kick & RTMP)
Exec=$INSTALL_DIR/launch-steamdeck.sh
Path=$INSTALL_DIR
Icon=$INSTALL_DIR/icon.png
Terminal=false
Categories=AudioVideo;Video;Recorder;
StartupNotify=true
StartupWMClass=local-streamer
"

printf '%s' "$DESKTOP_CONTENT" > "$DESKTOP_DIR/Local Streamer.desktop"
printf '%s' "$DESKTOP_CONTENT" > "$APPS_DIR/local-streamer.desktop"
chmod +x "$DESKTOP_DIR/Local Streamer.desktop" "$APPS_DIR/local-streamer.desktop"

if command -v gio >/dev/null 2>&1; then
  gio set "$DESKTOP_DIR/Local Streamer.desktop" metadata::trusted true 2>/dev/null || true
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" 2>/dev/null || true
fi

echo "LocalStreamer installed to: $INSTALL_DIR"
echo "Desktop shortcut created:   $DESKTOP_DIR/Local Streamer.desktop"
echo "App menu entry created:     $APPS_DIR/local-streamer.desktop"

if command -v kdialog >/dev/null 2>&1 && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  kdialog --title "LocalStreamer Installed" --msgbox "LocalStreamer has been installed to:\n$INSTALL_DIR\n\nDesktop shortcut & Application Menu entry are ready!" || true
fi
EOF
chmod +x "$OUT_DIR/install-steamdeck.sh"

cat > "$OUT_DIR/README-STEAMDECK.txt" << EOF
LocalStreamer Studio v$VERSION — Steam Deck Edition (Linux x64)
===============================================================

What is in this folder:
  - $APPIMAGE_NAME      Standalone app (includes bundled FFmpeg & FFprobe)
  - launch-steamdeck.sh         SteamOS-safe launcher (--no-sandbox + FUSE fallback)
  - Local Streamer.desktop      Desktop shortcut file
  - install-steamdeck.sh        One-click installer for Steam Deck
  - icon.png                    Application icon (512x512)

How to install on Steam Deck (Desktop Mode):
  1. Copy this entire folder to your Steam Deck (e.g. Downloads or USB).
  2. Open the folder in Dolphin and run:
       bash install-steamdeck.sh
     (or right-click install-steamdeck.sh -> Run in Konsole)
  3. This installs LocalStreamer into ~/Applications/LocalStreamer and creates:
       - ~/Desktop/Local Streamer.desktop
       - Application Menu entry ("Local Streamer")

Optional — Add to Steam (Gaming Mode):
  - Right-click "Local Streamer.desktop" on your Desktop -> "Add to Steam"
    (or in Steam: Games -> Add a Non-Steam Game -> browse to ~/Applications/LocalStreamer/launch-steamdeck.sh).
EOF

echo "============================================================"
echo "[LocalStreamer] Steam Deck bundle ready:"
ls -lh "$OUT_DIR"
echo "============================================================"
