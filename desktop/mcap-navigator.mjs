// SPDX-License-Identifier: MPL-2.0

import { access, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { app, BrowserWindow, dialog, Menu } from "electron";

import { readSources } from "../packages/mcap-file-server/dist/cloud.js";
import { createMcapServer } from "../packages/mcap-file-server/dist/server.js";

const host = "127.0.0.1";
const port = 43100;
const address = `${host}:${port}`;
const url = `http://${address}/`;
const webRoot = fileURLToPath(new URL("../web/.webpack-local/", import.meta.url));
const icon = path.join(webRoot, "apple-touch-icon.png");
const requestedRoot = process.argv[process.defaultApp ? 2 : 1];

let mainWindow;
let rootDir;
let choosingFolder = false;

async function openFolder() {
  if (choosingFolder) {
    return;
  }
  choosingFolder = true;
  try {
    const options = {
      title: "Open MCAP Folder",
      defaultPath: rootDir ?? app.getPath("home"),
      properties: ["openDirectory"],
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled) {
      return;
    }
    const folder = await realpath(result.filePaths[0]);
    if (folder !== rootDir || mainWindow?.webContents.getURL().includes("storage=")) {
      await mainWindow?.loadURL("about:blank");
      rootDir = folder;
      await mainWindow?.loadURL(url);
    }
  } finally {
    choosingFolder = false;
  }
}

function reportError(error) {
  dialog.showErrorBox("MCAP Navigator", error instanceof Error ? error.message : String(error));
}

async function start() {
  await access(path.join(webRoot, "index.html"));
  const sources = readSources();
  const initialURL = new URL(url);
  if (!requestedRoot && sources.size) {
    const { response } = await dialog.showMessageBox({
      message: "Open MCAP recordings",
      buttons: ["Local folder…", "Cloud storage", "Cancel"],
      cancelId: 2,
    });
    if (response === 2) {
      app.quit();
      return;
    }
    if (response === 1) {
      initialURL.searchParams.set("storage", sources.keys().next().value);
    }
  }
  if (requestedRoot != undefined) {
    rootDir = await realpath(path.resolve(requestedRoot));
    if (!(await stat(rootDir)).isDirectory()) {
      throw new Error(`Choose a directory containing MCAP recordings.\n${rootDir}`);
    }
  } else if (!initialURL.search) {
    await openFolder();
  }
  if (!rootDir && !initialURL.search) {
    app.quit();
    return;
  }

  const serveMcap = createMcapServer(() => rootDir, { webRoot, sources });
  const server = createServer((request, response) => {
    if (request.headers.host !== address) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    serveMcap(request, response);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  app.once("will-quit", () => server.close());

  mainWindow = new BrowserWindow({
    title: "MCAP Navigator",
    icon,
    width: 1440,
    height: 900,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, target) => {
    if (!target.startsWith(url)) {
      event.preventDefault();
    }
  });
  mainWindow.webContents.on("page-title-updated", (event) => event.preventDefault());
  mainWindow.on("closed", () => {
    mainWindow = undefined;
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      {
        label: "File",
        submenu: [
          {
            label: "Open MCAP Folder…",
            accelerator: "CmdOrCtrl+O",
            click: () => void openFolder().catch(reportError),
          },
          ...(process.platform === "darwin" ? [] : [{ type: "separator" }, { role: "quit" }]),
        ],
      },
      { role: "editMenu" },
      { role: "viewMenu" },
    ]),
  );
  await mainWindow.loadURL(initialURL.href);
}

app.setName("MCAP Navigator");
if (process.platform === "linux") {
  app.setDesktopName("io.github.tatsuyai713.mcap-navigator.desktop");
}
if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => mainWindow?.focus());
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(start).catch((error) => {
    reportError(error);
    app.quit();
  });
} else {
  app.quit();
}
