"use strict";

const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("crossmac", {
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
  detectOptionalRunners: () => ipcRenderer.invoke("detect-optional-runners"),
  runOptionalRunner: (filePath) => ipcRenderer.invoke("run-optional-runner", String(filePath)),
  probeWsmHost: () => ipcRenderer.invoke("probe-wsm-host"),
  downloadWsmInstaller: (opts) => ipcRenderer.invoke("download-wsm-installer", opts || {}),
  syncWsmApps: (opts) => ipcRenderer.invoke("sync-wsm-apps", opts || {}),
  getWsmDaemonStatus: () => ipcRenderer.invoke("wsm-daemon-status"),
  runWsmVmAction: (action) => ipcRenderer.invoke("wsm-vm-action", String(action)),
  setWsmDesktopMode: (opts) => ipcRenderer.invoke("wsm-desktop-mode", opts || {}),
  saveWsmResources: (opts) => ipcRenderer.invoke("wsm-save-resources", opts || {}),
  saveWsmGraphics: (opts) => ipcRenderer.invoke("wsm-save-graphics", opts || {}),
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
});
