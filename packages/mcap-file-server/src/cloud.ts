// SPDX-License-Identifier: MPL-2.0

import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { Response } from "express";

const run = promisify(execFile);

export function readSources(): Map<string, string> {
  const file =
    process.env.MCAP_SOURCES_FILE ?? path.join(homedir(), ".config/mcap-navigator/sources.json");
  const sources = new Map<string, string>();
  if (!existsSync(file)) {
    return sources;
  }
  const config = JSON.parse(readFileSync(file, "utf8"));
  for (const [label, remote] of Object.entries(config)) {
    if (!label.trim() || typeof remote !== "string" || !/^[\w][\w .-]*:/.test(remote)) {
      throw new Error(`Invalid storage source in ${file}. Expected a label and remote:path.`);
    }
    sources.set(label, remote);
  }
  return sources;
}

function executable() {
  return (
    process.env.MCAP_RCLONE ??
    [
      path.join(homedir(), ".local/bin/rclone"),
      "/opt/homebrew/bin/rclone",
      "/usr/local/bin/rclone",
      "/usr/bin/rclone",
    ].find((file) => existsSync(file)) ??
    "rclone"
  );
}

export async function listRecordings(remote: string) {
  const { stdout } = await run(
    executable(),
    [
      "lsjson",
      "--recursive",
      "--files-only",
      "--no-mimetype",
      "--no-modtime",
      "--include",
      "*.mcap",
      "--include",
      "*.mcap.*",
      "--ignore-case",
      "--ask-password=false",
      "--",
      remote,
    ],
    { maxBuffer: 64 * 1024 * 1024, timeout: 120000 },
  );
  const files = new Map<string, number>();
  for (const entry of JSON.parse(stdout)) {
    const name = entry.Path;
    if (
      typeof name === "string" &&
      !name.split("/").some((part) => !part || part.startsWith(".")) &&
      Number.isSafeInteger(entry.Size) &&
      entry.Size >= 0
    ) {
      files.set(name, entry.Size);
    }
  }
  return files;
}

export function streamRecording(
  remote: string,
  name: string,
  start: number,
  count: number,
  res: Response,
) {
  const target = remote.endsWith(":") || remote.endsWith("/") ? remote + name : remote + "/" + name;
  const child = spawn(
    executable(),
    [
      "cat",
      "--ask-password=false",
      "--retries",
      "1",
      "--offset",
      String(start),
      "--count",
      String(count),
      "--",
      target,
    ],
    { stdio: ["ignore", "pipe", "ignore"] },
  );
  res.once("close", () => child.kill());
  const fail = () => {
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.removeHeader("Content-Range");
    res.removeHeader("Content-Length");
    res.status(502).end();
  };
  child.on("error", fail);
  child.stdout.on("error", fail);
  let received = 0;
  child.stdout.on("data", (chunk: Buffer) => {
    received += chunk.length;
  });
  child.stdout.pipe(res, { end: false });
  child.on("close", (code) => {
    if (code === 0 && received === count) {
      res.end();
    } else {
      fail();
    }
  });
}
