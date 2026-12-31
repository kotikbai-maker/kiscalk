const { app, BrowserWindow, Menu, shell, ipcMain, net } = require("electron");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const UPDATE_REPO = "kotikbai-maker/kiscalk";
const UPDATE_HOSTS = /(^|\.)(github\.com|githubusercontent\.com)$/i;
const MAX_INSTALLER_BYTES = 400 * 1024 * 1024;

let mainWindow = null;
let pendingDownload = null;
let downloadedUpdate = null;

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
}

function createWindow() {
  const win = new BrowserWindow({
    width: 460,
    height: 820,
    minWidth: 360,
    minHeight: 620,
    title: "KisCalc",
    backgroundColor: "#0a0714",
    autoHideMenuBar: true,
    show: false,
    center: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow = win;
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (url === win.webContents.getURL()) return;
    event.preventDefault();
    openExternal(url);
  });
  win.loadFile(path.join(__dirname, "www", "index.html"));
}

/* ---------- PC auto-updater (downloads the release installer and opens it) ---------- */

function parseVersion(text) {
  const match = String(text || "").match(/(\d+(?:\.\d+){0,3})/);
  return match ? match[1].split(".").map((part) => parseInt(part, 10)) : null;
}

function versionToText(parts) {
  return parts ? parts.join(".") : "";
}

function updatesDir() {
  return path.join(app.getPath("userData"), "updates");
}

function installerPathFor(version) {
  const safe = String(version || "new").replace(/[^\d.]/g, "") || "new";
  return path.join(updatesDir(), `KisCalc-Setup-${safe}.exe`);
}

function sendProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("update:progress", payload);
  }
}

function pickInstallerAsset(assets) {
  const list = Array.isArray(assets) ? assets : [];
  const usable = (asset) => asset && typeof asset.browser_download_url === "string" && /\.exe(\?|$)/i.test(asset.name || "");
  return (
    list.find((asset) => usable(asset) && /setup.*\.exe$/i.test(asset.name || "")) ||
    list.find((asset) => usable(asset)) ||
    null
  );
}

async function checkForUpdate() {
  try {
    const res = await net.fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "KisCalc-Updater"
      },
      cache: "no-store"
    });
    if (res.status === 404) return { ok: false, reason: "not-found" };
    if (!res.ok) return { ok: false, reason: "http", status: res.status };

    const release = await res.json();
    const parts = parseVersion(`${release.tag_name || ""} ${release.name || ""}`);
    if (!parts) return { ok: false, reason: "version" };

    const version = versionToText(parts);
    const asset = pickInstallerAsset(release.assets);
    let downloaded = false;
    if (asset) {
      try {
        const stat = fs.statSync(installerPathFor(version));
        downloaded = stat.isFile() && stat.size > 1024 * 1024;
      } catch { /* not cached yet */ }
    }

    return {
      ok: true,
      version,
      name: String(release.name || release.tag_name || `v${version}`).replace(/\s+/g, " ").trim(),
      publishedAt: release.published_at || "",
      htmlUrl: typeof release.html_url === "string" ? release.html_url : "",
      url: asset ? asset.browser_download_url : "",
      assetName: asset ? asset.name : "",
      size: asset ? Number(asset.size) || 0 : 0,
      downloaded
    };
  } catch {
    return { ok: false, reason: "network" };
  }
}

async function downloadUpdate(payload) {
  const url = payload && typeof payload.url === "string" ? payload.url : "";
  const version = payload && payload.version ? versionToText(parseVersion(payload.version)) : "";

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: "bad-url" };
  }
  // Only accept installer URLs hosted on GitHub release infrastructure.
  if (parsed.protocol !== "https:" || !UPDATE_HOSTS.test(parsed.hostname) || !/\.exe$/i.test(parsed.pathname)) {
    return { ok: false, reason: "bad-url" };
  }
  if (!version) return { ok: false, reason: "bad-version" };

  const dir = updatesDir();
  const target = installerPathFor(version);
  try {
    const stat = fs.statSync(target);
    if (stat.isFile() && stat.size > 1024 * 1024) {
      downloadedUpdate = { version, filePath: target };
      return { ok: true, filePath: target, version, cached: true };
    }
  } catch { /* fresh download */ }

  if (pendingDownload && pendingDownload.version === version) return pendingDownload.promise;

  const promise = (async () => {
    const part = `${target}.part`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const res = await net.fetch(url, {
        headers: { "User-Agent": "KisCalc-Updater" },
        redirect: "follow"
      });
      if (!res.ok || !res.body) return { ok: false, reason: "http", status: res.status };

      const total = Number(res.headers.get("content-length")) || Number(payload.size) || 0;
      const out = fs.createWriteStream(part);
      const reader = res.body.getReader();
      let received = 0;
      let lastSent = 0;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > MAX_INSTALLER_BYTES) {
          out.destroy();
          throw new Error("too-large");
        }
        if (!out.write(Buffer.from(value))) {
          await new Promise((resolve) => out.once("drain", resolve));
        }
        if (Date.now() - lastSent > 120) {
          lastSent = Date.now();
          sendProgress({
            stage: "downloading",
            version,
            received,
            total,
            percent: total ? Math.min(99, Math.round((received / total) * 100)) : 0
          });
        }
      }
      await new Promise((resolve, reject) => out.end((error) => (error ? reject(error) : resolve())));
      if (received < 1024 * 1024) throw new Error("too-small");

      fs.renameSync(part, target);
      downloadedUpdate = { version, filePath: target };
      sendProgress({ stage: "ready", version, received, total: total || received, percent: 100 });
      return { ok: true, filePath: target, version };
    } catch (error) {
      try { fs.rmSync(part, { force: true }); } catch { /* nothing to clean */ }
      return { ok: false, reason: error && error.message ? error.message : "download" };
    }
  })();

  pendingDownload = { version, promise };
  try {
    return await promise;
  } finally {
    if (pendingDownload && pendingDownload.promise === promise) pendingDownload = null;
  }
}

function installUpdate() {
  const target = downloadedUpdate && downloadedUpdate.filePath;
  if (!target) return { ok: false, reason: "not-downloaded" };

  const resolved = path.resolve(target);
  const dir = path.resolve(updatesDir());
  if (path.dirname(resolved) !== dir || !/\.exe$/i.test(resolved) || !fs.existsSync(resolved)) {
    return { ok: false, reason: "missing-file" };
  }

  try {
    // Opens the NSIS wizard window; the user just clicks "Установить".
    const child = spawn(resolved, [], { detached: true, stdio: "ignore" });
    child.unref();
  } catch {
    return { ok: false, reason: "spawn" };
  }

  setTimeout(() => app.quit(), 150);
  return { ok: true };
}

ipcMain.handle("update:check", () => checkForUpdate());
ipcMain.handle("update:download", (_event, payload) => downloadUpdate(payload));
ipcMain.handle("update:install", () => installUpdate());

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
