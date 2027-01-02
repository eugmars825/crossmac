"use strict";

// Fast-path: act as a zero-overhead shared Electron runtime host for any installed Mac bottle.
const launchArg = process.argv.find((arg) => arg.startsWith("--launch-bottle="));
if (launchArg) {
  const bottleDir = launchArg.slice("--launch-bottle=".length).replace(/^"|"$/g, "");
  require("./engine/bottle-runner").runBottle(bottleDir);
  return;
}

const { app, BrowserWindow, Menu, Tray, clipboard, dialog, ipcMain, nativeImage, nativeTheme, shell, systemPreferences } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const appUpdater = require("./engine/app-updater");
const bottles = require("./engine/bottles");
const { inspectMacPackage } = require("./engine/inspector");
const optionalRunner = require("./engine/optional-runner");
const paths = require("./engine/paths");
const trayMenu = require("./engine/tray-menu");
const winOs = require("./engine/windows-os");
const wsmDaemon = require("./engine/wsm-daemon");
const wsmPassword = require("./engine/wsm-password");

const ICON_ICO = path.join(__dirname, "build", "icon.ico");
const ICON_PNG = path.join(__dirname, "build", "icon.png");
const SMOKE = process.env.CROSSMAC_SMOKE === "1";

const SUPPORTS_NATIVE_GLASS = (() => {
  if (process.platform !== "win32") return false;
  const [maj, , bld] = String(os.release() || "").split(".");
  return Number(maj) >= 10 && Number(bld) >= 22621;
})();

const MATERIAL_TO_DWM = {
  mica: "mica",
  "mica-alt": "tabbed",
  acrylic: "acrylic",
  solid: "none",
};

function resolveAppearance(settings) {
  const theme = settings?.theme === "light" ? "light" : "dark";
  const windowMaterial = MATERIAL_TO_DWM[settings?.windowMaterial] ? settings.windowMaterial : "mica";
  const useNativeGlass = SUPPORTS_NATIVE_GLASS && windowMaterial !== "solid";
  const dwmMaterial = useNativeGlass ? MATERIAL_TO_DWM[windowMaterial] : "none";
  const backgroundColor = useNativeGlass ? "#00000000" : (theme === "light" ? "#f3f4f6" : "#121215");
  const symbolColor = theme === "light" ? "#3f3f46" : "#d4d4dc";
  return { theme, windowMaterial, useNativeGlass, dwmMaterial, backgroundColor, symbolColor };
}

function applyWindowAppearance(targetWin, saved) {
  if (!targetWin || targetWin.isDestroyed()) return;
  const appearance = resolveAppearance(saved);
  // Sync DWM light/dark tint before updating the backdrop material.
  nativeTheme.themeSource = appearance.theme;
  if (SUPPORTS_NATIVE_GLASS && typeof targetWin.setBackgroundMaterial === "function") {
    if (appearance.useNativeGlass) {
      targetWin.setBackgroundColor("#00000000");
      try { targetWin.setBackgroundMaterial(appearance.dwmMaterial); } catch { /* ignore unsupported OS */ }
    } else {
      try { targetWin.setBackgroundMaterial("none"); } catch { /* ignore */ }
      targetWin.setBackgroundColor(appearance.backgroundColor);
    }
  } else {
    targetWin.setBackgroundColor(appearance.backgroundColor);
  }
  targetWin.setTitleBarOverlay?.({
    color: "#00000000",
    symbolColor: appearance.symbolColor,
    height: 56,
  });
}

app.setName("CrossMac");
app.setAppUserModelId("com.crossmac.app");
app.setPath("userData", path.join(paths.getHome(), "app-data"));

let win = null;
let tray = null;
let isQuitting = false;
let pendingOpenPath = extractOpenPath(process.argv);
let wsmDownloadInFlight = false;
let appUpdateInFlight = false;
let appUpdateAbort = null;
let lastAppUpdateInfo = null;
let appUpdateStartupScheduled = false;

function scheduleStartupUpdateCheck() {
  if (appUpdateStartupScheduled || SMOKE || paths.isIsolatedTestMode()) return;
  appUpdateStartupScheduled = true;
  const timer = setTimeout(async () => {
    try {
      if (bottles.readSettings().autoCheckUpdates !== true) return;
      const info = await appUpdater.checkForCrossMacUpdate().catch(() => null);
      if (info && info.ok) {
        lastAppUpdateInfo = info;
        if (info.updateAvailable) {
          sendToWindow("app-update-available", info);
        }
      }
    } catch { /* ignore background update check errors */ }
  }, 4000);
  timer.unref?.();
}

function getSharedFolderPath() {
  return path.join(paths.getHome(), "shared");
}

function getPinnedMacAppsForTray() {
  const pinned = [];
  const seen = new Set();
  for (const appInfo of optionalRunner.BUILTIN_MACOS_SYSTEM_APPS.slice(0, 4)) {
    pinned.push({ id: appInfo.id, name: appInfo.name, isSystem: true });
    seen.add(appInfo.id.toLowerCase());
  }
  try {
    for (const b of bottles.listBottles()) {
      const bid = String(b.bundleId || "").trim();
      if (!bid || seen.has(bid.toLowerCase())) continue;
      if (b.launchMode !== "external-runner" && b.preferredMode !== "external") continue;
      if (b.options?.missingInGuest) continue;
      pinned.push({ id: bid, name: b.name || bid, bottleId: b.id, isSystem: false });
      seen.add(bid.toLowerCase());
      if (pinned.length >= 8) break;
    }
  } catch { /* ignore bottle read errors */ }
  return pinned;
}

function focusMainWindow() {
  if (!win || win.isDestroyed()) {
    createWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

async function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const wsmInfo = optionalRunner.findOptionalWsm();
  const provisioned = Boolean(wsmInfo?.provisioned);
  const snapshot = provisioned
    ? await wsmDaemon.getWsmDaemonSnapshot({ wsmInfo }).catch(() => null)
    : null;
  if (!tray || tray.isDestroyed()) return;
  const template = trayMenu.buildTrayTemplate({
    snapshot,
    provisioned,
    passwordAvailable: provisioned && wsmPassword.getRuntimePasswordStatus(wsmInfo).available,
    pinnedApps: getPinnedMacAppsForTray(),
    sharedFolderPath: getSharedFolderPath(),
    handlers: {
      showWindow: () => focusMainWindow(),
      quit: () => app.quit(),
      restartEngine: async () => {
        const info = optionalRunner.findOptionalWsm();
        const res = await wsmDaemon.restartWsmdDaemon(info, { stopVmFirst: true }).catch((err) => ({
          ok: false,
          error: err?.message || String(err),
        }));
        refreshTrayMenu().catch(() => null);
        sendToWindow("wsm-engine-restarted", res);
      },
      setDesktopMode: async (enabled) => {
        await wsmDaemon.setDesktopMode(Boolean(enabled), { wsmInfo: optionalRunner.findOptionalWsm() }).catch(() => null);
        refreshTrayMenu().catch(() => null);
      },
      openDesktop: async () => {
        await wsmDaemon.openMacDesktop({ wsmInfo: optionalRunner.findOptionalWsm() }).catch(() => null);
        refreshTrayMenu().catch(() => null);
      },
      vmAction: async (action) => {
        const info = optionalRunner.findOptionalWsm();
        if (action === "start") await wsmDaemon.vmStart({ wsmInfo: info }).catch(() => null);
        else if (action === "sleep") await wsmDaemon.vmSleep().catch(() => null);
        else if (action === "stop") await wsmDaemon.vmStop({ wsmInfo: info }).catch(() => null);
        refreshTrayMenu().catch(() => null);
      },
      setShare: async (enabled) => {
        await wsmDaemon.setFileShare(Boolean(enabled), { wsmInfo: optionalRunner.findOptionalWsm() }).catch(() => null);
        refreshTrayMenu().catch(() => null);
      },
      openSharedFolder: async () => {
        const dir = getSharedFolderPath();
        fs.mkdirSync(dir, { recursive: true });
        await shell.openPath(dir);
      },
      revealInFinder: async () => {
        await wsmDaemon.revealWindowsDrivesInFinder({ wsmInfo: optionalRunner.findOptionalWsm() }).catch(() => null);
      },
      copyPassword: async () => {
        try {
          const info = optionalRunner.findOptionalWsm();
          const res = await wsmPassword.readRuntimePassword(info, {
            ensureRunning: () => wsmDaemon.ensureWsmdRunning(info).catch(() => null),
          });
          if (res && res.password) {
            clipboard.writeText(res.password);
          }
        } catch { /* silent from tray menu */ }
      },
      launchApp: async (item) => {
        if (!item?.id) return;
        const foundBottle = bottles.listBottles().find((b) => String(b.bundleId || "").toLowerCase() === item.id.toLowerCase());
        if (foundBottle) {
          await bottles.launchBottle(foundBottle.id, {}, (chunk) => sendToWindow("runner-log", chunk)).catch(() => null);
        } else {
          await optionalRunner.launchSystemApp(item.id, (chunk) => sendToWindow("runner-log", chunk)).catch(() => null);
        }
        refreshTrayMenu().catch(() => null);
      },
    },
  });
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function setupTray() {
  if (SMOKE || tray) return;
  const iconPath = fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG;
  try {
    tray = new Tray(iconPath);
    tray.setToolTip("CrossMac");
    tray.on("double-click", () => focusMainWindow());
    tray.on("click", () => { refreshTrayMenu().catch(() => null); });
    tray.on("right-click", () => { refreshTrayMenu().catch(() => null); });
    refreshTrayMenu().catch(() => null);
  } catch {
    tray = null;
  }
}

function extractOpenPath(argv) {
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--open" && argv[i + 1]) {
      return argv[i + 1];
    }
    if (arg.startsWith("--open=")) {
      return arg.slice("--open=".length);
    }
    if (!arg.startsWith("-") && /\.(dmg|zip|app)$/i.test(arg) && fs.existsSync(arg)) {
      return arg;
    }
  }
  return process.env.CROSSMAC_INSPECT_DMG || null;
}

function sendToWindow(channel, ...args) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, ...args);
  }
}

function createWindow() {
  const settings = bottles.readSettings();
  const appearance = resolveAppearance(settings);
  // Set themeSource before BrowserWindow creation so initial DWM glass matches saved theme.
  nativeTheme.themeSource = appearance.theme;
  Menu.setApplicationMenu(null);

  win = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 840,
    minHeight: 560,
    show: false,
    paintWhenInitiallyHidden: true,
    transparent: false,
    title: "CrossMac",
    icon: fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG,
    backgroundColor: appearance.backgroundColor,
    ...(SUPPORTS_NATIVE_GLASS ? { backgroundMaterial: appearance.dwmMaterial } : {}),
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#00000000",
      symbolColor: appearance.symbolColor,
      height: 56,
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [
        `--crossmac-theme=${appearance.theme}`,
        `--crossmac-material=${appearance.windowMaterial}`,
        `--crossmac-native-glass=${SUPPORTS_NATIVE_GLASS ? "1" : "0"}`,
        `--crossmac-smoke=${SMOKE ? "1" : "0"}`,
      ],
    },
  });

  if (!SMOKE) {
    let shown = false;
    const reveal = () => {
      if (shown || !win || win.isDestroyed()) return;
      shown = true;
      win.show();
      scheduleStartupUpdateCheck();
    };
    win.once("ready-to-show", reveal);
    win.webContents.once("did-finish-load", reveal);
  }

  win.webContents.once("did-finish-load", async () => {
    if (pendingOpenPath && fs.existsSync(pendingOpenPath)) {
      const target = pendingOpenPath;
      pendingOpenPath = null;
      sendToWindow("open-file", target);
    }
    if (SMOKE) {
      if (process.env.CROSSMAC_INSPECT_DMG) {
        await win.webContents.executeJavaScript(`new Promise((resolve) => {
          const started = Date.now();
          const check = () => {
            const label = document.getElementById("insp-install-label")?.textContent || "";
            const err = !document.getElementById("insp-error")?.hidden;
            const other = !document.getElementById("insp-choose-other")?.hidden;
            if ((label && label !== "Inspecting..." && label !== "Inspecting\u2026") || err || other || Date.now() - started > 10000) return resolve();
            setTimeout(check, 80);
          };
          check();
        })`);
      }
      // Show briefly off-focus or wait for animations to finish so captured frames are crisp and unblurred.
      win.showInactive();
      await new Promise((r) => setTimeout(r, 600));
      const shotPath = process.env.CROSSMAC_SHOT;
      if (shotPath) {
        fs.mkdirSync(path.dirname(shotPath), { recursive: true });
        const img = await win.webContents.capturePage();
        fs.writeFileSync(shotPath, img.toPNG());
      }
      const report = await win.webContents.executeJavaScript(`({
        title: document.title,
        bottles: document.querySelectorAll(".bottle-card").length,
        emptyHidden: Boolean(document.getElementById("empty-state")?.hidden),
        emptyVisible: getComputedStyle(document.getElementById("empty-state")).display !== "none",
        inspectorOpen: Boolean(document.querySelector(".inspector-overlay.open")),
        inspectorApp: document.getElementById("insp-name")?.textContent || "",
        inspInstallLabel: document.getElementById("insp-install-label")?.textContent || ""
      })`);
      console.log(JSON.stringify(report));
      app.exit(0);
    }
  });

  win.on("restore", () => {
    applyWindowAppearance(win, bottles.readSettings());
  });

  const onAccentColorChanged = () => {
    applyWindowAppearance(win, bottles.readSettings());
  };
  if (process.platform === "win32" && typeof systemPreferences?.on === "function") {
    systemPreferences.on("accent-color-changed", onAccentColorChanged);
  }

  win.on("close", (e) => {
    if (!SMOKE && !isQuitting && tray && !tray.isDestroyed() && bottles.readSettings().keepInTrayOnClose) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => {
    if (process.platform === "win32" && typeof systemPreferences?.removeListener === "function") {
      systemPreferences.removeListener("accent-color-changed", onAccentColorChanged);
    }
    win = null;
  });
  win.loadFile(path.join(__dirname, "ui", "index.html"));
}

// Single-instance guard so double-clicking another .dmg opens it in the running CrossMac window.
if (SMOKE) {
  app.whenReady().then(createWindow);
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    focusMainWindow();
    const target = extractOpenPath(argv);
    if (target) sendToWindow("open-file", target);
  });
  app.whenReady().then(() => {
    createWindow();
    setupTray();
  });
}

app.on("before-quit", () => {
  isQuitting = true;
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
});

app.on("window-all-closed", () => app.quit());

ipcMain.handle("list-bottles", () => bottles.listBottles());

ipcMain.handle("pick-dmg", async () => {
  const picked = await dialog.showOpenDialog(win, {
    title: "Select a macOS app package (.dmg, .zip)",
    properties: ["openFile"],
    filters: [
      { name: "macOS Packages", extensions: ["dmg", "zip"] },
      { name: "All Files", extensions: ["*"] },
    ],
  });
  return picked.canceled || !picked.filePaths.length ? null : picked.filePaths[0];
});

ipcMain.handle("inspect-dmg", async (_event, filePath) => {
  return inspectMacPackage(String(filePath));
});

ipcMain.handle("install-dmg", async (_event, dmgPath, options) => {
  return bottles.installFromDmg(
    String(dmgPath),
    options || {},
    (percent, message) => sendToWindow("install-progress", { percent, message }),
    nativeImage
  );
});

ipcMain.handle("install-external-bottle", async (_event, dmgPath, options) => {
  return bottles.installExternalBottle(
    String(dmgPath),
    options || {},
    (percent, message) => sendToWindow("install-progress", { percent, message }),
    nativeImage
  );
});

ipcMain.handle("set-bottle-mode", (_event, bottleId, mode) => {
  return bottles.setBottleMode(String(bottleId), String(mode));
});

ipcMain.handle("launch-bottle", async (_event, bottleId) => {
  return await bottles.launchBottle(
    String(bottleId),
    {},
    (chunk) => sendToWindow("runner-log", chunk)
  );
});

ipcMain.handle("uninstall-bottle", async (_event, bottleId) => {
  return bottles.uninstallBottle(String(bottleId));
});

ipcMain.handle("restore-bottle", (_event, trashId, shortcuts) => {
  return bottles.restoreBottle(String(trashId), shortcuts);
});

ipcMain.handle("toggle-shortcuts", (_event, bottleId, flags) => {
  return bottles.toggleShortcuts(String(bottleId), flags);
});

ipcMain.handle("open-bottle-folder", async (_event, bottleId) => {
  const target = bottles.resolveBottleDir(String(bottleId));
  if (fs.existsSync(target)) await shell.openPath(target);
  return { ok: true };
});

ipcMain.handle("open-bottles-root", async () => {
  const root = paths.bottlesDir();
  fs.mkdirSync(root, { recursive: true });
  await shell.openPath(root);
  return { ok: true };
});

ipcMain.handle("get-system-status", async () => {
  const assoc = await winOs.getDmgAssociation();
  const list = bottles.listBottles();
  const totalBytes = list.reduce((sum, b) => sum + (b.diskBytes || 0), 0);
  const py = paths.findUvOrPython();
  return {
    home: paths.getHome(),
    isolated: paths.isIsolatedTestMode(),
    electronVersion: process.versions.electron,
    sevenZipPath: paths.find7z(),
    pythonPath: py.uv || py.python,
    javaPath: paths.findJava(),
    dmgAssociation: assoc,
    bottlesCount: list.length,
    totalBytes,
    supportsNativeGlass: SUPPORTS_NATIVE_GLASS,
  };
});

ipcMain.handle("set-dmg-association", async (_event, mode) => {
  return winOs.setDmgAssociation(String(mode));
});

ipcMain.handle("enable-windows-whpx", async () => winOs.enableWindowsWhpx());

ipcMain.handle("open-windows-features", async () => winOs.openWindowsFeatures());

ipcMain.handle("get-settings", () => bottles.readSettings());

ipcMain.handle("save-settings", (_event, changes) => {
  const saved = bottles.saveSettings(changes);
  if (win && !win.isDestroyed() && (changes?.theme !== undefined || changes?.windowMaterial !== undefined)) {
    applyWindowAppearance(win, saved);
  }
  return saved;
});

ipcMain.handle("detect-optional-runners", async () => {
  const cfg = bottles.readSettings().optionalRunner;
  return optionalRunner.detectOptionalRunners(cfg);
});

ipcMain.handle("run-optional-runner", async (_event, filePath) => {
  const cfg = bottles.readSettings().optionalRunner;
  return optionalRunner.launchOptionalRunner(
    String(filePath),
    cfg,
    (chunk) => sendToWindow("runner-log", chunk)
  );
});

ipcMain.handle("cancel-optional-runner", () => optionalRunner.cancelOptionalRunner());

ipcMain.handle("open-external-url", async (_event, rawUrl) => {
  const allowed = new Set(Object.values(optionalRunner.UPSTREAM_LINKS));
  const url = String(rawUrl || "");
  if (!allowed.has(url) && !appUpdater.isAllowedReleaseUrl(url)) {
    throw new Error("External link is not allowed.");
  }
  await shell.openExternal(url);
  return { ok: true };
});

ipcMain.handle("app-get-update-state", () => ({
  currentVersion: appUpdater.CURRENT_VERSION,
  lastCheck: lastAppUpdateInfo,
  downloading: appUpdateInFlight,
}));

ipcMain.handle("app-check-update", async () => {
  try {
    const info = await appUpdater.checkForCrossMacUpdate();
    if (info && info.ok) {
      lastAppUpdateInfo = info;
    }
    return info;
  } catch (err) {
    return {
      ok: false,
      error: err?.message || String(err),
      currentVersion: appUpdater.CURRENT_VERSION,
      checkedAt: Date.now(),
    };
  }
});

ipcMain.handle("app-download-install-update", async (_event, opts) => {
  if (appUpdateInFlight) {
    throw new Error("A CrossMac update download is already in progress.");
  }
  appUpdateInFlight = true;
  const controller = new AbortController();
  appUpdateAbort = controller;
  try {
    let releaseInfo = lastAppUpdateInfo;
    if (!releaseInfo || !releaseInfo.setupAsset) {
      releaseInfo = await appUpdater.checkForCrossMacUpdate({ signal: controller.signal });
      if (releaseInfo && releaseInfo.ok) {
        lastAppUpdateInfo = releaseInfo;
      }
    }
    if (!releaseInfo?.setupAsset?.url) {
      throw new Error("No Windows installer asset was found on the latest release.");
    }
    const res = await appUpdater.downloadCrossMacUpdate({
      releaseInfo,
      onProgress: (p) => sendToWindow("app-update-progress", p),
      signal: controller.signal,
    });
    if (opts?.launch === false) {
      return { ...res, launched: false };
    }
    const launchRes = appUpdater.launchCrossMacInstaller(res.filePath);
    if (launchRes.launched) {
      const quitTimer = setTimeout(() => {
        isQuitting = true;
        app.quit();
      }, 450);
      quitTimer.unref?.();
    }
    return { ...res, launched: Boolean(launchRes.launched) };
  } finally {
    appUpdateInFlight = false;
    appUpdateAbort = null;
  }
});

ipcMain.handle("app-cancel-update-download", () => {
  if (appUpdateAbort) {
    appUpdateAbort.abort();
    return { ok: true, canceled: true };
  }
  return { ok: true, canceled: false };
});

ipcMain.handle("get-system-apps", () => optionalRunner.getSystemAppsCatalog());

ipcMain.handle("launch-system-app", async (_event, bundleId) => {
  return optionalRunner.launchSystemApp(
    bundleId == null ? "" : String(bundleId),
    (chunk) => sendToWindow("runner-log", chunk)
  );
});

ipcMain.handle("probe-wsm-host", async () => {
  return optionalRunner.probeWsmHostReadiness(paths.getHome());
});

ipcMain.handle("download-wsm-installer", async (_event, opts) => {
  if (wsmDownloadInFlight) {
    throw new Error("A macOS engine installer download is already in progress.");
  }
  wsmDownloadInFlight = true;
  try {
    const res = await optionalRunner.downloadOfficialWsmInstaller({
      destDir: path.join(paths.getHome(), "downloads"),
      onProgress: (p) => sendToWindow("wsm-download-progress", p),
    });
    if (opts?.launch !== false) {
      const openErr = await shell.openPath(res.filePath);
      return { ...res, launched: !openErr, openError: openErr || "" };
    }
    return { ...res, launched: false, openError: "" };
  } finally {
    wsmDownloadInFlight = false;
  }
});

ipcMain.handle("install-builtin-macos-engine", async () => {
  if (wsmDownloadInFlight) {
    throw new Error("A macOS engine download is already in progress.");
  }
  wsmDownloadInFlight = true;
  try {
    return await optionalRunner.installBuiltInMacOsEngine({
      onProgress: (p) => sendToWindow("wsm-download-progress", p),
    });
  } finally {
    wsmDownloadInFlight = false;
  }
});

ipcMain.handle("wsm-setup-plan", async () => {
  return wsmDaemon.getSetupPlan({ wsmInfo: optionalRunner.findOptionalWsm() });
});

ipcMain.handle("wsm-setup-storage", async () => {
  return wsmDaemon.chooseSetupStorage({ wsmInfo: optionalRunner.findOptionalWsm() });
});

ipcMain.handle("wsm-setup-open-existing", async () => {
  return wsmDaemon.openExistingRuntime({ wsmInfo: optionalRunner.findOptionalWsm() });
});

ipcMain.handle("wsm-setup-begin", async (_event, opts) => {
  return wsmDaemon.beginMacOsProvisioning({
    licenseAccepted: Boolean(opts?.licenseAccepted),
    retry: Boolean(opts?.retry),
    wsmInfo: optionalRunner.findOptionalWsm(),
  });
});

ipcMain.handle("wsm-setup-progress", async () => {
  return wsmDaemon.getSetupProgress();
});

ipcMain.handle("sync-wsm-apps", async (_event, opts) => {
  const res = await bottles.syncWsmAppsToBottles(opts || {}, nativeImage);
  refreshTrayMenu().catch(() => null);
  return res;
});

ipcMain.handle("wsm-daemon-status", async () => {
  return wsmDaemon.getWsmDaemonSnapshot({ wsmInfo: optionalRunner.findOptionalWsm() });
});

ipcMain.handle("wsm-restart-engine", async () => {
  const res = await wsmDaemon.restartWsmdDaemon(optionalRunner.findOptionalWsm(), { stopVmFirst: true });
  refreshTrayMenu().catch(() => null);
  return res;
});

ipcMain.handle("wsm-password-status", () => {
  return wsmPassword.getRuntimePasswordStatus(optionalRunner.findOptionalWsm());
});

ipcMain.handle("wsm-password-reveal", async () => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  const res = await wsmPassword.readRuntimePassword(wsmInfo, {
    ensureRunning: () => wsmDaemon.ensureWsmdRunning(wsmInfo).catch(() => null),
  });
  return { ok: true, username: res.username, password: res.password };
});

ipcMain.handle("wsm-password-copy", async () => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  const res = await wsmPassword.readRuntimePassword(wsmInfo, {
    ensureRunning: () => wsmDaemon.ensureWsmdRunning(wsmInfo).catch(() => null),
  });
  clipboard.writeText(res.password);
  return { ok: true, username: res.username };
});

ipcMain.handle("wsm-password-change", async (_event, newPassword) => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  const res = await wsmPassword.changeRuntimePassword(wsmInfo, String(newPassword || ""), {
    ensureRunning: () => wsmDaemon.ensureWsmdRunning(wsmInfo).catch(() => null),
  });
  refreshTrayMenu().catch(() => null);
  return { ok: true, username: res.username };
});

ipcMain.handle("wsm-vm-action", async (_event, action) => {
  const act = String(action || "").trim().toLowerCase();
  const wsmInfo = optionalRunner.findOptionalWsm();
  let res;
  if (act === "start") res = await wsmDaemon.vmStart({ wsmInfo });
  else if (act === "sleep") res = await wsmDaemon.vmSleep();
  else if (act === "stop") res = await wsmDaemon.vmStop({ wsmInfo });
  else throw new Error(`Unknown macOS VM action: ${act}`);
  refreshTrayMenu().catch(() => null);
  return res;
});

ipcMain.handle("wsm-desktop-mode", async (_event, opts) => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  const res = opts?.open
    ? await wsmDaemon.openMacDesktop({ wsmInfo })
    : await wsmDaemon.setDesktopMode(Boolean(opts?.enabled), { wsmInfo });
  refreshTrayMenu().catch(() => null);
  return res;
});

ipcMain.handle("wsm-save-resources", async (_event, opts) => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  return wsmDaemon.setVmResources(opts?.cpus, opts?.memoryMib, { wsmInfo });
});

ipcMain.handle("wsm-save-graphics", async (_event, opts) => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  return wsmDaemon.setVmGraphics(opts?.mode, { wsmInfo });
});

ipcMain.handle("wsm-set-share", async (_event, opts) => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  const res = await wsmDaemon.setFileShare(Boolean(opts?.enabled), { wsmInfo });
  refreshTrayMenu().catch(() => null);
  return res;
});

ipcMain.handle("wsm-set-ui-scale", async (_event, opts) => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  return wsmDaemon.setUiScale(opts?.value, { wsmInfo });
});

ipcMain.handle("wsm-set-auto-start", async (_event, opts) => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  return wsmDaemon.setAutoStart(Boolean(opts?.enabled), { wsmInfo });
});

ipcMain.handle("wsm-compact-disk", async () => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  return wsmDaemon.compactVmViaWsmd({ wsmInfo });
});

ipcMain.handle("open-shared-folder", async () => {
  const dir = getSharedFolderPath();
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
  return {
    ok: true,
    windowsPath: dir,
    guestPath: wsmDaemon.toGuestWindowsPath(dir),
  };
});

ipcMain.handle("wsm-reveal-windows-drives", async () => {
  const wsmInfo = optionalRunner.findOptionalWsm();
  return wsmDaemon.revealWindowsDrivesInFinder({ wsmInfo });
});

ipcMain.handle("open-files-in-bottle", async (_event, bottleId, filePaths) => {
  const id = String(bottleId || "").trim();
  const bottle = bottles.listBottles().find((b) => b.id === id);
  if (!bottle) {
    throw new Error("Bottle not found.");
  }
  const isExternal = bottle.launchMode === "external-runner" || bottle.preferredMode === "external";
  if (!isExternal || !bottle.bundleId) {
    throw new Error("Drop-to-open is supported for Mode 2 macOS bottles.");
  }
  const validPaths = (Array.isArray(filePaths) ? filePaths : [])
    .map((p) => String(p || "").trim())
    .filter((p) => p && fs.existsSync(p));
  if (validPaths.length === 0) {
    throw new Error("No valid local files were dropped.");
  }
  const wsmInfo = optionalRunner.findOptionalWsm();
  return wsmDaemon.openFilesInMacApp(bottle.bundleId, validPaths, { wsmInfo });
});

ipcMain.handle("copy-files-to-shared", async (_event, filePaths) => {
  const dir = getSharedFolderPath();
  fs.mkdirSync(dir, { recursive: true });
  const copiedNames = [];
  for (const raw of (Array.isArray(filePaths) ? filePaths : [])) {
    const src = String(raw || "").trim();
    if (!src || !fs.existsSync(src)) continue;
    let stat;
    try { stat = fs.statSync(src); } catch { continue; }
    if (!stat.isFile()) continue;
    const ext = path.extname(src);
    const stem = path.basename(src, ext);
    let candidate = `${stem}${ext}`;
    let idx = 1;
    while (fs.existsSync(path.join(dir, candidate))) {
      candidate = `${stem}-${idx}${ext}`;
      idx += 1;
    }
    fs.copyFileSync(src, path.join(dir, candidate));
    copiedNames.push(candidate);
  }
  return {
    ok: true,
    copied: copiedNames.length,
    files: copiedNames,
    windowsPath: dir,
    guestPath: wsmDaemon.toGuestWindowsPath(dir),
  };
});
