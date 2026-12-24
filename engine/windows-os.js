"use strict";

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const paths = require("./paths");

const execFileAsync = promisify(execFile);

function runPowerShell(script) {
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    windowsHide: true,
    timeout: 15000,
  });
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function safeShortcutName(appName) {
  return String(appName || "Mac App").replace(/[<>:"/\\|?*\x00-\x1f]/g, "").trim() || "Mac App";
}

function desktopShortcutPath(appName) {
  const file = `${safeShortcutName(appName)}.lnk`;
  if (paths.isIsolatedTestMode()) {
    return path.join(paths.getHome(), "_shortcuts", "Desktop", file);
  }
  return path.join(os.homedir(), "Desktop", file);
}

function startMenuShortcutPath(appName) {
  const file = `${safeShortcutName(appName)}.lnk`;
  if (paths.isIsolatedTestMode()) {
    return path.join(paths.getHome(), "_shortcuts", "StartMenu", file);
  }
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", file);
}

async function createShortcut({ target, args = "", workDir = "", iconPath = "", description = "", lnkPath }) {
  fs.mkdirSync(path.dirname(lnkPath), { recursive: true });
  const lines = [
    "$ws = New-Object -ComObject WScript.Shell",
    `$s = $ws.CreateShortcut(${psQuote(lnkPath)})`,
    `$s.TargetPath = ${psQuote(target)}`,
    `$s.Arguments = ${psQuote(args)}`,
  ];
  if (workDir) lines.push(`$s.WorkingDirectory = ${psQuote(workDir)}`);
  if (iconPath && fs.existsSync(iconPath)) lines.push(`$s.IconLocation = ${psQuote(iconPath + ",0")}`);
  if (description) lines.push(`$s.Description = ${psQuote(description)}`);
  lines.push("$s.Save()");
  await runPowerShell(lines.join("\n"));
  return lnkPath;
}

function removeShortcut(lnkPath) {
  try {
    if (lnkPath && fs.existsSync(lnkPath)) fs.unlinkSync(lnkPath);
  } catch { /* ignore */ }
}

async function getDmgAssociation() {
  try {
    const { stdout } = await execFileAsync("reg.exe", ["query", "HKCU\\Software\\Classes\\.dmg", "/ve"], {
      windowsHide: true,
      timeout: 5000,
    });
    const m = stdout.match(/REG_SZ\s+(.+)/i);
    const current = m ? m[1].trim() : null;
    return {
      current,
      isCrossMac: current === "CrossMac.DMG",
    };
  } catch {
    return { current: null, isCrossMac: false };
  }
}

async function setDmgAssociation(mode) {
  if (paths.isIsolatedTestMode()) {
    return { ok: true, simulated: true, mode };
  }
  if (mode === "crossmac") {
    const { target, prefixArgs } = paths.getSelfExecutable();
    const cmdParts = [target, ...prefixArgs].map((p) => `"${p}"`).join(" ");
    const openCmd = `${cmdParts} --open "%1"`;
    const iconLoc = `"${target}",0`;
    await execFileAsync("reg.exe", ["add", "HKCU\\Software\\Classes\\.dmg", "/ve", "/d", "CrossMac.DMG", "/f"], { windowsHide: true });
    await execFileAsync("reg.exe", ["add", "HKCU\\Software\\Classes\\CrossMac.DMG", "/ve", "/d", "macOS Disk Image (CrossMac)", "/f"], { windowsHide: true });
    await execFileAsync("reg.exe", ["add", "HKCU\\Software\\Classes\\CrossMac.DMG\\DefaultIcon", "/ve", "/d", iconLoc, "/f"], { windowsHide: true });
    await execFileAsync("reg.exe", ["add", "HKCU\\Software\\Classes\\CrossMac.DMG\\shell\\open\\command", "/ve", "/d", openCmd, "/f"], { windowsHide: true });
    return { ok: true, mode: "crossmac" };
  }
  if (mode === "default") {
    try {
      await execFileAsync("reg.exe", ["delete", "HKCU\\Software\\Classes\\.dmg", "/ve", "/f"], { windowsHide: true });
    } catch { /* absent is fine */ }
    try {
      await execFileAsync("reg.exe", ["delete", "HKCU\\Software\\Classes\\CrossMac.DMG", "/f"], { windowsHide: true });
    } catch { /* absent is fine */ }
    return { ok: true, mode: "default" };
  }
  throw new Error(`Unknown association mode: ${mode}`);
}

module.exports = {
  desktopShortcutPath,
  startMenuShortcutPath,
  createShortcut,
  removeShortcut,
  getDmgAssociation,
  setDmgAssociation,
};
