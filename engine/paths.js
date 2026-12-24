"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function getHome() {
  if (process.env.CROSSMAC_HOME) {
    return path.resolve(process.env.CROSSMAC_HOME);
  }
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(base, "CrossMac");
}

const isIsolatedTestMode = () => Boolean(process.env.CROSSMAC_HOME);
const bottlesDir = () => path.join(getHome(), "bottles");
const trashDir = () => path.join(getHome(), ".trash");
const runtimesDir = () => path.join(getHome(), "runtimes");
const cacheDir = () => path.join(getHome(), "cache");
const configPath = () => path.join(getHome(), "settings.json");

function find7z() {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "tools", "7z.exe"));
  }
  candidates.push(path.join(__dirname, "..", "resources", "tools", "7z.exe"));
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, "7z.exe"));
  }
  candidates.push(
    "C:\\Program Files\\7-Zip\\7z.exe",
    "C:\\Program Files (x86)\\7-Zip\\7z.exe",
    "C:\\Program Files\\NVIDIA Corporation\\NVIDIA app\\7z.exe",
    "C:\\Program Files\\Insta360 Studio\\7z.exe"
  );
  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  return null;
}

function findBundledRecipeResource(relPath) {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "recipes", relPath));
  }
  candidates.push(path.join(__dirname, "..", "resources", "recipes", relPath));
  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  return null;
}

function getSelfExecutable() {
  const appRoot = path.resolve(__dirname, "..");
  // When running as packaged CrossMac.exe, execPath is CrossMac.exe and needs no app path arg.
  const isElectronDev =
    path.basename(process.execPath).toLowerCase() === "electron.exe" &&
    fs.existsSync(path.join(appRoot, "main.js"));
  if (isElectronDev) {
    return { target: process.execPath, prefixArgs: [appRoot] };
  }
  return { target: process.execPath, prefixArgs: [] };
}

function findJava() {
  const candidates = [];
  if (process.env.JAVA_HOME) {
    candidates.push(path.join(process.env.JAVA_HOME, "bin", "javaw.exe"));
    candidates.push(path.join(process.env.JAVA_HOME, "bin", "java.exe"));
  }
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    candidates.push(path.join(dir, "javaw.exe"));
    candidates.push(path.join(dir, "java.exe"));
  }
  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  return null;
}

function findUvOrPython() {
  const check = (name) => {
    for (const dir of (process.env.PATH || "").split(path.delimiter)) {
      if (!dir) continue;
      const p = path.join(dir, name);
      if (fs.existsSync(p)) return p;
    }
    return null;
  };
  return { uv: check("uv.exe"), python: check("python.exe") };
}

module.exports = {
  getHome,
  isIsolatedTestMode,
  bottlesDir,
  trashDir,
  runtimesDir,
  cacheDir,
  configPath,
  find7z,
  findBundledRecipeResource,
  getSelfExecutable,
  findJava,
  findUvOrPython,
};
