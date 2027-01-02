"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const { inspectMacPackage } = require("./inspector");
const optionalRunner = require("./optional-runner");
const { DEFAULT_OPTIONAL_RUNNER, normalizeOptionalRunner } = optionalRunner;
const paths = require("./paths");
const { matchRecipe, writeBottleIcons } = require("./recipes");
const winOs = require("./windows-os");
const wsmDaemon = require("./wsm-daemon");

function isLocalPackagePath(filePath) {
  const s = String(filePath || "").trim();
  if (!s || s.startsWith("/")) return false;
  if (!/\.(dmg|zip|pkg|app)$/i.test(s)) return false;
  return fs.existsSync(s);
}

function sanitizeId(raw) {
  return String(raw || "app")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "mac-app";
}

function resolveChildDir(rootDir, rawId, label = "ID") {
  const id = String(rawId ?? "").trim();
  if (!id || id === "." || id === ".." || /[\\/:*\0]/.test(id)) {
    throw new Error(`Invalid ${label}: ${id || "empty"}`);
  }
  const rootResolved = path.resolve(rootDir);
  const childResolved = path.resolve(rootResolved, id);
  const prefix = rootResolved.endsWith(path.sep) ? rootResolved : `${rootResolved}${path.sep}`;
  const inside = process.platform === "win32"
    ? childResolved.toLowerCase().startsWith(prefix.toLowerCase())
    : childResolved.startsWith(prefix);
  if (!inside || path.dirname(childResolved).toLowerCase() !== rootResolved.toLowerCase()) {
    throw new Error(`Invalid ${label}: path escapes storage directory.`);
  }
  return childResolved;
}

function resolveBottleDir(bottleId) {
  return resolveChildDir(paths.bottlesDir(), bottleId, "bottle ID");
}

function resolveTrashDir(trashId) {
  return resolveChildDir(paths.trashDir(), trashId, "trash ID");
}

function dirSizeBytes(dir) {
  let total = 0;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) total += dirSizeBytes(full);
      else if (entry.isFile()) {
        try { total += fs.statSync(full).size; } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
  return total;
}

const VALID_WINDOW_MATERIALS = ["mica", "mica-alt", "acrylic", "solid"];

function normalizeTheme(value) {
  return String(value || "").trim().toLowerCase() === "light" ? "light" : "dark";
}

function normalizeWindowMaterial(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return VALID_WINDOW_MATERIALS.includes(normalized) ? normalized : "mica";
}

function readSettings() {
  const defaults = {
    theme: "dark",
    windowMaterial: "mica",
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    welcomeCompleted: false,
    keepInTrayOnClose: false,
    autoCheckUpdates: true,
    optionalRunner: { ...DEFAULT_OPTIONAL_RUNNER },
  };
  try {
    const data = JSON.parse(fs.readFileSync(paths.configPath(), "utf8"));
    if (!data || typeof data !== "object") return defaults;
    return {
      ...defaults,
      ...data,
      theme: normalizeTheme(data.theme),
      windowMaterial: normalizeWindowMaterial(data.windowMaterial),
      welcomeCompleted: Boolean(data.welcomeCompleted),
      keepInTrayOnClose: Boolean(data.keepInTrayOnClose),
      autoCheckUpdates: data.autoCheckUpdates !== false,
      optionalRunner: normalizeOptionalRunner(data.optionalRunner),
    };
  } catch {
    return defaults;
  }
}

function saveSettings(changes) {
  const current = readSettings();
  const next = { ...current, ...(changes || {}) };
  next.theme = normalizeTheme(next.theme);
  next.windowMaterial = normalizeWindowMaterial(next.windowMaterial);
  next.welcomeCompleted = Boolean(next.welcomeCompleted);
  next.keepInTrayOnClose = Boolean(next.keepInTrayOnClose);
  next.autoCheckUpdates = Boolean(next.autoCheckUpdates);
  if (changes && Object.prototype.hasOwnProperty.call(changes, "optionalRunner")) {
    next.optionalRunner = normalizeOptionalRunner({
      ...current.optionalRunner,
      ...(changes.optionalRunner || {}),
    });
  } else {
    next.optionalRunner = normalizeOptionalRunner(current.optionalRunner);
  }
  fs.mkdirSync(paths.getHome(), { recursive: true });
  fs.writeFileSync(paths.configPath(), JSON.stringify(next, null, 2) + "\n", "utf8");
  return next;
}

function hydrateBottle(bottleDir) {
  const manifestPath = path.join(bottleDir, "bottle.json");
  if (!fs.existsSync(manifestPath)) return null;
  const meta = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const iconPng = meta.iconPngPath ? path.join(bottleDir, meta.iconPngPath) : path.join(bottleDir, "icon.png");
  let iconDataUrl = null;
  if (fs.existsSync(iconPng)) {
    try {
      iconDataUrl = `data:image/png;base64,${fs.readFileSync(iconPng).toString("base64")}`;
    } catch { /* ignore */ }
  }
  const desktopLnk = winOs.desktopShortcutPath(meta.name);
  const startLnk = winOs.startMenuShortcutPath(meta.name);
  const supportsNative = meta.supportsNative !== false && meta.launchMode !== "external-runner";
  const preferredMode = !supportsNative || meta.preferredMode === "external" ? "external" : "native";
  return {
    ...meta,
    supportsNative,
    preferredMode,
    bottleDir,
    iconDataUrl,
    diskBytes: meta.diskBytes || dirSizeBytes(bottleDir),
    shortcuts: {
      desktop: fs.existsSync(desktopLnk),
      startMenu: fs.existsSync(startLnk),
    },
  };
}

function listBottles() {
  const root = paths.bottlesDir();
  if (!fs.existsSync(root)) return [];
  const items = [];
  for (const dirent of fs.readdirSync(root, { withFileTypes: true })) {
    if (!dirent.isDirectory() || dirent.name.startsWith(".staging-") || dirent.name.startsWith(".prev-")) continue;
    try {
      const b = hydrateBottle(path.join(root, dirent.name));
      if (b) items.push(b);
    } catch { /* skip broken */ }
  }
  items.sort((a, b) => (b.lastLaunchedAt || b.installedAt || 0) - (a.lastLaunchedAt || a.installedAt || 0));
  return items;
}

async function applyShortcutsForBottle(bottle, { desktop, startMenu }) {
  const { target, prefixArgs } = paths.getSelfExecutable();
  const iconPath = bottle.iconPath ? path.join(bottle.bottleDir, bottle.iconPath) : "";
  const args = [...prefixArgs.map((a) => `"${a}"`), `--launch-bottle="${bottle.bottleDir}"`].join(" ");
  const desktopLnk = winOs.desktopShortcutPath(bottle.name);
  const startLnk = winOs.startMenuShortcutPath(bottle.name);

  if (desktop) {
    await winOs.createShortcut({
      target,
      args,
      workDir: bottle.bottleDir,
      iconPath,
      description: `Launch ${bottle.name} via CrossMac`,
      lnkPath: desktopLnk,
    });
  } else {
    winOs.removeShortcut(desktopLnk);
  }

  if (startMenu) {
    await winOs.createShortcut({
      target,
      args,
      workDir: bottle.bottleDir,
      iconPath,
      description: `Launch ${bottle.name} via CrossMac`,
      lnkPath: startLnk,
    });
  } else {
    winOs.removeShortcut(startLnk);
  }
}

async function installFromDmg(dmgPath, options = {}, onProgress = () => {}, nativeImage = null) {
  const started = Date.now();
  onProgress(8, "Inspecting macOS package…");
  const inspection = await inspectMacPackage(dmgPath);
  if (inspection.compatibility === "macos-only") {
    throw new Error(
      `${inspection.appName} is a compiled native macOS binary (${inspection.arch.join("/") || "Mach-O"}) and cannot run directly on Windows.`
    );
  }

  const recipe = matchRecipe(inspection);
  if (!recipe) {
    throw new Error(`No compatible Windows recipe found for ${inspection.appName}.`);
  }

  const id = sanitizeId(inspection.bundleId || inspection.appName);
  const bottlesRoot = paths.bottlesDir();
  const bottleDir = path.join(bottlesRoot, id);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const stagingDir = path.join(bottlesRoot, `.staging-${id}-${stamp}`);
  const prevDir = path.join(bottlesRoot, `.prev-${id}-${stamp}`);
  const hadExisting = fs.existsSync(bottleDir);
  let movedOld = false;

  fs.mkdirSync(stagingDir, { recursive: true });
  fs.mkdirSync(path.join(stagingDir, "userData"), { recursive: true });

  let result;
  try {
    result = await recipe.install({
      inspection,
      bottleDir: stagingDir,
      nativeImage,
      onProgress,
    });

    const diskBytes = dirSizeBytes(stagingDir);
    const bottle = {
      id,
      name: inspection.appName,
      bundleId: inspection.bundleId,
      version: inspection.version,
      engine: inspection.engine,
      recipeId: recipe.id,
      recipeName: recipe.name,
      launchMode: result.launchMode,
      mainEntry: result.mainEntry,
      appDir: "app",
      resourcesDir: "resources",
      userDataDir: "userData",
      iconPath: result.iconPath,
      iconPngPath: result.iconPngPath,
      sourcePath: inspection.sourcePath,
      skippedNative: result.skippedNative || [],
      options: result.options || {},
      diskBytes,
      supportsNative: true,
      preferredMode: "native",
      installedAt: Date.now(),
      installElapsedMs: Date.now() - started,
      lastLaunchedAt: null,
      launchCount: 0,
    };

    if (hadExisting) {
      const existingUserData = path.join(bottleDir, "userData");
      if (fs.existsSync(existingUserData)) {
        fs.cpSync(existingUserData, path.join(stagingDir, "userData"), { recursive: true, force: true });
      }
      const existingManifestPath = path.join(bottleDir, "bottle.json");
      if (fs.existsSync(existingManifestPath)) {
        try {
          const prevMeta = JSON.parse(fs.readFileSync(existingManifestPath, "utf8"));
          bottle.lastLaunchedAt = prevMeta.lastLaunchedAt || null;
          bottle.launchCount = prevMeta.launchCount || 0;
          if (prevMeta.preferredMode === "external") bottle.preferredMode = "external";
        } catch { /* ignore */ }
      }
      bottle.diskBytes = dirSizeBytes(stagingDir);
    }

    fs.writeFileSync(path.join(stagingDir, "bottle.json"), JSON.stringify(bottle, null, 2) + "\n", "utf8");

    if (hadExisting) {
      try {
        fs.renameSync(bottleDir, prevDir);
        movedOld = true;
      } catch (err) {
        if (err && (err.code === "EBUSY" || err.code === "EPERM" || err.code === "EACCES")) {
          throw new Error(`Close ${inspection.appName} before reinstalling this bottle.`);
        }
        throw err;
      }
    }

    fs.renameSync(stagingDir, bottleDir);
    if (movedOld) {
      try { fs.rmSync(prevDir, { recursive: true, force: true }); } catch { /* ignore leftover cleanup */ }
    }

    onProgress(92, "Creating Windows shortcuts...");
    const createDesktop = options.desktopShortcut !== false;
    const createStart = options.startMenuShortcut !== false;
    const hydrated = { ...bottle, bottleDir };
    if (createDesktop || createStart) {
      await applyShortcutsForBottle(hydrated, { desktop: createDesktop, startMenu: createStart });
    }

    onProgress(100, "Ready to launch");
    return hydrateBottle(bottleDir);
  } catch (err) {
    if (movedOld && !fs.existsSync(bottleDir) && fs.existsSync(prevDir)) {
      try { fs.renameSync(prevDir, bottleDir); } catch { /* ignore restore error */ }
    }
    try {
      if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch { /* ignore staging cleanup */ }
    throw err;
  }
}

function launchBottle(bottleId, extraEnv = {}, onRunnerLog = () => {}) {
  const bottleDir = resolveBottleDir(bottleId);
  const manifestPath = path.join(bottleDir, "bottle.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Bottle not found: ${bottleId}`);
  }
  const bottle = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const wantsExternal = bottle.preferredMode === "external" || bottle.launchMode === "external-runner";

  if (wantsExternal) {
    const runnerCfg = readSettings().optionalRunner;
    if (!runnerCfg.enabled) {
      throw new Error("Enable Optional macOS-only runner in Settings to launch this app in External Runner mode.");
    }
    const hasSource = Boolean(bottle.sourcePath && fs.existsSync(bottle.sourcePath));
    if (!hasSource) {
      const canTryWsmBundle = Boolean(bottle.bundleId) &&
        (runnerCfg.provider === "auto" || runnerCfg.provider === "wsm") &&
        Boolean(optionalRunner.findOptionalWsm());
      if (!canTryWsmBundle) {
        const fallbackMsg = bottle.supportsNative === false || bottle.launchMode === "external-runner"
          ? "Re-add the package from its .dmg or .zip."
          : "Re-add the package or switch back to Zero-VM Native mode.";
        throw new Error(`Original package not found: ${bottle.sourcePath || "missing"}. ${fallbackMsg}`);
      }
    }
    bottle.lastLaunchedAt = Date.now();
    bottle.launchCount = (bottle.launchCount || 0) + 1;
    fs.writeFileSync(manifestPath, JSON.stringify(bottle, null, 2) + "\n", "utf8");
    return optionalRunner.launchOptionalRunner(
      hasSource ? bottle.sourcePath : "",
      runnerCfg,
      onRunnerLog,
      { bundleId: bottle.bundleId || "" }
    ).then((res) => ({
      ...res,
      bottleId,
      mode: "external",
    }));
  }

  const env = { ...process.env, ...extraEnv };
  let proc;

  if (bottle.launchMode === "java") {
    const javaBin = paths.findJava();
    if (!javaBin) throw new Error("Java (javaw.exe) is not installed on this computer.");
    const jarPath = path.join(bottleDir, bottle.appDir || "app", bottle.mainEntry);
    if (!fs.existsSync(jarPath)) throw new Error(`Java archive not found: ${bottle.mainEntry}`);
    proc = spawn(javaBin, ["-jar", jarPath], {
      cwd: path.join(bottleDir, bottle.appDir || "app"),
      detached: true,
      stdio: "ignore",
      windowsHide: false,
      env,
    });
  } else if (bottle.launchMode === "python") {
    const pyBin = path.join(bottleDir, ".venv", "Scripts", "pythonw.exe");
    const pyFallback = path.join(bottleDir, ".venv", "Scripts", "python.exe");
    const bin = fs.existsSync(pyBin) ? pyBin : fs.existsSync(pyFallback) ? pyFallback : paths.findUvOrPython().python;
    if (!bin) throw new Error("Python runtime was not found on this computer.");
    const entry = path.join(bottleDir, bottle.appDir || "app", bottle.mainEntry);
    if (!fs.existsSync(entry)) throw new Error(`Python entry file not found: ${bottle.mainEntry}`);
    proc = spawn(bin, [entry], {
      cwd: path.join(bottleDir, bottle.appDir || "app"),
      detached: true,
      stdio: "ignore",
      windowsHide: false,
      env,
    });
  } else {
    const { target, prefixArgs } = paths.getSelfExecutable();
    if (!fs.existsSync(target)) throw new Error(`CrossMac runtime executable not found: ${target}`);
    const entry = path.join(bottleDir, bottle.appDir || "app", bottle.mainEntry || "main.js");
    if (!fs.existsSync(entry)) throw new Error(`Bottle entry file not found: ${bottle.mainEntry || "main.js"}`);
    proc = spawn(target, [...prefixArgs, `--launch-bottle=${bottleDir}`], {
      cwd: bottleDir,
      detached: true,
      stdio: "ignore",
      windowsHide: false,
      env,
    });
  }

  proc.on("error", () => {});
  proc.unref();

  bottle.lastLaunchedAt = Date.now();
  bottle.launchCount = (bottle.launchCount || 0) + 1;
  fs.writeFileSync(manifestPath, JSON.stringify(bottle, null, 2) + "\n", "utf8");

  return { ok: true, pid: proc.pid, bottleId, mode: "native" };
}

async function installExternalBottle(dmgPath, options = {}, onProgress = () => {}, nativeImage = null) {
  const started = Date.now();
  onProgress(15, "Inspecting macOS package...");
  const inspection = await inspectMacPackage(dmgPath);
  const id = sanitizeId(inspection.bundleId || inspection.appName);
  const bottlesRoot = paths.bottlesDir();
  const bottleDir = path.join(bottlesRoot, id);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const stagingDir = path.join(bottlesRoot, `.staging-${id}-${stamp}`);
  const prevDir = path.join(bottlesRoot, `.prev-${id}-${stamp}`);
  const hadExisting = fs.existsSync(bottleDir);
  let movedOld = false;

  fs.mkdirSync(stagingDir, { recursive: true });
  fs.mkdirSync(path.join(stagingDir, "userData"), { recursive: true });

  try {
    onProgress(55, "Converting macOS icon to Windows .ico...");
    const icons = await writeBottleIcons({ inspection, bottleDir: stagingDir, nativeImage });

    const bottle = {
      id,
      name: inspection.appName,
      bundleId: inspection.bundleId,
      version: inspection.version,
      engine: inspection.engine,
      recipeId: "external-runner",
      recipeName: "External Runner Bottle",
      launchMode: "external-runner",
      supportsNative: false,
      preferredMode: "external",
      mainEntry: "",
      appDir: "app",
      resourcesDir: "resources",
      userDataDir: "userData",
      iconPath: icons.iconIcoPath ? "icon.ico" : null,
      iconPngPath: icons.iconPngPath ? "icon.png" : null,
      sourcePath: inspection.sourcePath,
      skippedNative: [],
      options: {},
      diskBytes: dirSizeBytes(stagingDir),
      installedAt: Date.now(),
      installElapsedMs: Date.now() - started,
      lastLaunchedAt: null,
      launchCount: 0,
    };

    if (hadExisting) {
      const existingManifestPath = path.join(bottleDir, "bottle.json");
      if (fs.existsSync(existingManifestPath)) {
        try {
          const prevMeta = JSON.parse(fs.readFileSync(existingManifestPath, "utf8"));
          bottle.lastLaunchedAt = prevMeta.lastLaunchedAt || null;
          bottle.launchCount = prevMeta.launchCount || 0;
        } catch { /* ignore */ }
      }
    }

    fs.writeFileSync(path.join(stagingDir, "bottle.json"), JSON.stringify(bottle, null, 2) + "\n", "utf8");

    if (hadExisting) {
      try {
        fs.renameSync(bottleDir, prevDir);
        movedOld = true;
      } catch (err) {
        if (err && (err.code === "EBUSY" || err.code === "EPERM" || err.code === "EACCES")) {
          throw new Error(`Close ${inspection.appName} before updating this bottle.`);
        }
        throw err;
      }
    }

    fs.renameSync(stagingDir, bottleDir);
    if (movedOld) {
      try { fs.rmSync(prevDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }

    onProgress(90, "Creating Windows shortcuts...");
    const createDesktop = options.desktopShortcut !== false;
    const createStart = options.startMenuShortcut !== false;
    if (createDesktop || createStart) {
      await applyShortcutsForBottle({ ...bottle, bottleDir }, { desktop: createDesktop, startMenu: createStart });
    }

    onProgress(100, "Ready in External Runner mode");
    return hydrateBottle(bottleDir);
  } catch (err) {
    if (movedOld && !fs.existsSync(bottleDir) && fs.existsSync(prevDir)) {
      try { fs.renameSync(prevDir, bottleDir); } catch { /* ignore */ }
    }
    try {
      if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch { /* ignore */ }
    throw err;
  }
}

function setBottleMode(bottleId, mode) {
  if (mode !== "native" && mode !== "external") {
    throw new Error(`Invalid launch mode: ${mode}`);
  }
  const bottleDir = resolveBottleDir(bottleId);
  const manifestPath = path.join(bottleDir, "bottle.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Bottle not found: ${bottleId}`);
  }
  const bottle = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const supportsNative = bottle.supportsNative !== false && bottle.launchMode !== "external-runner";
  if (mode === "native" && !supportsNative) {
    throw new Error(`${bottle.name} is a compiled macOS-only binary and requires External Runner mode.`);
  }
  bottle.preferredMode = mode;
  fs.writeFileSync(manifestPath, JSON.stringify(bottle, null, 2) + "\n", "utf8");
  return hydrateBottle(bottleDir);
}

async function uninstallBottle(bottleId, options = {}) {
  const bottleDir = resolveBottleDir(bottleId);
  const manifestPath = path.join(bottleDir, "bottle.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Bottle not found: ${bottleId}`);
  }
  const meta = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const trashId = `${path.basename(bottleDir)}-${Date.now()}`;
  const trashPath = resolveTrashDir(trashId);
  fs.mkdirSync(paths.trashDir(), { recursive: true });
  try {
    fs.renameSync(bottleDir, trashPath);
  } catch (err) {
    if (err && (err.code === "EBUSY" || err.code === "EPERM" || err.code === "EACCES")) {
      throw new Error(`Close ${meta.name} before removing this bottle.`);
    }
    throw err;
  }

  const hadDesktop = fs.existsSync(winOs.desktopShortcutPath(meta.name));
  const hadStartMenu = fs.existsSync(winOs.startMenuShortcutPath(meta.name));
  winOs.removeShortcut(winOs.desktopShortcutPath(meta.name));
  winOs.removeShortcut(winOs.startMenuShortcutPath(meta.name));

  const bundleId = String(meta.bundleId || "").trim();
  const guestBundlePath = String(meta.guestBundlePath || "").trim();
  const isVmBottle =
    meta.launchMode === "external-runner" ||
    meta.preferredMode === "external" ||
    meta.recipeId === "wsm-sync" ||
    Boolean(meta.options?.wsmSynced) ||
    Boolean(guestBundlePath);
  const vmRemoval = {
    attempted: false,
    ok: true,
    removedFromRegistry: false,
    guestRemoved: false,
    pendingGuestRemoval: false,
    isSystemApp: bundleId.toLowerCase().startsWith("com.apple."),
    bundlePath: guestBundlePath,
    error: "",
  };

  if (options.removeFromVm !== false && bundleId) {
    const daemonBaseUrl = options.daemonBaseUrl || wsmDaemon.DEFAULT_WSMD_BASE;
    let shouldRemove = false;
    let ensureRunning = false;
    let wsmInfo = options.wsmInfo || null;

    if (isVmBottle) {
      if (!wsmInfo && !options.daemonBaseUrl) {
        wsmInfo = optionalRunner.findOptionalWsm();
      }
      if (options.daemonBaseUrl || (wsmInfo && (wsmInfo.wsmPath || wsmInfo.provisioned))) {
        shouldRemove = true;
        ensureRunning = !options.daemonBaseUrl;
      }
    } else {
      // Pure Mode 1 bottles never start wsmd.exe; only remove from VM if already running and registered.
      const healthy = await wsmDaemon.isWsmdHealthy({ baseUrl: daemonBaseUrl, timeoutMs: 1200 }).catch(() => false);
      if (healthy) {
        try {
          const listRes = await wsmDaemon.requestWsmd("GET", "/api/apps", null, {
            baseUrl: daemonBaseUrl,
            timeoutMs: 2500,
          });
          const apps = listRes.ok && listRes.data ? optionalRunner.parseWsmAppsOutput(JSON.stringify(listRes.data)) : [];
          const match = apps.find((a) => String(a?.id || "").trim().toLowerCase() === bundleId.toLowerCase());
          if (match) {
            shouldRemove = true;
            ensureRunning = false;
          }
        } catch { /* ignore read-only probe error for Mode 1 bottle */ }
      }
    }

    if (shouldRemove) {
      vmRemoval.attempted = true;
      try {
        const res = await wsmDaemon.removeAppViaWsmd(bundleId, {
          baseUrl: daemonBaseUrl,
          wsmInfo,
          ensureRunning,
          guestBundlePath,
        });
        vmRemoval.ok = Boolean(res.ok);
        vmRemoval.removedFromRegistry = Boolean(res.removedFromRegistry);
        vmRemoval.guestRemoved = Boolean(res.guestRemoved);
        vmRemoval.pendingGuestRemoval = Boolean(res.pendingGuestRemoval);
        vmRemoval.isSystemApp = Boolean(res.isSystemApp);
        vmRemoval.bundlePath = String(res.bundlePath || guestBundlePath || "");
        vmRemoval.error = String(res.error || "");
      } catch (err) {
        vmRemoval.ok = false;
        vmRemoval.error = String(err?.message || err);
      }
    }
  }

  return { ok: true, trashId, bottleId, name: meta.name, hadDesktop, hadStartMenu, vmRemoval };
}

async function restoreBottle(trashId, restoreShortcuts = { desktop: true, startMenu: true }) {
  const trashPath = resolveTrashDir(trashId);
  const manifestPath = path.join(trashPath, "bottle.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error("Trashed bottle is no longer available.");
  }
  const meta = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const targetDir = resolveBottleDir(meta.id);
  fs.mkdirSync(paths.bottlesDir(), { recursive: true });
  if (fs.existsSync(targetDir)) {
    try {
      fs.rmSync(targetDir, { recursive: true, force: true });
    } catch (err) {
      if (err && (err.code === "EBUSY" || err.code === "EPERM" || err.code === "EACCES")) {
        throw new Error(`Close ${meta.name} before restoring this bottle.`);
      }
      throw err;
    }
  }
  fs.renameSync(trashPath, targetDir);
  await applyShortcutsForBottle({ ...meta, bottleDir: targetDir }, restoreShortcuts);
  return hydrateBottle(targetDir);
}

async function toggleShortcuts(bottleId, flags) {
  const bottleDir = resolveBottleDir(bottleId);
  const bottle = hydrateBottle(bottleDir);
  if (!bottle) throw new Error(`Bottle not found: ${bottleId}`);
  await applyShortcutsForBottle(bottle, {
    desktop: Boolean(flags?.desktop),
    startMenu: Boolean(flags?.startMenu),
  });
  return hydrateBottle(bottleDir);
}

async function syncWsmAppsToBottles(options = {}, nativeImage = null, injectedApps = null) {
  const daemonBaseUrl = options.daemonBaseUrl || wsmDaemon.DEFAULT_WSMD_BASE;
  let apps = [];
  let wsmRoot = options.wsmRoot || null;
  let daemonHealthy = false;
  let guestVerified = false;
  const missingIds = [];

  if (Array.isArray(injectedApps)) {
    apps = injectedApps;
  } else {
    daemonHealthy = await wsmDaemon.isWsmdHealthy({ baseUrl: daemonBaseUrl });
    const wsmInfo = optionalRunner.findOptionalWsm();
    if (!daemonHealthy && (!wsmInfo || !wsmInfo.wsmPath)) {
      throw new Error("Built-in macOS Engine is not installed yet.");
    }
    if (!wsmRoot && wsmInfo) {
      wsmRoot = wsmInfo.wsmRoot || (wsmInfo.wsmPath ? path.resolve(path.dirname(wsmInfo.wsmPath), "..") : null);
    }
    if (daemonHealthy) {
      try {
        const res = await wsmDaemon.requestWsmd("GET", "/api/apps", null, {
          baseUrl: daemonBaseUrl,
          timeoutMs: 3000,
        });
        if (res.ok && res.data) {
          apps = optionalRunner.parseWsmAppsOutput(JSON.stringify(res.data));
        }
      } catch { /* fall back to CLI below */ }
    }
    if (apps.length === 0 && wsmInfo?.wsmPath) {
      apps = await optionalRunner.listWsmApps(wsmInfo.wsmPath, wsmInfo);
    }
  }

  let verifiedApps = apps;
  const shouldCheckGuest = options.reconcileMissing !== false && !Array.isArray(injectedApps) && daemonHealthy;
  if (shouldCheckGuest) {
    try {
      const vmRes = await wsmDaemon.requestWsmd("GET", "/api/vm/status", null, {
        baseUrl: daemonBaseUrl,
        timeoutMs: 2500,
      });
      const vm = vmRes.ok ? vmRes.data : null;
      const vmState = String(vm?.state || "").toLowerCase();
      if (vm?.guest_connected === true && (vmState === "ready" || vmState === "running")) {
        guestVerified = true;
        const nextVerified = [];
        for (const app of apps) {
          if (!app || typeof app !== "object") continue;
          const appId = String(app.id || "").trim();
          if (appId && !appId.toLowerCase().startsWith("com.apple.")) {
            const chk = await wsmDaemon.checkAppViaWsmd(appId, { baseUrl: daemonBaseUrl, quiet: true }).catch(() => null);
            if (chk && chk.reason === "missing") {
              missingIds.push(appId);
              await wsmDaemon.removeAppViaWsmd(appId, { baseUrl: daemonBaseUrl }).catch(() => null);
              continue;
            }
          }
          nextVerified.push(app);
        }
        verifiedApps = nextVerified;
      }
    } catch { /* keep unverified apps list if guest check fails */ }
  }

  fs.mkdirSync(paths.bottlesDir(), { recursive: true });
  let synced = 0;
  let updated = 0;
  let skippedNative = 0;

  for (const app of verifiedApps) {
    if (!app || typeof app !== "object") continue;
    const rawId = app.id || app.name;
    if (!rawId) continue;
    const id = sanitizeId(rawId);
    const bottleDir = path.join(paths.bottlesDir(), id);
    const manifestPath = path.join(bottleDir, "bottle.json");
    let prevMeta = null;

    if (fs.existsSync(manifestPath)) {
      try {
        prevMeta = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      } catch { /* treat as fresh */ }
      if (prevMeta && prevMeta.supportsNative !== false && prevMeta.launchMode !== "external-runner") {
        skippedNative++;
        continue;
      }
    }

    fs.mkdirSync(bottleDir, { recursive: true });
    fs.mkdirSync(path.join(bottleDir, "userData"), { recursive: true });

    let iconPath = prevMeta?.iconPath || null;
    let iconPngPath = prevMeta?.iconPngPath || null;
    if (wsmRoot && app.id) {
      const icoSrc = path.join(wsmRoot, "runtime", "apps", "icons", `${app.id}.ico`);
      if (fs.existsSync(icoSrc)) {
        const icoDest = path.join(bottleDir, "icon.ico");
        try {
          fs.copyFileSync(icoSrc, icoDest);
          iconPath = "icon.ico";
          if (nativeImage && typeof nativeImage.createFromPath === "function") {
            const img = nativeImage.createFromPath(icoDest);
            if (img && !img.isEmpty()) {
              fs.writeFileSync(path.join(bottleDir, "icon.png"), img.toPNG());
              iconPngPath = "icon.png";
            }
          }
        } catch { /* ignore icon copy failures */ }
      }
    }

    const bottle = {
      id,
      name: String(app.name || app.id).trim(),
      bundleId: String(app.id || id).trim(),
      version: String(app.version || "1.0").trim() || "1.0",
      engine: "macos-native",
      recipeId: "wsm-sync",
      recipeName: "macOS Runtime App",
      launchMode: "external-runner",
      supportsNative: false,
      preferredMode: "external",
      mainEntry: "",
      appDir: "app",
      resourcesDir: "resources",
      userDataDir: "userData",
      iconPath,
      iconPngPath,
      sourcePath: isLocalPackagePath(prevMeta?.sourcePath)
        ? prevMeta.sourcePath
        : String(app.bundlePath || prevMeta?.sourcePath || ""),
      guestBundlePath: String(app.bundlePath || prevMeta?.guestBundlePath || ""),
      skippedNative: [],
      options: {
        ...(prevMeta?.options || {}),
        wsmSynced: true,
        arch: String(app.arch || ""),
        missingInGuest: false,
      },
      diskBytes: dirSizeBytes(bottleDir),
      installedAt: prevMeta?.installedAt || Date.now(),
      installElapsedMs: prevMeta?.installElapsedMs || 0,
      lastLaunchedAt: prevMeta?.lastLaunchedAt || null,
      launchCount: prevMeta?.launchCount || 0,
    };

    fs.writeFileSync(manifestPath, JSON.stringify(bottle, null, 2) + "\n", "utf8");

    if (options.createShortcuts === true) {
      await applyShortcutsForBottle({ ...bottle, bottleDir }, { desktop: true, startMenu: true });
    }

    if (prevMeta) updated++;
    else synced++;
  }

  if (guestVerified || missingIds.length > 0) {
    const verifiedLower = new Set(
      verifiedApps
        .map((a) => String(a?.id || "").trim().toLowerCase())
        .filter(Boolean)
    );
    const missingLower = new Set(missingIds.map((id) => String(id).trim().toLowerCase()));
    let entries = [];
    try { entries = fs.readdirSync(paths.bottlesDir(), { withFileTypes: true }); } catch { entries = []; }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".staging-") || entry.name.startsWith(".prev-")) continue;
      const manifestPath = path.join(paths.bottlesDir(), entry.name, "bottle.json");
      if (!fs.existsSync(manifestPath)) continue;
      let meta;
      try { meta = JSON.parse(fs.readFileSync(manifestPath, "utf8")); } catch { continue; }
      if (!meta || meta.launchMode !== "external-runner" || meta.supportsNative !== false) continue;
      const bidLower = String(meta.bundleId || "").trim().toLowerCase();
      if (!bidLower || bidLower.startsWith("com.apple.")) continue;
      const isMissing = missingLower.has(bidLower) || (guestVerified && !verifiedLower.has(bidLower));
      if (isMissing && meta.options?.missingInGuest !== true) {
        meta.options = { ...(meta.options || {}), missingInGuest: true };
        try { fs.writeFileSync(manifestPath, JSON.stringify(meta, null, 2) + "\n", "utf8"); } catch { /* ignore */ }
      }
    }
  }

  return {
    ok: true,
    total: verifiedApps.length,
    synced,
    updated,
    skippedNative,
    prunedMissing: missingIds.length,
    missingIds,
    bottles: listBottles(),
  };
}

module.exports = {
  VALID_WINDOW_MATERIALS,
  normalizeWindowMaterial,
  resolveBottleDir,
  resolveTrashDir,
  readSettings,
  saveSettings,
  listBottles,
  hydrateBottle,
  installFromDmg,
  installExternalBottle,
  syncWsmAppsToBottles,
  setBottleMode,
  launchBottle,
  uninstallBottle,
  restoreBottle,
  toggleShortcuts,
};
