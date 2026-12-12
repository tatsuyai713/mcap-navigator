// SPDX-License-Identifier: MPL-2.0

import { execFile } from "node:child_process";
import { cp, lstat, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const appId = "io.github.tatsuyai713.mcap-navigator";
const productName = "MCAP Navigator";

export async function stageLocalApp(buildRoot, projectDir) {
  const require = createRequire(path.join(buildRoot, "package.json"));
  const esbuild = require("esbuild");
  const { version } = require(path.join(buildRoot, "package.json"));
  await mkdir(path.join(projectDir, "web"), { recursive: true });

  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(buildRoot, "desktop", "mcap-navigator.mjs")],
      outfile: path.join(projectDir, "desktop", "mcap-navigator.mjs"),
      bundle: true,
      platform: "node",
      target: "node24",
      format: "esm",
      external: ["electron"],
      // Express and its dependencies use CommonJS require for Node built-ins.
      banner: {
        js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
      },
    }),
    cp(path.join(buildRoot, "web", ".webpack-local"), path.join(projectDir, "web", ".webpack-local"), {
      recursive: true,
    }),
    writeFile(
      path.join(projectDir, "package.json"),
      JSON.stringify({
        name: "mcap-navigator",
        version,
        description: "Open and inspect local MCAP recordings",
        author: "MCAP Navigator contributors",
        main: "desktop/mcap-navigator.mjs",
        private: true,
      }),
    ),
  ]);
}

async function installMacApp(buildRoot) {
  const require = createRequire(path.join(buildRoot, "package.json"));
  const { build, Platform } = require("electron-builder");
  const { version: electronVersion } = require("electron/package.json");
  const applications = path.join(homedir(), "Applications");
  const appName = `${productName}.app`;
  const destination = path.join(applications, appName);

  await mkdir(applications, { recursive: true });
  const existing = await lstat(destination).catch((error) => {
    if (error.code !== "ENOENT") {
      throw error;
    }
  });
  if (existing) {
    const bundleId = existing.isDirectory()
      ? await exec("/usr/libexec/PlistBuddy", [
          "-c", "Print :CFBundleIdentifier", path.join(destination, "Contents", "Info.plist"),
        ]).then(({ stdout }) => stdout.trim(), () => undefined)
      : undefined;
    if (bundleId !== appId) {
      throw new Error(`An existing app at ${destination} belongs to another installer.`);
    }
  }

  const staging = await mkdtemp(path.join(applications, ".mcap-navigator-"));
  const projectDir = path.join(staging, "project");
  const backup = path.join(staging, "previous.app");
  let keepBackup = false;
  try {
    await stageLocalApp(buildRoot, projectDir);

    let bundle;
    await build({
      projectDir,
      targets: Platform.MAC.createTarget("dir"),
      publish: "never",
      config: {
        appId,
        productName,
        electronVersion,
        electronDist: path.join(buildRoot, "node_modules", "electron", "dist"),
        directories: { output: path.join(staging, "output") },
        files: ["package.json", "desktop/**/*", "web/.webpack-local/**/*"],
        asar: false,
        npmRebuild: false,
        mac: {
          category: "public.app-category.utilities",
          icon: path.join(buildRoot, "packages", "suite-desktop", "resources", "icon", "icon.icns"),
          identity: "-",
          hardenedRuntime: false,
          notarize: false,
        },
        afterPack: ({ appOutDir }) => {
          bundle = path.join(appOutDir, appName);
        },
      },
    });
    if (!bundle) {
      throw new Error("Electron Builder did not produce a macOS application bundle.");
    }
    await exec("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle]);

    if (existing) {
      await rename(destination, backup);
      keepBackup = true;
    }
    try {
      await rename(bundle, destination);
      keepBackup = false;
    } catch (error) {
      if (keepBackup) {
        await rename(backup, destination);
        keepBackup = false;
      }
      throw error;
    }
    console.log(`Installed MCAP Navigator: ${destination}`);
  } finally {
    if (keepBackup) {
      console.error(`The previous installation is available at ${backup}`);
    } else {
      await rm(staging, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await installMacApp(process.argv[2]);
}
