#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"

platform="$(uname -s)"
case "$platform" in
  Linux) electron_executable="node_modules/electron/dist/electron" ;;
  Darwin) electron_executable="node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ;;
  *)
    echo "This installer supports Linux and macOS." >&2
    exit 1
    ;;
esac

ROOT="$("$PROJECT_ROOT/scripts/prepare-lichtblick.sh")"
cd "$ROOT"
corepack yarn install --immutable
if [[ ! -x "$electron_executable" ]]; then
  corepack yarn install-electron
fi
corepack yarn workspace @lichtblick/mcap-file-server build
MCAP_LOCAL_APP_BUILD=1 corepack yarn web:build:dev

if [[ "$platform" == Darwin ]]; then
  exec node "$PROJECT_ROOT/scripts/install-macos.mjs" "$ROOT"
fi

node "$PROJECT_ROOT/scripts/configure-linux-sandbox.mjs" "$ROOT/$electron_executable"

node --input-type=module - "$PROJECT_ROOT" "$ROOT" <<'JS'
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const [projectRoot, buildRoot] = process.argv.slice(2);
const dataHome = process.env.XDG_DATA_HOME || path.join(homedir(), ".local", "share");
const applications = path.join(dataHome, "applications");
const destination = path.join(applications, "io.github.tatsuyai713.mcap-navigator.desktop");
const temporary = `${destination}.${process.pid}.tmp`;

function desktopValue(value) {
  return value.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r");
}

const launcher = path.join(projectRoot, "scripts", "mcap-app.sh");
// Exec arguments use a second layer of escaping after desktop-entry string parsing.
function desktopCommand(file) {
  return desktopValue(file.replace(/[\\`"$]/g, "\\$&").replaceAll("%", "%%"));
}
const desktopEntry = [
  "[Desktop Entry]",
  "Type=Application",
  "Name=MCAP Navigator",
  "Comment=Open and inspect local MCAP recordings",
  `Exec="${desktopCommand(launcher)}"`,
  `Icon=${desktopValue(path.join(buildRoot, "web", ".webpack-local", "apple-touch-icon.png"))}`,
  "Terminal=false",
  "Categories=Science;Engineering;",
  "StartupWMClass=mcap-navigator",
  "",
].join("\n");

await mkdir(applications, { recursive: true });
await writeFile(temporary, desktopEntry, { flag: "wx" });
await rename(temporary, destination);

// Retire the old launcher ID so GNOME stops using its cached submodule path.
const legacy = path.join(applications, "mcap-navigator.desktop");
const oldEntry = await readFile(legacy, "utf8").catch((error) => {
  if (error.code !== "ENOENT") {
    throw error;
  }
  return "";
});
const previousLaunchers = [launcher, path.join(projectRoot, "lichtblick", "scripts", "mcap-app.sh")];
if (
  oldEntry.split("\n").includes("Name=MCAP Navigator") &&
  previousLaunchers.some((file) => oldEntry.split("\n").includes(`Exec="${desktopCommand(file)}"`))
) {
  await unlink(legacy);
}
console.log(`Installed MCAP Navigator: ${destination}`);
JS
