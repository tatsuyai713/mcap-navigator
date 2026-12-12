// SPDX-License-Identifier: MPL-2.0

import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { listRecordings, readSources, streamRecording } from "./cloud.js";

type TreeNode = {
  name: string;
  path: string;
  type: "folder" | "file";
  children?: TreeNode[];
  recording?: string;
};

async function localFiles(dir: string, prefix = "", files = new Map<string, number>()) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const name = prefix + entry.name;
    if (entry.isDirectory()) {
      await localFiles(path.join(dir, entry.name), name + "/", files);
    } else if (entry.isFile() && /\.mcap(?:\.|$)/i.test(entry.name)) {
      files.set(name, 0);
    }
  }
  return files;
}

function tree(name: string, files: Map<string, number>) {
  const root: TreeNode = { name, path: "", type: "folder", children: [] };
  const folders = new Map([["", root]]);
  const recordings = new Map<string, string>();
  for (const file of files.keys()) {
    if (/\.mcap$/i.test(file)) recordings.set(file.toLowerCase(), file);
  }
  for (const file of files.keys()) {
    const parts = file.split("/");
    const base = parts.pop()!;
    const target = /\.mcap$/i.test(base) ? file : file.replace(/(\.mcap)\.[^/]*$/i, "$1");
    const recording = files.has(target) ? target : recordings.get(target.toLowerCase());
    if (!recording) continue;
    let parent = root;
    for (const part of parts) {
      const key = parent.path ? parent.path + "/" + part : part;
      let folder = folders.get(key);
      if (!folder) {
        folder = { name: part, path: key, type: "folder", children: [] };
        parent.children!.push(folder);
        folders.set(key, folder);
      }
      parent = folder;
    }
    parent.children!.push({ name: base, path: file, type: "file", recording });
  }
  for (const folder of folders.values()) {
    folder.children!.sort((a, b) => b.type.localeCompare(a.type) || a.name.localeCompare(b.name));
  }
  return root;
}

export function createMcapServer(
  getRootDir: () => string | undefined,
  { webRoot, sources = readSources() }: { webRoot?: string; sources?: Map<string, string> } = {},
) {
  const app = express();
  const catalogs = new Map<string, Map<string, number>>();
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/config", (_req, res) =>
    res.json({ rootDir: getRootDir(), sources: [...sources.keys()] }),
  );

  app.get("/api/tree", async (req, res) => {
    const source = String(req.query.source ?? "");
    try {
      if (source) {
        const remote = sources.get(source);
        if (!remote) return res.sendStatus(404);
        const files = await listRecordings(remote);
        catalogs.set(source, files);
        return res.json(tree(source, files));
      }
      const root = getRootDir();
      if (!root) return res.json(tree("Open a local folder from File", new Map()));
      return res.json(tree(path.basename(root) || root, await localFiles(root)));
    } catch {
      return res
        .status(502)
        .json({
          error: source
            ? "Cannot list storage. Check rclone, the remote path and read permissions."
            : "Cannot read the local folder. Check the path and permissions.",
        });
    }
  });

  app.get(["/api/file/*", "/api/file"], async (req, res) => {
    const name = req.params[0] ?? req.query.path;
    if (
      typeof name !== "string" ||
      !/\.mcap$/i.test(name) ||
      name.split("/").some((part) => !part || part.startsWith("."))
    ) {
      return res.sendStatus(400);
    }
    const source = String(req.query.source ?? "");
    if (!source) {
      try {
        const directory = getRootDir();
        if (!directory) return res.sendStatus(404);
        const root = await fs.realpath(directory);
        const file = path.resolve(root, name);
        if (
          (await fs.realpath(file)) !== file ||
          !file.startsWith(path.join(root, path.sep)) ||
          !(await fs.stat(file)).isFile()
        ) {
          return res.sendStatus(404);
        }
        return res.sendFile(file, { dotfiles: "allow" }, (error) => {
          if (!error || res.destroyed) return;
          if (res.headersSent) {
            res.destroy();
            return;
          }
          const status = "statusCode" in error && typeof error.statusCode === "number"
            ? error.statusCode
            : 500;
          res.status(status).end();
        });
      } catch {
        return res.sendStatus(404);
      }
    }
    const remote = sources.get(source);
    const size = catalogs.get(source)?.get(name);
    if (!remote || size == undefined) return res.sendStatus(404);
    const ranges = req.range(size);
    if (
      ranges !== undefined &&
      (typeof ranges === "number" || ranges.type !== "bytes" || ranges.length !== 1)
    ) {
      return res.status(416).set("Content-Range", `bytes */${size}`).end();
    }
    const { start, end } = ranges?.[0] ?? { start: 0, end: size - 1 };
    if (ranges) res.status(206).set("Content-Range", `bytes ${start}-${end}/${size}`);
    const count = end - start + 1;
    res
      .type("application/octet-stream")
      .set("Accept-Ranges", "bytes")
      .set("Content-Length", String(count));
    if (req.method === "HEAD" || !count) return res.end();
    streamRecording(remote, name, start, count, res);
  });

  if (webRoot) {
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
