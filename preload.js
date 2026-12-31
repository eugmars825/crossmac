"use strict";

const { contextBridge, ipcRenderer, webUtils } = require("electron");

const VALID_MATERIALS = new Set(["mica", "mica-alt", "acrylic", "solid"]);

function readAdditionalArg(prefix, fallback) {
  const argv = Array.isArray(process?.argv) ? process.argv : [];
  const match = argv.find((arg) => typeof arg === "string" && arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : fallback;
}

const rawMaterial = readAdditionalArg("--crossmac-material=", "mica");
const initialAppearance = Object.freeze({
  theme: readAdditionalArg("--crossmac-theme=", "dark") === "light" ? "light" : "dark",
  windowMaterial: VALID_MATERIALS.has(rawMaterial) ? rawMaterial : "mica",
  supportsNativeGlass: readAdditionalArg("--crossmac-native-glass=", "0") === "1",
  isSmoke: readAdditionalArg("--crossmac-smoke=", "0") === "1",
});

contextBridge.exposeInMainWorld("crossmac", {
  initialAppearance,
  listBottles: () => ipcRenderer.invoke("list-bottles"),
  pickDmg: () => ipcRenderer.invoke("pick-dmg"),
  inspectDmg: (filePath) => ipcRenderer.invoke("inspect-dmg", String(filePath)),
  installDmg: (filePath, options) => ipcRenderer.invoke("install-dmg", String(filePath), options || {}),
  installExternalBottle: (filePath, options) => ipcRenderer.invoke("install-external-bottle", String(filePath), options || {}),
  setBottleMode: (bottleId, mode) => ipcRenderer.invoke("set-bottle-mode", String(bottleId), String(mode)),
  launchBottle: (bottleId) => ipcRenderer.invoke("launch-bottle", String(bottleId)),
  uninstallBottle: (bottleId) => ipcRenderer.invoke("uninstall-bottle", String(bottleId)),
  restoreBottle: (trashId, shortcuts) => ipcRenderer.invoke("restore-bottle", String(trashId), shortcuts),
  toggleShortcuts: (bottleId, flags) => ipcRenderer.invoke("toggle-shortcuts", String(bottleId), flags),
  openBottleFolder: (bottleId) => ipcRenderer.invoke("open-bottle-folder", String(bottleId)),
  openBottlesRoot: () => ipcRenderer.invoke("open-bottles-root"),
  getSystemStatus: () => ipcRenderer.invoke("get-system-status"),
  setDmgAssociation: (mode) => ipcRenderer.invoke("set-dmg-association", String(mode)),
  enableWindowsWhpx: () => ipcRenderer.invoke("enable-windows-whpx"),
  openWindowsFeatures: () => ipcRenderer.invoke("open-windows-features"),
  detectOptionalRunners: () => ipcRenderer.invoke("detect-optional-runners"),
  runOptionalRunner: (filePath) => ipcRenderer.invoke("run-optional-runner", String(filePath)),
  cancelOptionalRunner: () => ipcRenderer.invoke("cancel-optional-runner"),
  getSystemApps: () => ipcRenderer.invoke("get-system-apps"),
  launchSystemApp: (bundleId) => ipcRenderer.invoke("launch-system-app", bundleId == null ? "" : String(bundleId)),
  probeWsmHost: () => ipcRenderer.invoke("probe-wsm-host"),
  installBuiltInMacOsEngine: () => ipcRenderer.invoke("install-builtin-macos-engine"),
  downloadWsmInstaller: (opts) => ipcRenderer.invoke("download-wsm-installer", opts || {}),
  getWsmSetupPlan: () => ipcRenderer.invoke("wsm-setup-plan"),
  chooseWsmSetupStorage: () => ipcRenderer.invoke("wsm-setup-storage"),
  openExistingWsmRuntime: () => ipcRenderer.invoke("wsm-setup-open-existing"),
  beginWsmProvisioning: (opts) => ipcRenderer.invoke("wsm-setup-begin", opts || {}),
  getWsmSetupProgress: () => ipcRenderer.invoke("wsm-setup-progress"),
  syncWsmApps: (opts) => ipcRenderer.invoke("sync-wsm-apps", opts || {}),
  getWsmDaemonStatus: () => ipcRenderer.invoke("wsm-daemon-status"),
  restartWsmEngine: () => ipcRenderer.invoke("wsm-restart-engine"),
  getWsmPasswordStatus: () => ipcRenderer.invoke("wsm-password-status"),
  revealWsmPassword: () => ipcRenderer.invoke("wsm-password-reveal"),
  copyWsmPassword: () => ipcRenderer.invoke("wsm-password-copy"),
  changeWsmPassword: (newPassword) => ipcRenderer.invoke("wsm-password-change", String(newPassword ?? "")),
  runWsmVmAction: (action) => ipcRenderer.invoke("wsm-vm-action", String(action)),
  setWsmDesktopMode: (opts) => ipcRenderer.invoke("wsm-desktop-mode", opts || {}),
  saveWsmResources: (opts) => ipcRenderer.invoke("wsm-save-resources", opts || {}),
  saveWsmGraphics: (opts) => ipcRenderer.invoke("wsm-save-graphics", opts || {}),
  setWsmShare: (opts) => ipcRenderer.invoke("wsm-set-share", opts || {}),
  setWsmUiScale: (opts) => ipcRenderer.invoke("wsm-set-ui-scale", opts || {}),
  setWsmAutoStart: (opts) => ipcRenderer.invoke("wsm-set-auto-start", opts || {}),
  compactWsmDisk: () => ipcRenderer.invoke("wsm-compact-disk"),
  openSharedFolder: () => ipcRenderer.invoke("open-shared-folder"),
  revealWindowsDrivesInFinder: () => ipcRenderer.invoke("wsm-reveal-windows-drives"),
  openFilesInBottle: (bottleId, filePaths) => ipcRenderer.invoke("open-files-in-bottle", String(bottleId), Array.isArray(filePaths) ? filePaths.map(String) : []),
  copyFilesToShared: (filePaths) => ipcRenderer.invoke("copy-files-to-shared", Array.isArray(filePaths) ? filePaths.map(String) : []),
  getAppUpdateState: () => ipcRenderer.invoke("app-get-update-state"),
  checkAppUpdate: () => ipcRenderer.invoke("app-check-update"),
  downloadAndInstallAppUpdate: (opts) => ipcRenderer.invoke("app-download-install-update", opts || {}),
  cancelAppUpdateDownload: () => ipcRenderer.invoke("app-cancel-update-download"),
  openExternalUrl: (url) => ipcRenderer.invoke("open-external-url", String(url)),
  getSettings: () => ipcRenderer.invoke("get-settings"),
  saveSettings: (changes) => ipcRenderer.invoke("save-settings", changes),
  pathFor: (file) => {
    try { return webUtils.getPathForFile(file) || ""; } catch { return ""; }
  },
  onInstallProgress: (listener) => ipcRenderer.on("install-progress", (_e, data) => listener(data)),
  onOpenFile: (listener) => ipcRenderer.on("open-file", (_e, filePath) => listener(filePath)),
  onRunnerLog: (listener) => ipcRenderer.on("runner-log", (_e, chunk) => listener(chunk)),
  onWsmDownloadProgress: (listener) => ipcRenderer.on("wsm-download-progress", (_e, data) => listener(data)),
  onWsmEngineRestarted: (listener) => ipcRenderer.on("wsm-engine-restarted", (_e, data) => listener(data)),
  onAppUpdateProgress: (listener) => ipcRenderer.on("app-update-progress", (_e, data) => listener(data)),
  onAppUpdateAvailable: (listener) => ipcRenderer.on("app-update-available", (_e, data) => listener(data)),
});
