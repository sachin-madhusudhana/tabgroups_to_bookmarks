#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# build.sh  —  Package Chrome & Firefox extension builds
#
# Usage:
#   chmod +x build.sh
#   ./build.sh
#
# Output:
#   dist/tab-groups-bookmarks-chrome.zip   ← load unpacked or submit to CWS
#   dist/tab-groups-bookmarks-firefox.zip  ← submit to AMO (addons.mozilla.org)
# ─────────────────────────────────────────────────────────────────────────────

set -e

DIST="dist"
CHROME_SRC="chrome"
FIREFOX_SRC="firefox"
CHROME_ZIP="$DIST/tab-groups-bookmarks-chrome.zip"
FIREFOX_ZIP="$DIST/tab-groups-bookmarks-firefox.zip"

echo "🔨 Building Tab Groups → Bookmarks extension packs…"
echo ""

mkdir -p "$DIST"

# ── Chrome ────────────────────────────────────────────────────────────────────
echo "📦  Packaging Chrome extension…"
rm -f "$CHROME_ZIP"
(cd "$CHROME_SRC" && zip -r -q "../$CHROME_ZIP" . --exclude "*.DS_Store")
echo "    ✓  $CHROME_ZIP"

# ── Firefox ───────────────────────────────────────────────────────────────────
echo "📦  Packaging Firefox extension…"
rm -f "$FIREFOX_ZIP"
(cd "$FIREFOX_SRC" && zip -r -q "../$FIREFOX_ZIP" . --exclude "*.DS_Store")
echo "    ✓  $FIREFOX_ZIP"

echo ""
echo "✅  Done! Packages saved to ./$DIST/"
echo ""
echo "  Chrome  → Load unpacked from ./$CHROME_SRC/"
echo "            or submit $CHROME_ZIP to the Chrome Web Store"
echo ""
echo "  Firefox → Load temporary add-on from ./$FIREFOX_SRC/manifest.json"
echo "            or submit $FIREFOX_ZIP to addons.mozilla.org (AMO)"
