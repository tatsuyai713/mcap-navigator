#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
UPSTREAM="$PROJECT_ROOT/lichtblick"
BUILD_DIR="$("$PROJECT_ROOT/scripts/build-path.sh")"
REVISION="${BUILD_DIR##*/lichtblick-}"
PATCH="$PROJECT_ROOT/integration/lichtblick.patch"
BUILD_ROOT="$(dirname "$BUILD_DIR")"

mkdir -p "$BUILD_ROOT"
LOCK="$BUILD_ROOT/.preparing"
if ! mkdir "$LOCK" 2>/dev/null; then
  echo "Another process is preparing the Lichtblick build in $BUILD_ROOT." >&2
  exit 1
fi
STAGE=""
cleanup() {
  if [[ -n "$STAGE" ]]; then
    rm -rf "$STAGE"
  fi
  rmdir "$LOCK"
}
trap cleanup EXIT
STAGE="$(mktemp -d "$BUILD_ROOT/stage.XXXXXX")"

# Apply the integration to pristine files before copying them into the build.
mkdir "$STAGE/upstream"
git -C "$UPSTREAM" archive "$REVISION" | tar -xf - -C "$STAGE/upstream"
if ! GIT_CEILING_DIRECTORIES="$STAGE" git -C "$STAGE/upstream" apply "$PATCH"; then
  echo "Update integration/lichtblick.patch for Lichtblick $REVISION." >&2
  exit 1
fi

if [[ -d "$BUILD_DIR" ]]; then
  cp -a "$STAGE/upstream/." "$BUILD_DIR/"
else
  mv "$STAGE/upstream" "$BUILD_DIR"
fi
for package in mcap-file-server mcap-portal; do
  source="$PROJECT_ROOT/packages/$package"
  destination="$BUILD_DIR/packages/$package"
  mkdir -p "$destination"
  # Replace authored files while keeping any Yarn-managed dependencies in the workspace.
  rm -rf "$destination/src" "$destination/test"
  cp "$source/package.json" "$source/tsconfig.json" "$destination/"
  cp -R "$source/src" "$destination/"
  if [[ -d "$source/test" ]]; then
    cp -R "$source/test" "$destination/"
  fi
done
cp "$PROJECT_ROOT/desktop/mcap-navigator.mjs" "$BUILD_DIR/desktop/"
printf '%s\n' "$BUILD_DIR"
