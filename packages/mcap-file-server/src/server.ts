// SPDX-License-Identifier: MPL-2.0

import cors from "cors";
import express from "express";
import { createReadStream, existsSync, type Dirent, type Stats } from "fs";
import fs from "fs/promises";
import path from "path";

function resolveWithinRoot(rootDir: string, relPath: string) {
  const cleaned = relPath.replace(/^\/+/, "");
  const resolved = path.resolve(rootDir, cleaned);
  const relative = path.relative(rootDir, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Path escape detected");
  }
  return resolved;
}

type TreeNode = {
  name: string;
  path: string;
  type: "folder" | "file";
  children?: TreeNode[];
};

async function buildTree(dir: string, relBase: string): Promise<TreeNode[]> {
  let entries: Dirent[] = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const folders: TreeNode[] = [];
  const files: TreeNode[] = [];
  const fileNames = new Set(
    entries.filter((entry) => entry.isFile()).map((entry) => entry.name.toLowerCase()),
  );

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;

    const entryRel = relBase ? path.posix.join(relBase, entry.name) : entry.name;
    const entryAbs = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      const children = await buildTree(entryAbs, entryRel);
      if (children.length > 0) {
        folders.push({
          name: entry.name,
          path: entryRel,
          type: "folder",
          children,
        });
      }
      continue;
    }

    if (entry.isFile()) {
      const lowerName = entry.name.toLowerCase();
      if (lowerName.endsWith(".mcap")) {
        files.push({
          name: entry.name,
          path: entryRel,
          type: "file",
        });
        continue;
      }

      const mcapMarker = ".mcap.";
      const markerIndex = lowerName.indexOf(mcapMarker);
      if (markerIndex !== -1) {
        const baseLower = lowerName.slice(0, markerIndex + ".mcap".length);
        if (fileNames.has(baseLower)) {
          files.push({
            name: entry.name,
            path: entryRel,
            type: "file",
          });
        }
      }
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));

  return [...folders, ...files];
}

async function sendMcapFile(
  req: express.Request,
  res: express.Response,
  rootDir: string,
  relPath: string,
) {
  if (!relPath) {
    res.status(400).json({ error: "path is required" });
    return;
  }

  let filePath = "";
  try {
    filePath = resolveWithinRoot(rootDir, relPath);
  } catch {
    res.status(400).json({ error: "invalid path" });
    return;
  }

  let stat: Stats;
  try {
    stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      res.status(404).json({ error: "not a file" });
      return;
    }
  } catch {
    res.status(404).json({ error: "not found" });
    return;
  }

  res.setHeader(
    "Access-Control-Expose-Headers",
    "Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified",
  );
  res.setHeader("Accept-Ranges", "bytes");
  res.type("application/octet-stream");

  const size = stat.size;
  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
    if (!match) {
      res.status(416).setHeader("Content-Range", `bytes */${size}`).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= size) {
      res.status(416).setHeader("Content-Range", `bytes */${size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
    res.setHeader("Content-Length", String(end - start + 1));
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", String(size));
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

export function createMcapServer(
  getRootDir: () => string,
  { allowCrossOrigin = false, webRoot }: { allowCrossOrigin?: boolean; webRoot?: string } = {},
) {
  const app = express();
  if (allowCrossOrigin) {
    app.use(cors());
  }

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/config", (_req, res) => {
    res.json({
      rootDir: getRootDir(),
    });
  });

  app.get("/api/tree", async (_req, res) => {
    const rootDir = getRootDir();
    const children = await buildTree(rootDir, "");
    const tree: TreeNode = {
      name: path.basename(rootDir),
      path: "",
      type: "folder",
      children,
    };
    res.json(tree);
  });

  app.get<{ 0: string }>("/api/file/*", async (req, res) => {
    const relPath = typeof req.params[0] === "string" ? req.params[0] : "";
    await sendMcapFile(req, res, getRootDir(), relPath);
  });

  app.get("/api/file", async (req, res) => {
    const relPath = typeof req.query.path === "string" ? req.query.path : "";
    await sendMcapFile(req, res, getRootDir(), relPath);
  });

  if (webRoot != undefined) {
    app.use(
      express.static(webRoot, {
        setHeaders: (response) => {
          response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
          response.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
        },
      }),
    );
  }

  return app;
}
