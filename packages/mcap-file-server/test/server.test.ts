// SPDX-License-Identifier: MPL-2.0

import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { createMcapServer } from "../src/server.js";

test("serves the current MCAP folder and the local app from one origin", async (t) => {
  const fixture = await mkdtemp(path.join(os.tmpdir(), "mcap-file-server-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const first = path.join(fixture, "first");
  const second = path.join(fixture, "second");
  const webRoot = path.join(fixture, "web");
  await Promise.all([first, second, webRoot].map((directory) => mkdir(directory)));
  await Promise.all([
    writeFile(path.join(first, "recording.mcap"), "first"),
    writeFile(path.join(second, "recording.mcap"), "second"),
    writeFile(path.join(second, "other.mcap"), "other"),
    writeFile(path.join(webRoot, "index.html"), "<title>MCAP Navigator</title>"),
  ]);

  let rootDir = first;
  const app = createMcapServer(() => rootDir, { webRoot });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
    listening.once("error", reject);
  });
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  const index = await fetch(base);
  assert.equal(index.status, 200);
  assert.equal(index.headers.get("Cross-Origin-Embedder-Policy"), "credentialless");

  const initial = await fetch(`${base}/api/tree`);
  assert.equal((await initial.json()).name, "first");
  assert.equal(initial.headers.get("Access-Control-Allow-Origin"), null);

  rootDir = second;
  const updated = await (await fetch(`${base}/api/tree`)).json();
  assert.equal(updated.name, "second");
  assert.deepEqual(updated.children.map(({ name }: { name: string }) => name), [
    "other.mcap",
    "recording.mcap",
  ]);

  const range = await fetch(`${base}/api/file/recording.mcap`, {
    headers: { Range: "bytes=0-2" },
  });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get("Content-Range"), "bytes 0-2/6");
  assert.equal(await range.text(), "sec");
});
