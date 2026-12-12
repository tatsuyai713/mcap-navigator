import { existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { createMcapServer } from "./server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..", "..");
const parentRoot = path.resolve(repoRoot, "..");
const envRoot = process.env.MCAP_ROOT ? path.resolve(process.env.MCAP_ROOT) : undefined;
const fallbackRoot =
  [path.resolve(parentRoot, "mcap-data"), path.resolve(repoRoot, "mcap-data")].find((candidate) =>
    existsSync(candidate),
  ) ?? path.resolve(repoRoot, "mcap-data");
const rootDir = path.resolve(envRoot ?? fallbackRoot);
const port = Number(process.env.PORT ?? 3100);

const app = createMcapServer(() => rootDir, { allowCrossOrigin: true });
app.listen(port, () => {
  const relRoot = path.relative(process.cwd(), rootDir).split(path.sep).join("/");
  console.log(`[mcap-file-server] listening on http://localhost:${port}`);
  console.log(`[mcap-file-server] MCAP root: ${relRoot || "."}`);
});
