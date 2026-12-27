"use strict";

const { execFile, spawn } = require("node:child_process");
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

async function enableWindowsWhpx({ execFn } = {}) {
  if (paths.isIsolatedTestMode() && !execFn) {
    return {
      ok: true,
      simulated: true,
      rebootRequired: true,
      canceled: false,
      exitCode: 3010,
      message: "Windows Hypervisor Platform enabled. Restart Windows once, then reopen CrossMac.",
    };
  }
  if (process.platform !== "win32" && !execFn) {
    return {
      ok: false,
      canceled: false,
      rebootRequired: false,
      exitCode: -1,
      message: "Enabling Windows Hypervisor Platform is only supported on Windows.",
    };
  }

  const runExec = execFn || execFileAsync;
  const ps = [
    "$ProgressPreference = 'SilentlyContinue'",
    "try {",
    "  $p = Start-Process -FilePath 'dism.exe' -ArgumentList '/Online','/Enable-Feature','/FeatureName:HypervisorPlatform','/All','/NoRestart' -Verb RunAs -Wait -PassThru -ErrorAction Stop",
    "  [PSCustomObject]@{ exitCode = [int]$p.ExitCode; canceled = $false; error = '' } | ConvertTo-Json -Compress",
    "} catch {",
    "  $ex = $_.Exception",
    "  $canceled = $false",
    "  $code = 1",
    "  if ($ex -is [System.ComponentModel.Win32Exception]) {",
    "    $code = [int]$ex.NativeErrorCode",
    "    if ($code -eq 1223) { $canceled = $true }",
    "  } elseif ($ex.InnerException -is [System.ComponentModel.Win32Exception]) {",
    "    $code = [int]$ex.InnerException.NativeErrorCode",
    "    if ($code -eq 1223) { $canceled = $true }",
    "  } elseif ($ex.Message -match 'canceled by the user|1223') {",
    "    $code = 1223",
    "    $canceled = $true",
    "  }",
    "  [PSCustomObject]@{ exitCode = $code; canceled = $canceled; error = [string]$ex.Message } | ConvertTo-Json -Compress",
    "}",
  ].join("\n");
  const encoded = Buffer.from(ps, "utf16le").toString("base64");

  let stdout = "";
  try {
    const res = await runExec(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
      { windowsHide: true, timeout: 180000 }
    );
    stdout = typeof res === "string" ? res : String(res?.stdout || "");
  } catch (err) {
    stdout = String(err?.stdout || "");
    if (!stdout.trim()) {
      const code = Number(err?.code);
      if (code === 1223) {
        return {
          ok: false,
          canceled: true,
          rebootRequired: false,
          exitCode: 1223,
          message: "Administrator permission was canceled. Click Enable WHPX again and select Yes, or use Open Windows Features.",
        };
      }
      const fallbackCode = Number.isFinite(code) && code !== 0 ? code : 1;
      return {
        ok: false,
        canceled: false,
        rebootRequired: false,
        exitCode: fallbackCode,
        message: `Could not enable WHPX automatically (code ${fallbackCode}). Click Open Windows Features and check Windows Hypervisor Platform manually.`,
      };
    }
  }

  let parsed = null;
  const trimmed = stdout.trim();
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const line = trimmed.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{"));
      if (line) {
        try { parsed = JSON.parse(line); } catch { parsed = null; }
      }
    }
  }

  const exitCode = parsed && Number.isFinite(Number(parsed.exitCode)) ? Number(parsed.exitCode) : 1;
  const canceled = Boolean(parsed?.canceled) || exitCode === 1223;

  if (canceled) {
    return {
      ok: false,
      canceled: true,
      rebootRequired: false,
      exitCode: 1223,
      message: "Administrator permission was canceled. Click Enable WHPX again and select Yes, or use Open Windows Features.",
    };
  }
  if (exitCode === 0) {
    return {
      ok: true,
      canceled: false,
      rebootRequired: false,
      exitCode: 0,
      message: "Windows Hypervisor Platform is now enabled.",
    };
  }
  if (exitCode === 3010) {
    return {
      ok: true,
      canceled: false,
      rebootRequired: true,
      exitCode: 3010,
      message: "Windows Hypervisor Platform is enabled. Restart Windows once, then reopen CrossMac and click Check PC.",
    };
  }
  return {
    ok: false,
    canceled: false,
    rebootRequired: false,
    exitCode,
    message: `Could not enable WHPX automatically (code ${exitCode}). Click Open Windows Features and check Windows Hypervisor Platform manually.`,
  };
}

function openWindowsFeatures({ spawnFn } = {}) {
  if (paths.isIsolatedTestMode() && !spawnFn) {
    return { ok: true, simulated: true };
  }
  if (process.platform !== "win32" && !spawnFn) {
    return { ok: false, error: "Windows Features is only available on Windows." };
  }
  const runSpawn = spawnFn || spawn;
  const proc = runSpawn("optionalfeatures.exe", [], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  if (proc && typeof proc.on === "function") {
    proc.on("error", () => {});
  }
  if (proc && typeof proc.unref === "function") {
    proc.unref();
  }
  return { ok: true };
}

module.exports = {
  desktopShortcutPath,
  startMenuShortcutPath,
  createShortcut,
  removeShortcut,
  getDmgAssociation,
  setDmgAssociation,
  enableWindowsWhpx,
  openWindowsFeatures,
};
