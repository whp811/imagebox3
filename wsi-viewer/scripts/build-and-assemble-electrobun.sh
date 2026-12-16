#!/usr/bin/env bash
# One-shot: build Electrobun artifacts for this host, then assemble the USB folder.
# macOS only builds the macOS Electrobun target (see scripts/electrobun-cli-build.cjs).
# To add Windows to the USB folder, copy a Windows Electrobun zip into artifacts-electrobun/
# or set ELECTROBUN_WIN_ZIP, then rerun with ELECTROBUN_SKIP_BUILD=1.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# USB assembly expects a Windows .exe unless SKIP_WIN=1 (see assemble-usb-electrobun-production.sh).
if [ "$(uname -s 2>/dev/null || true)" = "Darwin" ] && [ "${SKIP_WIN+set}" != set ]; then
  export SKIP_WIN=1
fi

NODE_BIN="${NODE_BIN:-node}"
if ! "$NODE_BIN" --version >/dev/null 2>&1; then
  echo "Install Node.js or set NODE_BIN to its executable." >&2
  exit 1
fi

VITE_CLI="$ROOT/node_modules/vite/bin/vite.js"
ELECTROBUN_CLI="$ROOT/node_modules/electrobun/bin/electrobun.cjs"

if [ ! -f "$VITE_CLI" ] || [ ! -f "$ELECTROBUN_CLI" ]; then
  echo "Missing node_modules. Run npm install in $ROOT first."
  exit 1
fi

if [ "${ELECTROBUN_SKIP_BUILD:-}" != "1" ]; then
  "$NODE_BIN" "$ROOT/scripts/ensure-electrobun-mac-iconset.cjs"
  "$NODE_BIN" "$VITE_CLI" build --config "$ROOT/vite.config.electrobun.ts"

  "$NODE_BIN" "$ROOT/scripts/electrobun-cli-build.cjs"
fi

python3 "$ROOT/scripts/inline-start-here-assets.py"
bash "$ROOT/scripts/assemble-usb-electrobun-production.sh"
