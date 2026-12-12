// SPDX-License-Identifier: MPL-2.0

import { once } from "node:events";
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
  assert.deepEqual(
    updated.children.map(({ name }: { name: string }) => name),
    ["other.mcap", "recording.mcap"],
  );

  const range = await fetch(`${base}/api/file/recording.mcap`, {
    headers: { Range: "bytes=0-2" },
  });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get("Content-Range"), "bytes 0-2/6");
  assert.equal(await range.text(), "sec");
  const invalid = await fetch(`${base}/api/file/recording.mcap`, {
    headers: { Range: "bytes=99-" },
  });
  assert.equal(invalid.status, 416);
  assert.equal(invalid.headers.get("Content-Range"), "bytes */6");
});

test("limits local playback to recordings and resolves metadata inside .mcap. folders", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "navigator-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "test.mcap.folder");
  await mkdir(dir);
  await writeFile(path.join(dir, "run.mcap"), "abc");
  await writeFile(path.join(dir, "run.mcap.json"), "{}");
  await writeFile(path.join(root, "notes.txt"), "private");
  const server = createMcapServer(() => root, { sources: new Map() }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api`;
  const tree = await (await fetch(base + "/tree")).json();
  assert.equal(tree.children[0].children[1].recording, "test.mcap.folder/run.mcap");
  assert.equal((await fetch(base + "/file/notes.txt")).status, 400);
  assert.equal((await fetch(base + "/tree?source=unknown")).status, 404);
});

test(
  "reads cloud ranges through a configured rclone remote",
  {
    skip: !process.env.MCAP_RCLONE,
  },
  async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), "navigator-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    await writeFile(path.join(root, "test.mcap"), "abcdef");
    const sources = new Map([["Archive", ":local:" + root]]);
    const server = createMcapServer(() => undefined, { sources }).listen(0, "127.0.0.1");
    t.after(() => server.close());
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}/api`;
    const tree = await (await fetch(base + "/tree?source=Archive")).json();
    assert.equal(tree.children[0].name, "test.mcap");
    const response = await fetch(base + "/file/test.mcap?source=Archive", {
      headers: { Range: "bytes=2-4" },
    });
    assert.equal(response.status, 206);
    assert.equal(await response.text(), "cde");
  },
);
