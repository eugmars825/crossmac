"use strict";

// Local loopback HTTP client for the macOS runtime daemon (127.0.0.1:17421).

const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { promisify } = require("node:util");
const paths = require("./paths");

const execFileAsync = promisify(execFile);

const DEFAULT_WSMD_BASE = "http://127.0.0.1:17421";
const ALLOWED_HOSTS = new Set(["127.0.0.1", "localhost"]);
const VALID_GRAPHICS_MODES = new Set(["reims-vgpu", "vmware-svga"]);

function resolveLoopbackUrl(baseUrl, apiPath) {
  const base = new URL(String(baseUrl || DEFAULT_WSMD_BASE));
  if (base.protocol !== "http:") {
    throw new Error(`Refusing non-HTTP macOS runtime URL: ${base.protocol}`);
  }
  if (!ALLOWED_HOSTS.has(base.hostname.toLowerCase())) {
    throw new Error(`Refusing non-loopback macOS runtime host: ${base.hostname}`);
  }
  const cleanPath = String(apiPath || "/").startsWith("/") ? String(apiPath) : `/${apiPath}`;
  return new URL(cleanPath, base);
}

function requestWsmd(method, apiPath, body = null, { baseUrl = DEFAULT_WSMD_BASE, timeoutMs = 4000 } = {}) {
  let target;
  try {
    target = resolveLoopbackUrl(baseUrl, apiPath);
  } catch (err) {
    return Promise.reject(err);
  }

  const payload = body === null || body === undefined ? null : Buffer.from(String(body), "utf8");
  const headers = {};
  if (payload !== null) {
    headers["Content-Type"] = "text/plain; charset=utf-8";
    headers["Content-Length"] = payload.length;
  }

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: target.hostname,
        port: target.port || 80,
        path: `${target.pathname}${target.search}`,
        method: String(method || "GET").toUpperCase(),
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          let data = null;
          if (raw.trim()) {
            try { data = JSON.parse(raw); } catch { data = null; }
          }
          const statusCode = res.statusCode || 0;
          resolve({
            ok: statusCode >= 200 && statusCode < 300,
            statusCode,
            data,
            raw,
          });
        });
        res.on("error", reject);
      }
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`macOS runtime request timed out (${apiPath}).`));
    });
    req.on("error", reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function findWsmdExecutable(wsmInfo) {
  if (!wsmInfo || typeof wsmInfo !== "object") return null;
  if (wsmInfo.wsmdPath && fs.existsSync(wsmInfo.wsmdPath)) {
    return wsmInfo.wsmdPath;
  }
  const ref = wsmInfo.wsmPath || wsmInfo.launcherPath || "";
  if (!ref) return null;
  const cand = path.join(path.dirname(ref), "wsmd.exe");
  return fs.existsSync(cand) ? cand : null;
}

async function isWsmdHealthy({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  try {
    const res = await requestWsmd("GET", "/api/health", null, { baseUrl, timeoutMs: 1200 });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureWsmdRunning(wsmInfo, { baseUrl = DEFAULT_WSMD_BASE, maxWaitMs = 8000 } = {}) {
  if (await isWsmdHealthy({ baseUrl })) return true;
  if (baseUrl !== DEFAULT_WSMD_BASE) {
    throw new Error("Mock macOS runtime service is not reachable.");
  }
  const wsmdPath = findWsmdExecutable(wsmInfo);
  if (!wsmdPath) {
    throw new Error("macOS runtime service binary not found.");
  }
  const proc = spawn(wsmdPath, [], {
    cwd: path.dirname(wsmdPath),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: wsmInfo?.wsmRoot ? { ...process.env, WSM_ROOT: wsmInfo.wsmRoot } : process.env,
  });
  proc.on("error", () => {});
  proc.unref();

  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 250));
    if (await isWsmdHealthy({ baseUrl })) return true;
  }
  throw new Error("macOS runtime service did not start in time.");
}

async function getWsmDaemonSnapshot({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const healthy = await isWsmdHealthy({ baseUrl });
  if (!healthy) {
    return {
      serviceRunning: false,
      vm: null,
      desktopMode: null,
      resources: null,
      graphics: null,
      apps: [],
      installStatus: null,
      setupProgress: null,
    };
  }

  const [vmRes, dmRes, resRes, gfxRes, appsRes, instRes, setupRes] = await Promise.allSettled([
    requestWsmd("GET", "/api/vm/status", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/settings/desktop-mode", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/settings/resources", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/settings/graphics", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/apps", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/apps/install/status", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/setup/progress", null, { baseUrl, timeoutMs: 2000 }),
  ]);

  const val = (r) => (r.status === "fulfilled" && r.value.ok ? r.value.data : null);
  const appsRaw = val(appsRes);
  return {
    serviceRunning: true,
    vm: val(vmRes),
    desktopMode: val(dmRes),
    resources: val(resRes),
    graphics: val(gfxRes),
    apps: Array.isArray(appsRaw) ? appsRaw : Array.isArray(appsRaw?.apps) ? appsRaw.apps : [],
    installStatus: val(instRes),
    setupProgress: val(setupRes),
  };
}

async function vmStart({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/vm/start", "", { baseUrl, timeoutMs: 30000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to start macOS VM (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
}

async function vmSleep({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const res = await requestWsmd("POST", "/api/vm/sleep", "", { baseUrl, timeoutMs: 15000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to pause macOS VM (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
}

async function vmStop({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const res = await requestWsmd("POST", "/api/vm/stop", "", { baseUrl, timeoutMs: 25000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to stop macOS VM (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
}

async function setDesktopMode(enabled, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/settings/desktop-mode", enabled ? "on" : "off", {
    baseUrl,
    timeoutMs: 5000,
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to update Mac Mode (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true, enabled: Boolean(enabled) };
}

async function openMacDesktop({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/desktop/open", "", { baseUrl, timeoutMs: 30000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to open Mac desktop (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
}

async function setVmResources(cpus, memoryMib, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  const c = Math.trunc(Number(cpus));
  const m = Math.trunc(Number(memoryMib));
  if (!Number.isFinite(c) || c < 2) {
    throw new Error("vCPU count must be at least 2.");
  }
  if (!Number.isFinite(m) || m < 4096) {
    throw new Error("VM memory must be at least 4096 MiB (4 GB).");
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/settings/resources", `${c} ${m}`, {
    baseUrl,
    timeoutMs: 8000,
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to update VM resources (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
}

async function setVmGraphics(mode, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  const clean = String(mode || "").trim();
  if (!VALID_GRAPHICS_MODES.has(clean)) {
    throw new Error(`Invalid graphics mode: ${clean}`);
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/settings/graphics", clean, {
    baseUrl,
    timeoutMs: 25000,
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to update VM graphics (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true, mode: clean };
}

async function launchAppViaWsmd(bundleId, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  const id = String(bundleId || "").trim();
  if (!id) throw new Error("Bundle ID is required to launch a macOS app.");
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/apps/launch", id, { baseUrl, timeoutMs: 30000 });
  if (!res.ok) {
    return {
      ok: false,
      dispatched: false,
      runtimeState: "",
      hint: "",
      ms: 0,
      error: res.data?.error || `macOS app launch failed (HTTP ${res.statusCode}).`,
    };
  }
  return {
    ok: Boolean(res.data?.ok !== false),
    dispatched: Boolean(res.data?.dispatched),
    runtimeState: String(res.data?.runtime_state || ""),
    hint: String(res.data?.hint || ""),
    ms: Number(res.data?.ms || 0),
    error: String(res.data?.error || ""),
  };
}

async function installAppViaWsmd(filePath, {
  baseUrl = DEFAULT_WSMD_BASE,
  wsmInfo = null,
  onLog = () => {},
  pollIntervalMs = 500,
  timeoutMs = 180000,
  isCanceled = () => false,
} = {}) {
  const target = String(filePath || "").trim();
  if (!target) throw new Error("Package path is required for macOS app install.");
  if (isCanceled()) {
    return { ok: false, canceled: true, status: null, error: "Canceled by user." };
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  if (isCanceled()) {
    return { ok: false, canceled: true, status: null, error: "Canceled by user." };
  }
  const startRes = await requestWsmd("POST", "/api/apps/install", target, {
    baseUrl,
    timeoutMs: 15000,
  });
  if (!startRes.ok) {
    throw new Error(startRes.data?.error || `macOS app install request failed (HTTP ${startRes.statusCode}).`);
  }

  let lastSig = "";
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isCanceled()) {
      return { ok: false, canceled: true, status: null, error: "Canceled by user." };
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
    if (isCanceled()) {
      return { ok: false, canceled: true, status: null, error: "Canceled by user." };
    }
    let poll;
    try {
      poll = await requestWsmd("GET", "/api/apps/install/status", null, { baseUrl, timeoutMs: 5000 });
    } catch (err) {
      return { ok: false, status: null, error: err.message || String(err) };
    }
    if (!poll.ok || !poll.data) continue;
    const st = poll.data;
    const phase = String(st.state || st.status || st.stage || "").toLowerCase();
    const message = String(st.message || st.step || st.detail || "").trim();
    const sig = `${phase}:${message}:${st.error || ""}`;
    if (sig !== lastSig) {
      lastSig = sig;
      const line = [phase || "installing", message || st.error || ""].filter(Boolean).join(": ");
      onLog(`[macOS install] ${line}\n`);
    }

    if (st.error || phase === "error" || phase === "failed") {
      return { ok: false, status: st, error: String(st.error || message || "macOS app install failed.") };
    }
    if (
      phase === "done" ||
      phase === "installed" ||
      phase === "complete" ||
      phase === "completed" ||
      (phase === "idle" && st.busy === false && (st.ok === true || st.success === true || lastSig !== ""))
    ) {
      if (st.ok === false || st.success === false) {
        return { ok: false, status: st, error: String(st.error || message || "macOS app install failed.") };
      }
      return { ok: true, status: st, error: "" };
    }
  }
  return { ok: false, status: null, error: "Timed out waiting for macOS app install to finish." };
}

async function getSetupPlan({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("GET", "/api/setup/plan", null, { baseUrl, timeoutMs: 10000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to query macOS setup plan (HTTP ${res.statusCode}).`);
  }
  return res.data || {};
}

async function chooseSetupStorage({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/setup/storage", "", { baseUrl, timeoutMs: 120000 });
  if (!res.ok && res.statusCode !== 200) {
    throw new Error(res.data?.error || `Could not change storage folder (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: res.ok };
}

async function openExistingRuntime({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/setup/open-existing", "", { baseUrl, timeoutMs: 120000 });
  if (!res.ok && res.statusCode !== 200) {
    throw new Error(res.data?.error || `Could not attach existing runtime (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: res.ok };
}

async function beginMacOsProvisioning({
  licenseAccepted = false,
  retry = false,
  baseUrl = DEFAULT_WSMD_BASE,
  wsmInfo = null,
} = {}) {
  if (licenseAccepted !== true) {
    throw new Error("You must accept Apple's macOS Software License Agreement before provisioning.");
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const body = JSON.stringify({
    runtime: "full",
    license_accepted: true,
    ...(retry ? { retry: true } : {}),
  });
  const res = await requestWsmd("POST", "/api/setup/begin", body, { baseUrl, timeoutMs: 15000 });
  if (!res.ok || res.data?.ok === false) {
    throw new Error(res.data?.error || `Failed to start macOS provisioning (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
}

async function getSetupProgress({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const res = await requestWsmd("GET", "/api/setup/progress", null, { baseUrl, timeoutMs: 3000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to read setup progress (HTTP ${res.statusCode}).`);
  }
  return res.data || { state: "idle" };
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function queryProcessesInDir(prefix, doStop) {
  const ps = [
    "$ProgressPreference = 'SilentlyContinue'",
    `$prefix = ${psQuote(prefix)}`,
    "$procs = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) -and $_.ProcessId -ne $PID })",
    "$count = $procs.Count",
    doStop
      ? "foreach ($p in $procs) { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }"
      : "",
    "$count",
  ].filter(Boolean).join("\n");
  const encoded = Buffer.from(ps, "utf16le").toString("base64");
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
    { windowsHide: true, timeout: 10000 }
  );
  const num = Number.parseInt(String(stdout || "0").trim(), 10);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

async function stopRuntimeProcessesInDir(targetDir, { baseUrl = DEFAULT_WSMD_BASE, maxWaitMs = 3500 } = {}) {
  if (!targetDir || !fs.existsSync(targetDir)) {
    return { stopped: 0 };
  }

  const skipLiveHostDaemon = baseUrl === DEFAULT_WSMD_BASE && paths.isIsolatedTestMode();
  if (!skipLiveHostDaemon && (await isWsmdHealthy({ baseUrl }))) {
    await requestWsmd("POST", "/api/vm/stop", "", { baseUrl, timeoutMs: 6000 }).catch(() => null);
  }

  if (process.platform !== "win32") {
    return { stopped: 0 };
  }

  const resolved = path.resolve(targetDir);
  const prefix = resolved.endsWith(path.sep) ? resolved : `${resolved}${path.sep}`;
  let stopped = 0;

  try {
    stopped = await queryProcessesInDir(prefix, true);
    if (stopped > 0) {
      const deadline = Date.now() + Math.max(0, maxWaitMs);
      let remaining = stopped;
      while (remaining > 0 && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 200));
        remaining = await queryProcessesInDir(prefix, false);
      }
    }
  } catch {
    return { stopped };
  }

  return { stopped };
}

module.exports = {
  DEFAULT_WSMD_BASE,
  requestWsmd,
  findWsmdExecutable,
  isWsmdHealthy,
  ensureWsmdRunning,
  stopRuntimeProcessesInDir,
  getWsmDaemonSnapshot,
  vmStart,
  vmSleep,
  vmStop,
  setDesktopMode,
  openMacDesktop,
  setVmResources,
  setVmGraphics,
  launchAppViaWsmd,
  installAppViaWsmd,
  getSetupPlan,
  chooseSetupStorage,
  openExistingRuntime,
  beginMacOsProvisioning,
  getSetupProgress,
};
