#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"

if [[ "$(uname -s)" != Linux ]]; then
  echo "This installer registers MCAP Navigator in the Linux application menu." >&2
  exit 1
fi

ROOT="$("$PROJECT_ROOT/scripts/prepare-lichtblick.sh")"
cd "$ROOT"
corepack yarn install --immutable
if [[ ! -x node_modules/electron/dist/electron ]]; then
  corepack yarn install-electron
fi
corepack yarn workspace @lichtblick/mcap-file-server build
MCAP_LOCAL_APP_BUILD=1 corepack yarn web:build:dev

node --input-type=module - "$PROJECT_ROOT" "$ROOT" <<'JS'
import { mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const [projectRoot, buildRoot] = process.argv.slice(2);
const dataHome = process.env.XDG_DATA_HOME || path.join(homedir(), ".local", "share");
const applications = path.join(dataHome, "applications");
const destination = path.join(applications, "mcap-navigator.desktop");
const temporary = `${destination}.${process.pid}.tmp`;

function desktopValue(value) {
  return value.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r");
}

const launcher = path.join(projectRoot, "scripts", "mcap-app.sh");
// Exec arguments use a second layer of escaping after desktop-entry string parsing.
const command = launcher.replace(/[\\`"$]/g, "\\$&").replaceAll("%", "%%");
const desktopEntry = [
  "[Desktop Entry]",
  "Type=Application",
  "Name=MCAP Navigator",
  "Comment=Open and inspect local MCAP recordings",
  `Exec="${desktopValue(command)}"`,
  `Icon=${desktopValue(path.join(buildRoot, "web", ".webpack-local", "apple-touch-icon.png"))}`,
  "Terminal=false",
  "Categories=Science;Engineering;",
  "StartupWMClass=mcap-navigator",
  "",
].join("\n");

await mkdir(applications, { recursive: true });
await writeFile(temporary, desktopEntry, { flag: "wx" });
await rename(temporary, destination);
console.log(`Installed MCAP Navigator: ${destination}`);
JS
