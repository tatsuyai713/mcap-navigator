#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
ROOT="$("$PROJECT_ROOT/scripts/prepare-lichtblick.sh")"
if [[ -n "${MCAP_ROOT:-}" ]]; then
  if [[ "$MCAP_ROOT" != /* ]]; then
    MCAP_ROOT="$PWD/$MCAP_ROOT"
  fi
elif [[ ! -d "$PROJECT_ROOT/mcap-data" && -d "$PROJECT_ROOT/lichtblick/mcap-data" ]]; then
  MCAP_ROOT="$PROJECT_ROOT/lichtblick/mcap-data"
else
  MCAP_ROOT="$PROJECT_ROOT/mcap-data"
fi
export MCAP_ROOT
LOG_DIR="$PROJECT_ROOT/.dev-logs"

if [[ -x "$PROJECT_ROOT/lichtblick/.node/bin/node" ]]; then
  NODE_BIN="$PROJECT_ROOT/lichtblick/.node/bin/node"
elif [[ -x "$PROJECT_ROOT/.node/bin/node" ]]; then
  NODE_BIN="$PROJECT_ROOT/.node/bin/node"
else
  NODE_BIN="$(command -v node || true)"
fi

if [[ -z "$NODE_BIN" ]]; then
  echo "Node.js not found. Ensure it is installed and available."
  exit 1
fi

cd "$ROOT"
WEB_PORT="${WEB_PORT:-8080}"

"$NODE_BIN" --input-type=module - "$WEB_PORT" <<'JS'
import { createServer } from "node:net";

const webPort = Number(process.argv[2]);
if (!Number.isInteger(webPort) || webPort < 1 || webPort > 65535 || webPort === 3100) {
  console.error("WEB_PORT must be a port number from 1 to 65535 other than the API port (3100).");
  process.exit(1);
}

for (const [port, host] of [[webPort, "127.0.0.1"], [3100, undefined]]) {
  const server = createServer();
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, resolve);
    });
  } catch (error) {
    console.error(`Cannot listen on port ${port}: ${error.message}`);
    if (port === webPort) {
      console.error("To use another web port, set WEB_PORT when running scripts/dev-start.sh.");
    }
    process.exit(1);
  }
  await new Promise((resolve) => server.close(resolve));
}
JS

PATH="$(dirname "$NODE_BIN"):$PATH" corepack yarn install --immutable

mkdir -p "$LOG_DIR"

PORT=3100 nohup "$NODE_BIN" --import tsx packages/mcap-file-server/src/index.ts \
  > "$LOG_DIR/mcap-file-server.log" 2>&1 &
echo $! > "$LOG_DIR/mcap-file-server.pid"

nohup "$NODE_BIN" ./node_modules/.bin/webpack serve --mode development --progress \
  --config web/webpack.config.ts --host 127.0.0.1 --port "$WEB_PORT" \
  > "$LOG_DIR/web-dev-server.log" 2>&1 &
echo $! > "$LOG_DIR/web-dev-server.pid"

echo "Starting Web UI: http://127.0.0.1:$WEB_PORT/"
echo "Starting MCAP API: http://127.0.0.1:3100/api/health"
echo "MCAP server log: $LOG_DIR/mcap-file-server.log"
echo "Web dev server log: $LOG_DIR/web-dev-server.log"
