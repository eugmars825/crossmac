"use strict";

// Opt-in external runner backend for compiled native macOS-only binaries.
// Off by default so CrossMac stays 100% zero-VM unless the user enables it.

const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

const UPSTREAM_LINKS = Object.freeze({
  wsm: "https://github.com/mxhm11cr/WSM/releases",
  wsmRepo: "https://github.com/mxhm11cr/WSM",
  darling: "https://github.com/darlinghq/darling",
});

const VALID_PROVIDERS = new Set(["auto", "custom", "wsl-darling", "wsm"]);

const DEFAULT_OPTIONAL_RUNNER = Object.freeze({
  enabled: false,
  provider: "auto",
  customCommand: "",
});

function normalizeOptionalRunner(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const provider = VALID_PROVIDERS.has(src.provider) ? src.provider : "auto";
  return {
    enabled: Boolean(src.enabled),
    provider,
    customCommand: typeof src.customCommand === "string" ? src.customCommand.trim() : "",
  };
}

function tokenizeCommand(cmdLine) {
  const tokens = [];
  let cur = "";
  let quote = null;
  let hasToken = false;
  const s = String(cmdLine || "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === "\\" && quote === '"' && i + 1 < s.length && s[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        cur += ch;
      }
      hasToken = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(cur);
        cur = "";
        hasToken = false;
      }
    } else {
      cur += ch;
      hasToken = true;
    }
  }
  if (hasToken) tokens.push(cur);
  return tokens;
}

function buildCustomInvocation(template, targetPath) {
  const tokens = tokenizeCommand(template);
  if (!tokens.length) {
    throw new Error("Custom runner command is empty.");
  }
  let replaced = false;
  const mapped = tokens.map((tok) => {
    if (tok.includes("{path}")) {
      replaced = true;
      return tok.replaceAll("{path}", String(targetPath));
    }
    return tok;
  });
  const exe = mapped[0];
  const args = mapped.slice(1);
  if (!replaced) {
    args.push(String(targetPath));
  }
  return { exe, args };
}

function findOptionalWsm() {
  const dirs = [];
  const wsmCandidates = [];
  const launcherCandidates = [];

  if (process.env.WSM_BIN) {
    const raw = process.env.WSM_BIN;
    const base = path.basename(raw).toLowerCase();
    if (base === "wsmlaunch.exe") launcherCandidates.push(raw);
    else wsmCandidates.push(raw);
    dirs.push(path.dirname(raw));
  }
  if (process.env.WSM_LAUNCH_BIN) {
    launcherCandidates.push(process.env.WSM_LAUNCH_BIN);
    dirs.push(path.dirname(process.env.WSM_LAUNCH_BIN));
  }

  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  dirs.push(path.join(localAppData, "Programs", "WSM", "bin"));
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (dir) dirs.push(dir);
  }

  for (const dir of dirs) {
    if (!dir) continue;
    wsmCandidates.push(path.join(dir, "wsm.exe"));
    launcherCandidates.push(path.join(dir, "wsmlaunch.exe"));
  }

  const wsmPath = wsmCandidates.find((c) => c && fs.existsSync(c)) || null;
  const launcherPath = launcherCandidates.find((c) => c && fs.existsSync(c)) || null;
  if (!wsmPath && !launcherPath) return null;
  return { wsmPath, launcherPath };
}

async function isBundleRegisteredInWsm(wsmPath, bundleId) {
  const targetId = String(bundleId || "").trim().toLowerCase();
  if (!wsmPath || !targetId) return false;
  try {
    const { stdout } = await execFileAsync(wsmPath, ["apps"], {
      windowsHide: true,
      timeout: 3000,
    });
    const parsed = JSON.parse(String(stdout || "[]"));
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.apps)
        ? parsed.apps
        : [];
    return list.some((entry) => {
      if (!entry || typeof entry !== "object") return false;
      const cand = entry.bundleId || entry.bundle_id || entry.id || "";
      return String(cand).trim().toLowerCase() === targetId;
    });
  } catch {
    return false;
  }
}

async function probeWsmDoctor(wsmPath) {
  if (!wsmPath) return null;
  let output = "";
  let ok = false;
  try {
    const res = await execFileAsync(wsmPath, ["doctor"], {
      windowsHide: true,
      timeout: 3500,
    });
    output = `${res.stdout || ""}\n${res.stderr || ""}`.trim();
    ok = true;
  } catch (err) {
    output = `${err?.stdout || ""}\n${err?.stderr || ""}`.trim();
    if (!output) return null;
    ok = false;
  }

  const parseCheck = (keyword) => {
    const line = output
      .split(/\r?\n/)
      .find((l) => l.toLowerCase().includes(keyword));
    if (!line) return null;
    const low = line.toLowerCase();
    if (/(missing|fail|error|unavailable|disabled|not\s+(?:found|available|supported|enabled))/.test(low)) {
      return false;
    }
    if (/(ok|pass|ready|available|supported|enabled|detected)/.test(low)) {
      return true;
    }
    return null;
  };

  return {
    ok,
    whpx: parseCheck("whpx"),
    vulkan: parseCheck("vulkan"),
    raw: output,
  };
}

function buildWsmInvocation(wsmInfo, targetPath, { bundleId = "", registeredInWsm = false } = {}) {
  const info = typeof wsmInfo === "string"
    ? { wsmPath: wsmInfo, launcherPath: null }
    : (wsmInfo || {});
  const wsmPath = info.wsmPath || null;
  const launcherPath = info.launcherPath || null;
  const cleanBundle = String(bundleId || "").trim();
  const cleanTarget = String(targetPath || "").trim();

  if (registeredInWsm && cleanBundle && launcherPath) {
    return { exe: launcherPath, args: [cleanBundle], action: "launch-bundle" };
  }
  if (launcherPath && cleanTarget) {
    return { exe: launcherPath, args: ["--install", cleanTarget], action: "install" };
  }
  if (wsmPath && cleanTarget) {
    return { exe: wsmPath, args: ["open", cleanTarget], action: "open" };
  }
  throw new Error("No usable WSM executable or target path available.");
}

function findWslExecutable() {
  const sysWsl = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "wsl.exe");
  if (fs.existsSync(sysWsl)) return sysWsl;
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const cand = path.join(dir, "wsl.exe");
    if (fs.existsSync(cand)) return cand;
  }
  return null;
}

async function detectWslDarling() {
  const wslPath = findWslExecutable();
  if (!wslPath) {
    return { available: false, wslPath: null, darlingPath: null };
  }
  try {
    const { stdout } = await execFileAsync(wslPath, ["--", "which", "darling"], {
      windowsHide: true,
      timeout: 3500,
    });
    const darlingPath = stdout.trim().split(/\r?\n/)[0] || "";
    return {
      available: Boolean(darlingPath),
      wslPath,
      darlingPath: darlingPath || null,
    };
  } catch {
    return { available: false, wslPath, darlingPath: null };
  }
}

async function detectOptionalRunners(rawConfig) {
  const cfg = normalizeOptionalRunner(rawConfig);
  const customTokens = tokenizeCommand(cfg.customCommand);
  const custom = {
    available: customTokens.length > 0,
    label: "Custom runner",
    detail: customTokens.length > 0 ? customTokens[0] : "No custom command configured",
  };
  const wsmInfo = findOptionalWsm();
  const doctor = wsmInfo && wsmInfo.wsmPath ? await probeWsmDoctor(wsmInfo.wsmPath) : null;
  const wsm = {
    available: Boolean(wsmInfo),
    label: "WSM (macOS VM)",
    path: wsmInfo ? (wsmInfo.launcherPath || wsmInfo.wsmPath) : null,
    wsmPath: wsmInfo ? wsmInfo.wsmPath : null,
    launcherPath: wsmInfo ? wsmInfo.launcherPath : null,
    doctor,
  };
  const wslDarling = await detectWslDarling();
  const wslInfo = {
    available: wslDarling.available,
    label: "WSL2 / Darling",
    wslPath: wslDarling.wslPath,
    darlingPath: wslDarling.darlingPath,
  };

  let resolved = null;
  if (cfg.provider === "custom") {
    if (custom.available) resolved = { id: "custom", label: custom.label, detail: custom.detail };
  } else if (cfg.provider === "wsm") {
    if (wsm.available) resolved = { id: "wsm", label: wsm.label, detail: wsm.path };
  } else if (cfg.provider === "wsl-darling") {
    if (wslInfo.available) resolved = { id: "wsl-darling", label: wslInfo.label, detail: wslInfo.darlingPath };
  } else {
    if (custom.available) resolved = { id: "custom", label: custom.label, detail: custom.detail };
    else if (wsm.available) resolved = { id: "wsm", label: wsm.label, detail: wsm.path };
    else if (wslInfo.available) resolved = { id: "wsl-darling", label: wslInfo.label, detail: wslInfo.darlingPath };
  }

  return {
    config: cfg,
    custom,
    wsm,
    wslDarling: wslInfo,
    resolved,
    upstreamLinks: UPSTREAM_LINKS,
  };
}

async function launchOptionalRunner(targetPath, rawConfig, onLog = () => {}, extraOpts = {}) {
  const cfg = normalizeOptionalRunner(rawConfig);
  if (!cfg.enabled) {
    throw new Error("Optional macOS-only runner is disabled. Enable it in Settings first.");
  }
  const hasRawTarget = Boolean(String(targetPath || "").trim());
  const absTarget = hasRawTarget ? path.resolve(String(targetPath)) : "";
  const targetExists = Boolean(absTarget && fs.existsSync(absTarget));
  const bundleId = String(extraOpts?.bundleId || "").trim();

  const detected = await detectOptionalRunners(cfg);
  if (!detected.resolved) {
    throw new Error("No configured optional runner is available on this computer.");
  }

  let exe;
  let args;
  const runnerId = detected.resolved.id;
  const runnerLabel = detected.resolved.label;

  if (runnerId === "custom") {
    if (!targetExists) {
      throw new Error(`Target file not found: ${absTarget || "(empty)"}`);
    }
    const inv = buildCustomInvocation(cfg.customCommand, absTarget);
    exe = inv.exe;
    args = inv.args;
  } else if (runnerId === "wsm") {
    const registeredInWsm = bundleId && detected.wsm.wsmPath
      ? await isBundleRegisteredInWsm(detected.wsm.wsmPath, bundleId)
      : false;
    if (!targetExists && !registeredInWsm) {
      throw new Error(`Target file not found: ${absTarget || "(empty)"}`);
    }
    const inv = buildWsmInvocation(
      detected.wsm,
      targetExists ? absTarget : "",
      { bundleId, registeredInWsm }
    );
    exe = inv.exe;
    args = inv.args;
    if (inv.action === "launch-bundle") {
      onLog(`[WSM] Launching registered app ${bundleId} via ${path.basename(exe)}\n`);
    } else if (inv.action === "install") {
      onLog(`[WSM] Installing ${path.basename(absTarget)} via ${path.basename(exe)} --install\n`);
    } else {
      onLog(`[WSM] Opening ${path.basename(absTarget)} via ${path.basename(exe)} open\n`);
    }
  } else if (runnerId === "wsl-darling") {
    if (!targetExists) {
      throw new Error(`Target file not found: ${absTarget || "(empty)"}`);
    }
    exe = detected.wslDarling.wslPath;
    const { stdout } = await execFileAsync(exe, ["--", "wslpath", "-a", absTarget], {
      windowsHide: true,
      timeout: 5000,
    });
    const linuxPath = stdout.trim().split(/\r?\n/)[0];
    if (!linuxPath) {
      throw new Error("Could not convert Windows path for WSL2 / Darling.");
    }
    args = ["--", "darling", "shell", linuxPath];
  } else {
    throw new Error(`Unsupported optional runner: ${runnerId}`);
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = (payload) => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };

    const proc = spawn(exe, args, {
      windowsHide: false,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });

    if (proc.stdout) proc.stdout.on("data", (chunk) => onLog(chunk.toString("utf8")));
    if (proc.stderr) proc.stderr.on("data", (chunk) => onLog(chunk.toString("utf8")));
    proc.on("error", (err) => done({ ok: false, error: err.message, runner: runnerLabel }));
    proc.on("exit", (code) => done({ ok: code === 0, code, runner: runnerLabel }));
  });
}

module.exports = {
  UPSTREAM_LINKS,
  DEFAULT_OPTIONAL_RUNNER,
  normalizeOptionalRunner,
  tokenizeCommand,
  buildCustomInvocation,
  findOptionalWsm,
  isBundleRegisteredInWsm,
  probeWsmDoctor,
  buildWsmInvocation,
  detectWslDarling,
  detectOptionalRunners,
  launchOptionalRunner,
};
