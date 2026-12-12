#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
UPSTREAM="$PROJECT_ROOT/lichtblick"
if [[ "$(git -C "$UPSTREAM" rev-parse --show-toplevel 2>/dev/null || true)" != "$UPSTREAM" ]]; then
  echo "Initialize Lichtblick with git submodule update --init --recursive." >&2
  exit 1
fi

REVISION="$(git -C "$UPSTREAM" rev-parse HEAD)"
printf '%s\n' "$PROJECT_ROOT/.mcap-build/lichtblick-$REVISION"
