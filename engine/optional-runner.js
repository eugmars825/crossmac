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
  wsm: "https://github.com/mxhm11cr/WSM",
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
  const candidates = [];
  if (process.env.WSM_BIN) candidates.push(process.env.WSM_BIN);
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  candidates.push(path.join(localAppData, "Programs", "WSM", "bin", "wsm.exe"));
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, "wsm.exe"));
  }
  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  return null;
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
  const wsmPath = findOptionalWsm();
  const wsm = {
    available: Boolean(wsmPath),
    label: "WSM",
    path: wsmPath,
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

async function launchOptionalRunner(targetPath, rawConfig, onLog = () => {}) {
  const cfg = normalizeOptionalRunner(rawConfig);
  if (!cfg.enabled) {
    throw new Error("Optional macOS-only runner is disabled. Enable it in Settings first.");
  }
  const absTarget = path.resolve(String(targetPath || ""));
  if (!absTarget || !fs.existsSync(absTarget)) {
    throw new Error(`Target file not found: ${absTarget}`);
  }

  const detected = await detectOptionalRunners(cfg);
  if (!detected.resolved) {
    throw new Error("No configured optional runner is available on this computer.");
  }

  let exe;
  let args;
  const runnerId = detected.resolved.id;
  const runnerLabel = detected.resolved.label;

  if (runnerId === "custom") {
    const inv = buildCustomInvocation(cfg.customCommand, absTarget);
    exe = inv.exe;
    args = inv.args;
  } else if (runnerId === "wsm") {
    exe = detected.wsm.path;
    args = ["open", absTarget];
  } else if (runnerId === "wsl-darling") {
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
  detectWslDarling,
  detectOptionalRunners,
  launchOptionalRunner,
};
