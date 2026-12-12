#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
ROOT="$("$PROJECT_ROOT/scripts/build-path.sh")"
case "$(uname -s)" in
  Linux) ELECTRON="$ROOT/node_modules/electron/dist/electron" ;;
  Darwin) ELECTRON="$ROOT/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ;;
  *)
    echo "This launcher supports Linux and macOS." >&2
    exit 1
    ;;
esac

if [[ ! -x "$ELECTRON" || ! -f "$ROOT/web/.webpack-local/index.html" ||
      ! -f "$ROOT/packages/mcap-file-server/dist/server.js" ]]; then
  echo "Run scripts/install-local-app.sh to build and install MCAP Navigator." >&2
  exit 1
fi

unset ELECTRON_RUN_AS_NODE
exec "$ELECTRON" "$ROOT/desktop/mcap-navigator.mjs" "$@"
