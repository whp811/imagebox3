#!/usr/bin/env bash
# Collect platform builds under .wsi-usb/ and put the launchers at the drive root.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/dist"
OUT="${UNIVERSAL_OUT:-$ROOT/release/WSI-Hive-universal}"
PACK="$ROOT/packaging/universal"

if [ ! -d "$SRC" ]; then
  echo "Missing $SRC. Build the platform apps with npm run dist first."
  exit 1
fi

# Reusing a previous handout can mix slides and profiles from different recipients.
mkdir -p "$OUT"
if [ -n "$(find "$OUT" -mindepth 1 -maxdepth 1 -print -quit)" ]; then
  echo "Choose an empty UNIVERSAL_OUT folder to avoid mixing handouts." >&2
  exit 1
fi
python_bin=python3
case "$(uname -s)" in
  MINGW*|MSYS*) python_bin=python ;;
esac
"$python_bin" "$ROOT/scripts/inline-start-here-assets.py" --universal "$OUT/Start Here.html"
cp -f "$PACK/README.txt" "$OUT/"
if [ "$(uname -s 2>/dev/null || true)" = "Darwin" ] && [ -f "$OUT/Start Here.html" ]; then
  "$ROOT/scripts/apply-start-here-icon.sh" "$OUT/Start Here.html" "$ROOT/start-here-assets/start-here-file-icon.png" || true
fi
cp -f "$PACK/WSI-Hive-Windows.bat" "$OUT/"
cp -f "$PACK/WSI-Hive-macOS.command" "$OUT/"
cp -f "$ROOT/packaging/usb-production/Launch-WSI-Hive-Windows.hta" "$OUT/" 2>/dev/null || true
cp -R "$ROOT/packaging/usb-production/Launch-WSI-Hive-Mac.app" "$OUT/" 2>/dev/null || true
chmod +x "$OUT/Launch-WSI-Hive-Mac.app/Contents/MacOS/Launch-WSI-Hive-Mac" 2>/dev/null || true
cp -f "$PACK/WSI-Hive-Linux.sh" "$OUT/"
mkdir -p "$OUT/Slides"
cp "$ROOT/Slides/PUT-SLIDES-HERE.txt" "$OUT/Slides/"
cp -R "$PACK/.wsi-usb" "$OUT/"
mkdir -p "$OUT/.wsi-usb/win" "$OUT/.wsi-usb/linux" "$OUT/.wsi-usb/mac"

for d in "$SRC"/mac*; do
  if [ -d "$d" ]; then
    find "$d" -maxdepth 2 -name "*.app" -exec cp -R {} "$OUT/.wsi-usb/mac/" \; 2>/dev/null || true
  fi
done

# Exclude Windows installers.
find "$SRC" -maxdepth 1 -name "*portable*.exe" -exec cp {} "$OUT/.wsi-usb/win/" \; 2>/dev/null || true

find "$SRC" -maxdepth 1 -name "*.AppImage" -exec cp {} "$OUT/.wsi-usb/linux/" \; 2>/dev/null || true

chmod +x "$OUT/WSI-Hive-macOS.command" "$OUT/WSI-Hive-Linux.sh" 2>/dev/null || true
chmod +x "$OUT/.wsi-usb/launch-mac.sh" "$OUT/.wsi-usb/launch-linux.sh" 2>/dev/null || true

# The Windows launcher hides this folder on first use.
if [ "$(uname -s 2>/dev/null || true)" = "Darwin" ] && [ -d "$OUT/.wsi-usb" ]; then
  chflags hidden "$OUT/.wsi-usb" 2>/dev/null || true
fi

echo "Assembled: $OUT"
echo "Verify the platform launchers and Slides folder before distribution."
ls -la "$OUT"
