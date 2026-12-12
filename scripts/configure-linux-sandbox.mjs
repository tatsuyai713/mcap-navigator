// SPDX-License-Identifier: MPL-2.0

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const electron = path.resolve(process.argv[2]);
const dist = path.dirname(electron);
const bundledHelper = path.join(dist, "chrome-sandbox");

async function readOptional(file) {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}

async function isSystemSandbox(file) {
  try {
    const info = await stat(file);
    return info.isFile() && info.uid === 0 && (info.mode & 0o7777) === 0o4755;
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
    return false;
  }
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error || result.status !== 0) {
    throw result.error ?? new Error(`${command} failed while configuring the Electron sandbox.`);
  }
}

const restriction = await readOptional("/proc/sys/kernel/apparmor_restrict_unprivileged_userns");
if (restriction?.trim() === "1" && !(await isSystemSandbox(bundledHelper))) {
  const chromeHelper = "/opt/google/chrome/chrome-sandbox";
  if (await isSystemSandbox(chromeHelper)) {
    // Chromium expects its setuid helper adjacent to the Electron executable.
    const temporary = await mkdtemp(path.join(dist, ".mcap-sandbox-"));
    try {
      const link = path.join(temporary, "chrome-sandbox");
      await symlink(chromeHelper, link);
      await rename(link, bundledHelper);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  } else {
    // AppArmor attachment paths interpret wildcard characters even inside quotes.
    if (/[\x00-\x1f\\*"\?\[\]{}^]/.test(electron)) {
      throw new Error("Move the repository to a path without AppArmor wildcard or control characters.");
    }
    const digest = createHash("sha256").update(electron).digest("hex").slice(0, 16);
    const name = `mcap-navigator-${digest}`;
    const destination = path.join("/etc/apparmor.d", name);
    const profile = [
      "abi <abi/4.0>,",
      "include <tunables/global>",
      `profile ${name} "${electron}" flags=(unconfined) {`,
      "  userns,",
      "}",
      "",
    ].join("\n");
    if ((await readOptional(destination)) !== profile) {
      const temporary = await mkdtemp(path.join(os.tmpdir(), "mcap-sandbox-"));
      try {
        const source = path.join(temporary, name);
        await writeFile(source, profile);
        console.log("Ubuntu requires an AppArmor profile for this Electron executable. Administrator access is required.");
        run("apparmor_parser", ["-Q", "-T", "-K", source]);
        run("sudo", ["install", "-m", "0644", source, destination]);
        run("sudo", ["apparmor_parser", "-r", destination]);
      } finally {
        await rm(temporary, { recursive: true, force: true });
      }
    }
  }
}
