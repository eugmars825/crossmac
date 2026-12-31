"use strict";

// Secure guest password management for the local macOS runtime.
// Never sends secrets over HTTP 127.0.0.1:17421 or command-line arguments.

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const optionalRunner = require("./optional-runner");
const paths = require("./paths");
const wsmDaemon = require("./wsm-daemon");

const GUEST_USERNAME = "wsm";
const MIN_PASSWORD_LEN = 8;
const MAX_PASSWORD_LEN = 128;
const MAX_STDIO_BYTES = 8192;

function validateNewPassword(raw) {
  const value = typeof raw === "string" ? raw : String(raw ?? "");
  if (value.length < MIN_PASSWORD_LEN || value.length > MAX_PASSWORD_LEN) {
    return {
      ok: false,
      error: `Use ${MIN_PASSWORD_LEN} to ${MAX_PASSWORD_LEN} characters.`,
    };
  }
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return {
        ok: false,
        error: "Use standard printable ASCII characters without line breaks.",
      };
    }
  }
  return { ok: true, value };
}

function normalizeRootKey(root) {
  const resolved = path.resolve(String(root || ""));
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function guestPasswordPathsForRoot(root) {
  if (!root) {
    return { passwordPath: "", pendingPath: "" };
  }
  const base = path.join(root, "runtime", "config", "guest");
  return {
    passwordPath: path.join(base, "password"),
    pendingPath: path.join(base, "password.pending"),
  };
}

function resolveGuestPasswordFiles(wsmInfo, { fallbackRoot = null } = {}) {
  const explicitRoot = wsmInfo && typeof wsmInfo.wsmRoot === "string"
    ? wsmInfo.wsmRoot.trim()
    : "";

  let resolvedFallback = "";
  if (fallbackRoot !== null && fallbackRoot !== undefined) {
    resolvedFallback = String(fallbackRoot).trim();
  } else if (!(paths.isIsolatedTestMode() && explicitRoot)) {
    resolvedFallback = optionalRunner.getEmbeddedRuntimeRoot();
  }

  const seen = new Set();
  const candidates = [];
  for (const raw of [explicitRoot, resolvedFallback]) {
    if (!raw) continue;
    const key = normalizeRootKey(raw);
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(raw);
  }

  for (const root of candidates) {
    const { passwordPath, pendingPath } = guestPasswordPathsForRoot(root);
    const passwordExists = fs.existsSync(passwordPath);
    const pendingExists = fs.existsSync(pendingPath);
    if (passwordExists || pendingExists) {
      return {
        wsmRoot: root,
        passwordPath,
        pendingPath,
        available: true,
        pending: pendingExists,
      };
    }
  }

  const chosenRoot = candidates[0] || "";
  const { passwordPath, pendingPath } = guestPasswordPathsForRoot(chosenRoot);
  return {
    wsmRoot: chosenRoot,
    passwordPath,
    pendingPath,
    available: false,
    pending: false,
  };
}

function getRuntimePasswordStatus(wsmInfo, opts = {}) {
  const files = resolveGuestPasswordFiles(wsmInfo, opts);
  return {
    available: files.available,
    pending: files.pending,
    username: GUEST_USERNAME,
    wsmRoot: files.wsmRoot,
  };
}

function resolveWsmBinary(wsmInfo, wsmBin = null) {
  if (wsmBin) return String(wsmBin);
  return paths.findBundledMacOsEngineBin("wsm.exe") || wsmInfo?.wsmPath || "";
}

function appendCapped(current, chunk) {
  if (!chunk) return current;
  const remaining = MAX_STDIO_BYTES - current.length;
  if (remaining <= 0) return current;
  const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
  return Buffer.concat([current, buf.subarray(0, remaining)]);
}

function runWsmPasswordCommand(subcommand, {
  wsmRoot,
  wsmBin,
  stdinText = "",
  timeoutMs = 65000,
} = {}) {
  const cmd = String(subcommand || "").trim();
  if (cmd !== "password-reconcile" && cmd !== "password-set") {
    return Promise.reject(new Error(`Unsupported password subcommand: ${cmd}`));
  }
  if (!wsmBin) {
    return Promise.reject(new Error("Built-in macOS engine (wsm.exe) was not found."));
  }
  if (!wsmRoot) {
    return Promise.reject(new Error("macOS runtime folder was not found."));
  }

  return new Promise((resolve) => {
    let stdoutBuf = Buffer.alloc(0);
    let stderrBuf = Buffer.alloc(0);
    let timedOut = false;
    let settled = false;
    let timer = null;

    const finish = (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      const safeStderr = wsmDaemon.sanitizeRuntimeText(stderrBuf.toString("utf8")).trim();
      resolve({
        ok: code === 0 && !timedOut,
        code: timedOut ? -1 : (typeof code === "number" ? code : -1),
        stderr: safeStderr,
      });
    };

    let proc;
    try {
      proc = spawn(wsmBin, [cmd], {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, WSM_ROOT: String(wsmRoot) },
      });
    } catch (err) {
      stderrBuf = appendCapped(stderrBuf, err?.message || String(err));
      finish(-1);
      return;
    }

    timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill(); } catch { /* ignore */ }
    }, Math.max(100, Number(timeoutMs) || 65000));

    proc.stdout?.on("data", (chunk) => {
      stdoutBuf = appendCapped(stdoutBuf, chunk);
    });
    proc.stderr?.on("data", (chunk) => {
      stderrBuf = appendCapped(stderrBuf, chunk);
    });
    proc.on("error", (err) => {
      stderrBuf = appendCapped(stderrBuf, err?.message || String(err));
      finish(-1);
    });
    proc.on("close", (code) => finish(code));

    if (proc.stdin) {
      proc.stdin.on("error", () => {});
      if (stdinText) {
        proc.stdin.write(String(stdinText), "utf8");
      }
      proc.stdin.end();
    }
    void stdoutBuf;
  });
}

async function readRuntimePassword(wsmInfo, {
  wsmBin = null,
  reconcileIfPending = true,
  runner = null,
  ensureRunning = null,
  fallbackRoot = null,
} = {}) {
  let files = resolveGuestPasswordFiles(wsmInfo, { fallbackRoot });
  if (files.pending && reconcileIfPending) {
    const bin = resolveWsmBinary(wsmInfo, wsmBin);
    if (!runner && !bin) {
      throw new Error("Start macOS so CrossMac can verify your saved password.");
    }
    if (typeof ensureRunning === "function") {
      try { await ensureRunning(); } catch { /* best effort */ }
    }
    const execRunner = typeof runner === "function" ? runner : runWsmPasswordCommand;
    const res = await execRunner("password-reconcile", {
      wsmRoot: files.wsmRoot,
      wsmBin: bin,
      stdinText: "",
    });
    if (!res || !res.ok) {
      throw new Error("Start macOS so CrossMac can verify your saved password.");
    }
    files = resolveGuestPasswordFiles(wsmInfo, { fallbackRoot });
  }

  if (!files.passwordPath || !fs.existsSync(files.passwordPath)) {
    throw new Error("The saved macOS password is not available on this PC.");
  }

  const raw = fs.readFileSync(files.passwordPath, "utf8");
  const password = raw.replace(/[\r\n]+$/, "");
  if (password.length < 1 || password.length > MAX_PASSWORD_LEN) {
    throw new Error("The saved macOS password is invalid.");
  }

  return {
    ok: true,
    username: GUEST_USERNAME,
    password,
  };
}

async function changeRuntimePassword(wsmInfo, newPassword, {
  wsmBin = null,
  runner = null,
  ensureRunning = null,
  fallbackRoot = null,
} = {}) {
  const checked = validateNewPassword(newPassword);
  if (!checked.ok) {
    throw new Error(checked.error);
  }

  const files = resolveGuestPasswordFiles(wsmInfo, { fallbackRoot });
  if (!files.wsmRoot) {
    throw new Error("macOS runtime folder was not found.");
  }

  const bin = resolveWsmBinary(wsmInfo, wsmBin);
  if (!bin) {
    throw new Error("Built-in macOS engine (wsm.exe) was not found.");
  }

  if (typeof ensureRunning === "function") {
    try { await ensureRunning(); } catch { /* best effort */ }
  }

  const execRunner = typeof runner === "function" ? runner : runWsmPasswordCommand;
  const res = await execRunner("password-set", {
    wsmRoot: files.wsmRoot,
    wsmBin: bin,
    stdinText: `${checked.value}\n`,
  });

  if (!res || !res.ok) {
    const cleanErr = wsmDaemon.sanitizeRuntimeText(res?.stderr || "").trim();
    throw new Error(cleanErr || "Could not update the macOS password. Start macOS and try again.");
  }

  return {
    ok: true,
    username: GUEST_USERNAME,
  };
}

module.exports = {
  GUEST_USERNAME,
  MIN_PASSWORD_LEN,
  MAX_PASSWORD_LEN,
  validateNewPassword,
  resolveGuestPasswordFiles,
  getRuntimePasswordStatus,
  runWsmPasswordCommand,
  readRuntimePassword,
  changeRuntimePassword,
};
