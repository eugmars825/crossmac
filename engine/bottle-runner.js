"use strict";

// CrossOver-style zero-VM shared runtime host for CrossMac bottles.
// Loaded at line 1 of main.js when `--launch-bottle=<dir>` is passed.

const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");

function sanitizeWindowOptions(opts, bottle) {
  const next = { ...(opts || {}) };
  // Strip macOS-only window chrome options that misbehave on Windows 10/11 unless explicitly overlaid.
  if ((next.titleBarStyle === "hiddenInset" || next.titleBarStyle === "hidden") && !next.titleBarOverlay) {
    delete next.titleBarStyle;
  }
  delete next.trafficLightPosition;
  delete next.vibrancy;
  delete next.visualEffectState;
  delete next.roundedCorners;
  if (!next.icon && !next.skipTaskbar && bottle.iconPath && fs.existsSync(bottle.iconPath)) {
    next.icon = bottle.iconPath;
  }
  return next;
}

function runBottle(bottleDirArg) {
  const bottleDir = path.resolve(bottleDirArg);
  const manifestPath = path.join(bottleDir, "bottle.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Bottle manifest not found: ${manifestPath}`);
  }
  const bottle = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (bottle.preferredMode === "external" || bottle.launchMode === "external-runner") {
    const { app, dialog } = require("electron");
    const { readSettings } = require("./bottles");
    const { findOptionalWsm, launchOptionalRunner } = require("./optional-runner");
    app.whenReady().then(async () => {
      try {
        const cfg = readSettings().optionalRunner;
        if (!cfg || !cfg.enabled) {
          throw new Error("Enable Optional macOS-only runner in CrossMac Settings to launch this app in External Runner mode.");
        }
        const hasSource = Boolean(bottle.sourcePath && fs.existsSync(bottle.sourcePath));
        if (!hasSource) {
          const canTryWsmBundle = Boolean(bottle.bundleId) &&
            (cfg.provider === "auto" || cfg.provider === "wsm") &&
            Boolean(findOptionalWsm());
          if (!canTryWsmBundle) {
            throw new Error(`Original package not found: ${bottle.sourcePath || "missing"}.`);
          }
        }
        const res = await launchOptionalRunner(
          hasSource ? bottle.sourcePath : "",
          cfg,
          () => {},
          { bundleId: bottle.bundleId || "" }
        );
        if (!res.ok) {
          dialog.showErrorBox("CrossMac External Runner", res.error || `Runner exited with code ${res.code}.`);
        }
      } catch (err) {
        dialog.showErrorBox("CrossMac External Runner", err.message || String(err));
      } finally {
        app.quit();
      }
    });
    return;
  }
  const appDir = path.resolve(bottleDir, bottle.appDir || "app");
  const resourcesDir = path.resolve(bottleDir, bottle.resourcesDir || "resources");
  const userDataDir = path.resolve(bottleDir, bottle.userDataDir || "userData");
  const iconPath = bottle.iconPath ? path.resolve(bottleDir, bottle.iconPath) : path.join(bottleDir, "icon.ico");
  const mainEntry = path.resolve(appDir, bottle.mainEntry || "main.js");

  fs.mkdirSync(userDataDir, { recursive: true });
  bottle.iconPath = iconPath;

  // Strip CrossMac wrapper flags so the hosted app sees clean argv.
  process.argv = process.argv.filter(
    (arg) => !arg.startsWith("--launch-bottle=") && arg !== "--bottle-smoke"
  );

  // Configure Electron identity & paths before requiring the hosted app.
  const realElectron = require("electron");
  const { app, BrowserWindow } = realElectron;

  try {
    app.setName(bottle.name || bottle.id || "Mac App");
  } catch { /* ignore */ }
  try {
    app.setPath("userData", userDataDir);
  } catch { /* ignore */ }
  try {
    app.setAppUserModelId(`CrossMac.Bottle.${bottle.id || "app"}`);
  } catch { /* ignore */ }

  Object.defineProperty(process, "resourcesPath", {
    value: resourcesDir,
    configurable: true,
    enumerable: true,
  });
  Object.defineProperty(app, "isPackaged", {
    get: () => true,
    configurable: true,
  });
  app.getVersion = () => bottle.version || "1.0.0";
  app.getAppPath = () => appDir;

  // Provide optional macOS Dock shim only when explicitly requested by a recipe.
  if (bottle.options?.shimDock === true && !app.dock) {
    app.dock = {
      setBadge() {},
      getBadge() { return ""; },
      setIcon() {},
      hide() {},
      show() { return Promise.resolve(); },
      bounce() { return 0; },
      cancelBounce() {},
      setMenu() {},
    };
  }

  class CrossMacBrowserWindow extends BrowserWindow {
    constructor(opts) {
      super(sanitizeWindowOptions(opts, bottle));
    }
  }
  Object.defineProperty(CrossMacBrowserWindow, "name", { value: "BrowserWindow" });

  // Intercept require("electron") for all modules loaded inside the bottle.
  const electronProxy = new Proxy(realElectron, {
    get(target, prop, receiver) {
      if (prop === "BrowserWindow") return CrossMacBrowserWindow;
      return Reflect.get(target, prop, receiver);
    },
  });

  const origLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "electron") {
      return electronProxy;
    }
    return origLoad.apply(this, arguments);
  };

  // Expose minimal diagnostic flag if requested by CrossMac E2E smoke test.
  if (bottle.env && typeof bottle.env === "object") {
    for (const [k, v] of Object.entries(bottle.env)) {
      if (process.env[k] === undefined && typeof v === "string") {
        process.env[k] = v;
      }
    }
  }

  if (!fs.existsSync(mainEntry)) {
    throw new Error(`Bottle entry file missing: ${mainEntry}`);
  }
  require(mainEntry);
}

module.exports = { runBottle, sanitizeWindowOptions };
