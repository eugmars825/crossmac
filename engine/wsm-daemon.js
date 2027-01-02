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
const REQUIRED_ENGINE_FEATURES = Object.freeze([
  "open-file",
  "clipboard-files",
  "finder-drop-copy",
  "desktop-drop-copy",
  "daemon-shutdown",
  "window-activate",
  "app-remove-sync",
]);

function readExpectedEngineVersion() {
  try {
    const pkgPath = path.join(__dirname, "..", "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    return String(pkg?.version || "").trim();
  } catch {
    return "";
  }
}

const EXPECTED_ENGINE_VERSION = readExpectedEngineVersion();

function toGuestWindowsPath(winPath) {
  const raw = String(winPath || "").trim();
  if (!raw || raw.startsWith("\\\\") || raw.startsWith("//")) return null;
  const m = raw.match(/^([A-Za-z]):(?:[\\/](.*))?$/);
  if (!m) return null;
  const drive = m[1].toUpperCase();
  const rest = String(m[2] || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  return rest ? `~/Windows/${drive}/${rest}` : `~/Windows/${drive}`;
}

function sanitizeRuntimeText(text) {
  return String(text || "")
    .replace(/\bWSM['\u2019]s macOS\b/gi, "the macOS runtime")
    .replace(/\bWSM['\u2019]s runtime\b/gi, "the macOS runtime")
    .replace(/\bWSM is bringing\b/gi, "CrossMac is bringing")
    .replace(/\bin WSM\b/gi, "in CrossMac");
}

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

function requestWsmd(method, apiPath, body = null, {
  baseUrl = DEFAULT_WSMD_BASE,
  timeoutMs = 4000,
  contentType = "text/plain; charset=utf-8",
} = {}) {
  let target;
  try {
    target = resolveLoopbackUrl(baseUrl, apiPath);
  } catch (err) {
    return Promise.reject(err);
  }

  const payload = body === null || body === undefined ? null : Buffer.from(String(body), "utf8");
  const headers = {};
  if (payload !== null) {
    headers["Content-Type"] = contentType;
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
  const bundled = paths.findBundledMacOsEngineBin("wsmd.exe");
  if (bundled) return bundled;
  if (!wsmInfo || typeof wsmInfo !== "object") return null;
  if (wsmInfo.wsmdPath && fs.existsSync(wsmInfo.wsmdPath)) {
    return wsmInfo.wsmdPath;
  }
  const ref = wsmInfo.wsmPath || wsmInfo.launcherPath || "";
  if (!ref) return null;
  const cand = path.join(path.dirname(ref), "wsmd.exe");
  return fs.existsSync(cand) ? cand : null;
}

async function getHealthInfo({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  try {
    const res = await requestWsmd("GET", "/api/health", null, { baseUrl, timeoutMs: 1200 });
    return {
      ok: Boolean(res.ok),
      data: res.ok && res.data && typeof res.data === "object" ? res.data : null,
    };
  } catch {
    return { ok: false, data: null };
  }
}

function resolveExpectedWsmRoot(wsmInfo) {
  const fromInfo = typeof wsmInfo?.wsmRoot === "string" ? wsmInfo.wsmRoot.trim() : "";
  if (fromInfo) return fromInfo;
  try {
    const managed = paths.macOsRuntimeDir();
    if (managed && fs.existsSync(managed)) return managed;
  } catch { /* ignore fs errors */ }
  return "";
}

function isEngineOutdated(healthData, {
  expectedVersion = EXPECTED_ENGINE_VERSION,
  expectedWsmdPath = null,
  expectedWsmRoot = null,
} = {}) {
  if (!healthData || typeof healthData !== "object") return true;
  if (!Array.isArray(healthData.features)) return true;
  const featureSet = new Set(healthData.features.map((f) => String(f || "").trim()));
  for (const reqFeature of REQUIRED_ENGINE_FEATURES) {
    if (!featureSet.has(reqFeature)) return true;
  }
  const wantVer = String(expectedVersion || "").trim();
  if (wantVer) {
    const gotVer = String(healthData.engine_version || "").trim();
    if (gotVer !== wantVer) return true;
  }
  if (expectedWsmdPath) {
    const exePath = typeof healthData.exe_path === "string" ? healthData.exe_path.trim() : "";
    if (exePath && path.resolve(exePath).toLowerCase() !== path.resolve(expectedWsmdPath).toLowerCase()) {
      return true;
    }
  }
  if (expectedWsmRoot) {
    const gotRoot = typeof healthData.wsm_root === "string" ? healthData.wsm_root.trim() : "";
    if (gotRoot && path.resolve(gotRoot).toLowerCase() !== path.resolve(expectedWsmRoot).toLowerCase()) {
      return true;
    }
  }
  return false;
}

async function isWsmdHealthy({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const health = await getHealthInfo({ baseUrl });
  return health.ok;
}

async function waitUntilWsmdDown({ baseUrl = DEFAULT_WSMD_BASE, maxWaitMs = 10000 } = {}) {
  const deadline = Date.now() + Math.max(0, maxWaitMs);
  while (Date.now() < deadline) {
    if (!(await isWsmdHealthy({ baseUrl }))) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return !(await isWsmdHealthy({ baseUrl }));
}

async function shutdownWsmdDaemon({
  baseUrl = DEFAULT_WSMD_BASE,
  wsmInfo = null,
  stopVmFirst = true,
  maxWaitMs = 10000,
} = {}) {
  const isDefaultBase = baseUrl === DEFAULT_WSMD_BASE;
  if (isDefaultBase && paths.isIsolatedTestMode()) {
    return { ok: true, stopped: true, skippedIsolatedHost: true, usedLegacyKill: false };
  }

  const setupRes = await requestWsmd("GET", "/api/setup/progress", null, { baseUrl, timeoutMs: 2000 }).catch(() => null);
  if (setupRes && setupRes.ok) {
    const setupState = String(setupRes.data?.state || "idle").toLowerCase();
    const isProvisioning = Boolean(
      setupState && setupState !== "idle" && setupState !== "ready" && setupState !== "failed"
    );
    if (isProvisioning) {
      return {
        ok: false,
        stopped: false,
        conflict: true,
        usedLegacyKill: false,
        error: "macOS setup is in progress. Wait for setup to finish before restarting the engine.",
      };
    }
  }

  if (stopVmFirst) {
    await requestWsmd("POST", "/api/vm/stop", "", { baseUrl, timeoutMs: 20000 }).catch(() => null);
  }
  const shutRes = await requestWsmd("POST", "/api/daemon/shutdown", "", { baseUrl, timeoutMs: 10000 }).catch(() => null);
  if (shutRes && shutRes.statusCode === 409) {
    return {
      ok: false,
      stopped: false,
      conflict: true,
      usedLegacyKill: false,
      error: sanitizeRuntimeText(shutRes.data?.error || "macOS setup is in progress. Wait for setup to finish before restarting the engine."),
    };
  }

  let down = await waitUntilWsmdDown({ baseUrl, maxWaitMs });
  let usedLegacyKill = false;

  if (!down && isDefaultBase && !paths.isIsolatedTestMode() && process.platform === "win32") {
    usedLegacyKill = true;
    await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Get-Process -Name wsmd -ErrorAction SilentlyContinue | Stop-Process -Force"],
      { windowsHide: true, timeout: 8000 }
    ).catch(() => null);
    down = await waitUntilWsmdDown({ baseUrl, maxWaitMs: 4000 });
  }

  return { ok: down, stopped: down, usedLegacyKill, wsmInfoPresent: Boolean(wsmInfo) };
}

async function ensureWsmdRunning(wsmInfo, {
  baseUrl = DEFAULT_WSMD_BASE,
  maxWaitMs = 8000,
  autoUpgradeIfStopped = true,
} = {}) {
  const health = await getHealthInfo({ baseUrl });
  const expectedWsmRoot = baseUrl === DEFAULT_WSMD_BASE ? resolveExpectedWsmRoot(wsmInfo) : "";
  if (health.ok) {
    if (autoUpgradeIfStopped && baseUrl === DEFAULT_WSMD_BASE && !paths.isIsolatedTestMode()) {
      const expectedWsmdPath = findWsmdExecutable(wsmInfo);
      if (expectedWsmdPath && isEngineOutdated(health.data, { expectedWsmdPath, expectedWsmRoot })) {
        const [vmRes, setupRes] = await Promise.allSettled([
          requestWsmd("GET", "/api/vm/status", null, { baseUrl, timeoutMs: 2000 }),
          requestWsmd("GET", "/api/setup/progress", null, { baseUrl, timeoutMs: 2000 }),
        ]);
        const vmOk = vmRes.status === "fulfilled" && vmRes.value.ok;
        const setupKnown = setupRes.status === "fulfilled" && (setupRes.value.ok || setupRes.value.statusCode === 404);
        if (vmOk && setupKnown) {
          const vmData = vmRes.value.data || {};
          const vmState = String(vmData.state || "").toLowerCase();
          const vmPid = Number(vmData.pid || 0);
          const setupState = setupRes.value.ok
            ? String(setupRes.value.data?.state || "idle").toLowerCase()
            : "idle";
          const isProvisioning = Boolean(
            setupState && setupState !== "idle" && setupState !== "ready" && setupState !== "failed"
          );
          const isVmStopped = vmPid === 0 && (
            vmState === "stopped" ||
            vmState === "off" ||
            vmState === "not_installed" ||
            vmState === "idle" ||
            vmState === ""
          );
          if (isVmStopped && !isProvisioning) {
            const shut = await shutdownWsmdDaemon({ baseUrl, wsmInfo, stopVmFirst: false });
            if (!shut.stopped) return true;
          } else {
            return true;
          }
        } else {
          return true;
        }
      } else {
        return true;
      }
    } else {
      return true;
    }
  }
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
    env: expectedWsmRoot ? { ...process.env, WSM_ROOT: expectedWsmRoot } : process.env,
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

async function restartWsmdDaemon(wsmInfo, {
  baseUrl = DEFAULT_WSMD_BASE,
  stopVmFirst = true,
  restartVmIfRunning = false,
} = {}) {
  let prevVmState = "";
  if (restartVmIfRunning) {
    const vmRes = await requestWsmd("GET", "/api/vm/status", null, { baseUrl, timeoutMs: 2500 }).catch(() => null);
    prevVmState = String(vmRes?.data?.state || "").toLowerCase();
  }

  const shut = await shutdownWsmdDaemon({ baseUrl, wsmInfo, stopVmFirst });
  if (!shut.stopped) {
    return {
      ok: false,
      restarted: false,
      conflict: Boolean(shut.conflict),
      error: shut.error || "Could not stop the running macOS engine.",
      health: null,
      engineVersion: "",
      expectedEngineVersion: EXPECTED_ENGINE_VERSION,
      engineOutdated: true,
    };
  }

  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl, autoUpgradeIfStopped: false });
  }

  const shouldRestartVm = restartVmIfRunning && (
    prevVmState === "running" ||
    prevVmState === "ready" ||
    prevVmState === "paused"
  );
  if (shouldRestartVm) {
    await vmStart({ baseUrl, wsmInfo });
  }

  const health = await getHealthInfo({ baseUrl });
  const expectedWsmdPath = baseUrl === DEFAULT_WSMD_BASE ? findWsmdExecutable(wsmInfo) : null;
  const expectedWsmRoot = baseUrl === DEFAULT_WSMD_BASE ? resolveExpectedWsmRoot(wsmInfo) : "";
  return {
    ok: true,
    restarted: true,
    health: health.data || null,
    engineVersion: String(health.data?.engine_version || ""),
    expectedEngineVersion: EXPECTED_ENGINE_VERSION,
    engineOutdated: isEngineOutdated(health.data, { expectedWsmdPath, expectedWsmRoot }),
  };
}

async function getWsmDaemonSnapshot({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  const health = await getHealthInfo({ baseUrl });
  if (!health.ok) {
    return {
      serviceRunning: false,
      health: null,
      engineVersion: "",
      expectedEngineVersion: EXPECTED_ENGINE_VERSION,
      engineOutdated: false,
      vm: null,
      provisionStatus: null,
      windows: [],
      desktopMode: null,
      resources: null,
      graphics: null,
      share: null,
      uiScale: null,
      autoStart: null,
      apps: [],
      installStatus: null,
      setupProgress: null,
    };
  }

  const expectedWsmdPath = baseUrl === DEFAULT_WSMD_BASE ? findWsmdExecutable(wsmInfo) : null;
  const expectedWsmRoot = baseUrl === DEFAULT_WSMD_BASE ? resolveExpectedWsmRoot(wsmInfo) : "";
  const engineOutdated = isEngineOutdated(health.data, { expectedWsmdPath, expectedWsmRoot });

  const [
    vmRes,
    provRes,
    winsRes,
    dmRes,
    resRes,
    gfxRes,
    shareRes,
    scaleRes,
    autoRes,
    appsRes,
    instRes,
    setupRes,
  ] = await Promise.allSettled([
    requestWsmd("GET", "/api/vm/status", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/provision/status", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/windows", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/settings/desktop-mode", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/settings/resources", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/settings/graphics", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/share", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/settings/ui-scale", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/settings/auto-start", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/apps", null, { baseUrl, timeoutMs: 2500 }),
    requestWsmd("GET", "/api/apps/install/status", null, { baseUrl, timeoutMs: 2000 }),
    requestWsmd("GET", "/api/setup/progress", null, { baseUrl, timeoutMs: 2000 }),
  ]);

  const val = (r) => (r.status === "fulfilled" && r.value.ok ? r.value.data : null);
  const appsRaw = val(appsRes);
  const winsRaw = val(winsRes);
  return {
    serviceRunning: true,
    health: health.data || null,
    engineVersion: String(health.data?.engine_version || ""),
    expectedEngineVersion: EXPECTED_ENGINE_VERSION,
    engineOutdated,
    vm: val(vmRes),
    provisionStatus: val(provRes),
    windows: Array.isArray(winsRaw) ? winsRaw : Array.isArray(winsRaw?.windows) ? winsRaw.windows : [],
    desktopMode: val(dmRes),
    resources: val(resRes),
    graphics: val(gfxRes),
    share: val(shareRes),
    uiScale: val(scaleRes),
    autoStart: val(autoRes),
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

async function vmStop({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  const res = await requestWsmd("POST", "/api/vm/stop", "", { baseUrl, timeoutMs: 25000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to stop macOS VM (HTTP ${res.statusCode}).`);
  }
  if (baseUrl === DEFAULT_WSMD_BASE && !paths.isIsolatedTestMode()) {
    try {
      const health = await getHealthInfo({ baseUrl });
      const expectedWsmdPath = findWsmdExecutable(wsmInfo);
      if (health.ok && expectedWsmdPath && isEngineOutdated(health.data, { expectedWsmdPath })) {
        const shut = await shutdownWsmdDaemon({ baseUrl, wsmInfo, stopVmFirst: false });
        if (shut.stopped) {
          await ensureWsmdRunning(wsmInfo, { baseUrl, autoUpgradeIfStopped: false });
        }
      }
    } catch { /* keep successful stop result if background swap fails */ }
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

async function getFileShareStatus({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const res = await requestWsmd("GET", "/api/share", null, { baseUrl, timeoutMs: 3000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to query file sharing status (HTTP ${res.statusCode}).`);
  }
  return res.data || { enabled: false, mac_path: "~/Windows" };
}

async function setFileShare(enabled, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/share", enabled ? "on" : "off", {
    baseUrl,
    timeoutMs: 8000,
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to update Windows drive sharing (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true, enabled: Boolean(enabled) };
}

async function getUiScale({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const res = await requestWsmd("GET", "/api/settings/ui-scale", null, { baseUrl, timeoutMs: 3000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to query UI scale (HTTP ${res.statusCode}).`);
  }
  return res.data || { setting: "auto", scale: 100, windows: 100 };
}

async function setUiScale(value, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  const raw = String(value ?? "").trim().toLowerCase();
  let body = "";
  if (raw === "auto") {
    body = "auto";
  } else {
    const pct = Math.trunc(Number(raw));
    if (!Number.isFinite(pct) || pct < 100 || pct > 200 || pct % 25 !== 0) {
      throw new Error("UI scale must be 'auto' or a multiple of 25 between 100 and 200.");
    }
    body = String(pct);
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/settings/ui-scale", body, {
    baseUrl,
    timeoutMs: 5000,
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to update UI scale (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true, setting: body };
}

async function getAutoStart({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  const res = await requestWsmd("GET", "/api/settings/auto-start", null, { baseUrl, timeoutMs: 3000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to query auto-start setting (HTTP ${res.statusCode}).`);
  }
  return res.data || { enabled: false };
}

async function setAutoStart(enabled, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/settings/auto-start", enabled ? "on" : "off", {
    baseUrl,
    timeoutMs: 8000,
  });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to update auto-start setting (HTTP ${res.statusCode}).`);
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

async function revealWindowsDrivesInFinder({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/fs/open", "", { baseUrl, timeoutMs: 30000 });
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to open ~/Windows in Finder (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
}

async function openFilesInMacApp(bundleId, filePaths, { baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  const id = String(bundleId || "").trim();
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) {
    throw new Error("A valid bundle ID is required to open files in a macOS app.");
  }
  const cleanPaths = (Array.isArray(filePaths) ? filePaths : [])
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .slice(0, 64);
  if (cleanPaths.some((p) => /[\r\n\0]/.test(p))) {
    throw new Error("File path contains invalid control characters.");
  }
  if (cleanPaths.length === 0) {
    throw new Error("At least one file path is required.");
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/apps/open-file", [id, ...cleanPaths].join("\n"), {
    baseUrl,
    timeoutMs: 30000,
  });
  if (res.statusCode === 404 && res.data?.error === "not_found") {
    return {
      ok: false,
      unsupportedByRunningDaemon: true,
      error: "Restart the macOS engine to open dropped files from Bottle cards, or drop the file directly onto the open Mac app window.",
    };
  }
  if (!res.ok) {
    throw new Error(res.data?.error || `Failed to open files in macOS app (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true, bundle: id, count: cleanPaths.length };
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
  const res = await requestWsmd("POST", "/api/settings/graphics", JSON.stringify({ mode: clean }), {
    baseUrl,
    timeoutMs: 25000,
    contentType: "application/json; charset=utf-8",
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
      error: sanitizeRuntimeText(res.data?.error || `macOS app launch failed (HTTP ${res.statusCode}).`),
    };
  }
  return {
    ok: Boolean(res.data?.ok !== false),
    dispatched: Boolean(res.data?.dispatched),
    runtimeState: String(res.data?.runtime_state || ""),
    hint: sanitizeRuntimeText(res.data?.hint || ""),
    ms: Number(res.data?.ms || 0),
    error: sanitizeRuntimeText(res.data?.error || ""),
  };
}

async function pollInstallJobStatus({
  jobId = null,
  baseUrl = DEFAULT_WSMD_BASE,
  onLog = () => {},
  pollIntervalMs = 500,
  timeoutMs = 180000,
  isCanceled = () => false,
  label = "macOS install",
} = {}) {
  let lastSig = "";
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isCanceled()) {
      return { ok: false, canceled: true, status: null, apps: [], error: "Canceled by user." };
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
    if (isCanceled()) {
      return { ok: false, canceled: true, status: null, apps: [], error: "Canceled by user." };
    }
    let poll;
    try {
      poll = await requestWsmd("GET", "/api/apps/install/status", null, { baseUrl, timeoutMs: 5000 });
    } catch (err) {
      return { ok: false, status: null, apps: [], error: err.message || String(err) };
    }
    if (!poll.ok || !poll.data) continue;
    const st = poll.data;
    if (jobId !== null && jobId !== undefined && st.job !== undefined && st.job !== jobId) {
      continue;
    }

    const apps = Array.isArray(st.apps) ? st.apps : [];
    const hasBooleanSchema = typeof st.done === "boolean" || typeof st.running === "boolean";
    const stageText = String(st.stage || st.message || st.step || st.detail || "").trim();
    const pct = Number.isFinite(Number(st.percent)) ? Math.round(Number(st.percent)) : null;
    const phase = String(st.state || st.status || st.stage || "").toLowerCase();
    const sig = `${st.job ?? ""}:${st.running ?? ""}:${st.done ?? ""}:${phase}:${stageText}:${pct ?? ""}:${st.error || ""}`;

    if (sig !== lastSig) {
      lastSig = sig;
      const pctSuffix = pct !== null ? ` (${pct}%)` : "";
      const detail = stageText || st.error || phase || "installing";
      onLog(`[${label}] ${detail}${pctSuffix}\n`);
    }

    if (hasBooleanSchema) {
      if (st.done === true) {
        if (st.ok === false || st.error) {
          return {
            ok: false,
            status: st,
            apps,
            error: String(st.error || stageText || "macOS app install failed."),
          };
        }
        return {
          ok: true,
          status: st,
          apps,
          opens: st.opens !== false,
          error: "",
        };
      }
      if (st.running === true) {
        continue;
      }
    }

    if (st.error || phase === "error" || phase === "failed") {
      return { ok: false, status: st, apps, error: String(st.error || stageText || "macOS app install failed.") };
    }
    if (
      phase === "done" ||
      phase === "installed" ||
      phase === "complete" ||
      phase === "completed" ||
      (phase === "idle" && st.busy === false && (st.ok === true || st.success === true || lastSig !== ""))
    ) {
      if (st.ok === false || st.success === false) {
        return { ok: false, status: st, apps, error: String(st.error || stageText || "macOS app install failed.") };
      }
      return { ok: true, status: st, apps, opens: st.opens !== false, error: "" };
    }
  }
  return { ok: false, status: null, apps: [], error: "Timed out waiting for macOS app install to finish." };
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
    return { ok: false, canceled: true, status: null, apps: [], error: "Canceled by user." };
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  if (isCanceled()) {
    return { ok: false, canceled: true, status: null, apps: [], error: "Canceled by user." };
  }
  const startRes = await requestWsmd("POST", "/api/apps/install", target, {
    baseUrl,
    timeoutMs: 15000,
  });
  if (!startRes.ok || startRes.data?.ok === false) {
    throw new Error(startRes.data?.error || `macOS app install request failed (HTTP ${startRes.statusCode}).`);
  }

  const jobId = startRes.data?.job ?? null;
  return pollInstallJobStatus({
    jobId,
    baseUrl,
    onLog,
    pollIntervalMs,
    timeoutMs,
    isCanceled,
    label: "macOS install",
  });
}

async function addBuiltinAppViaWsmd(appPath, {
  baseUrl = DEFAULT_WSMD_BASE,
  wsmInfo = null,
  onLog = () => {},
  pollIntervalMs = 500,
  timeoutMs = 120000,
  isCanceled = () => false,
} = {}) {
  const target = String(appPath || "").trim();
  if (!target) throw new Error("Built-in macOS app path is required.");
  if (isCanceled()) {
    return { ok: false, canceled: true, status: null, apps: [], error: "Canceled by user." };
  }
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  if (isCanceled()) {
    return { ok: false, canceled: true, status: null, apps: [], error: "Canceled by user." };
  }
  const startRes = await requestWsmd("POST", "/api/apps/add-builtin", target, {
    baseUrl,
    timeoutMs: 15000,
  });
  if (!startRes.ok || startRes.data?.ok === false) {
    throw new Error(startRes.data?.error || `Failed to add built-in macOS app (HTTP ${startRes.statusCode}).`);
  }

  const jobId = startRes.data?.job ?? null;
  return pollInstallJobStatus({
    jobId,
    baseUrl,
    onLog,
    pollIntervalMs,
    timeoutMs,
    isCanceled,
    label: "macOS built-in",
  });
}

async function getProvisionStatus({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  try {
    const res = await requestWsmd("GET", "/api/provision/status", null, { baseUrl, timeoutMs: 2500 });
    return res.ok ? (res.data || null) : null;
  } catch {
    return null;
  }
}

async function checkAppViaWsmd(bundleId, { baseUrl = DEFAULT_WSMD_BASE, quiet = false } = {}) {
  const id = String(bundleId || "").trim();
  if (!id) throw new Error("Bundle ID is required to check a macOS app.");
  const apiPath = `/api/apps/check${quiet ? "?quiet=1" : ""}`;
  const res = await requestWsmd("POST", apiPath, id, { baseUrl, timeoutMs: 15000 });
  if (!res.ok) {
    return {
      ok: false,
      reason: "",
      message: sanitizeRuntimeText(res.data?.error || res.data?.message || `macOS app check failed (HTTP ${res.statusCode}).`),
    };
  }
  return {
    ok: Boolean(res.data?.ok !== false),
    reason: String(res.data?.reason || ""),
    message: sanitizeRuntimeText(res.data?.message || ""),
  };
}

async function removeAppViaWsmd(
  bundleId,
  {
    baseUrl = DEFAULT_WSMD_BASE,
    wsmInfo = null,
    ensureRunning = false,
    guestBundlePath = "",
  } = {}
) {
  const id = String(bundleId || "").trim();
  if (!id) throw new Error("Bundle ID is required to remove a macOS app.");
  if (ensureRunning && baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const cleanPath = String(guestBundlePath || "").trim();
  const body = cleanPath ? `${id}\n${cleanPath}` : id;
  const res = await requestWsmd("POST", "/api/apps/remove", body, { baseUrl, timeoutMs: 35000 });
  const data = res.data || {};
  return {
    ok: Boolean(res.ok && data.ok !== false),
    removedFromRegistry: Boolean(data.removedFromRegistry),
    guestRemoved: Boolean(data.guestRemoved),
    pendingGuestRemoval: Boolean(data.pendingGuestRemoval),
    isSystemApp: Boolean(data.isSystemApp || id.toLowerCase().startsWith("com.apple.")),
    bundlePath: String(data.bundlePath || cleanPath || ""),
    statusCode: res.statusCode,
    error: res.ok ? "" : sanitizeRuntimeText(data.error || `HTTP ${res.statusCode}`),
  };
}

async function getOpenWindows({ baseUrl = DEFAULT_WSMD_BASE } = {}) {
  try {
    const res = await requestWsmd("GET", "/api/windows", null, { baseUrl, timeoutMs: 2500 });
    if (!res.ok || !res.data) return [];
    return Array.isArray(res.data) ? res.data : Array.isArray(res.data.windows) ? res.data.windows : [];
  } catch {
    return [];
  }
}

async function compactVmViaWsmd({ baseUrl = DEFAULT_WSMD_BASE, wsmInfo = null } = {}) {
  if (baseUrl === DEFAULT_WSMD_BASE) {
    await ensureWsmdRunning(wsmInfo, { baseUrl });
  }
  const res = await requestWsmd("POST", "/api/vm/compact", "", { baseUrl, timeoutMs: 15000 });
  if (!res.ok || res.data?.ok === false) {
    throw new Error(res.data?.error || `Failed to schedule disk compaction (HTTP ${res.statusCode}).`);
  }
  return res.data || { ok: true };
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
  const res = await requestWsmd("POST", "/api/setup/begin", body, {
    baseUrl,
    timeoutMs: 15000,
    contentType: "application/json; charset=utf-8",
  });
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
    const bundledDir = !paths.isIsolatedTestMode() ? paths.findBundledMacOsEngineDir() : null;
    if (bundledDir) {
      const bundledResolved = path.resolve(bundledDir);
      const bundledPrefix = bundledResolved.endsWith(path.sep) ? bundledResolved : `${bundledResolved}${path.sep}`;
      if (bundledPrefix.toLowerCase() !== prefix.toLowerCase()) {
        stopped += await queryProcessesInDir(bundledPrefix, true);
      }
    }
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
  EXPECTED_ENGINE_VERSION,
  REQUIRED_ENGINE_FEATURES,
  requestWsmd,
  findWsmdExecutable,
  getHealthInfo,
  isEngineOutdated,
  isWsmdHealthy,
  shutdownWsmdDaemon,
  restartWsmdDaemon,
  ensureWsmdRunning,
  stopRuntimeProcessesInDir,
  getWsmDaemonSnapshot,
  vmStart,
  vmSleep,
  vmStop,
  setDesktopMode,
  openMacDesktop,
  revealWindowsDrivesInFinder,
  openFilesInMacApp,
  toGuestWindowsPath,
  getFileShareStatus,
  setFileShare,
  getUiScale,
  setUiScale,
  getAutoStart,
  setAutoStart,
  setVmResources,
  setVmGraphics,
  launchAppViaWsmd,
  pollInstallJobStatus,
  installAppViaWsmd,
  addBuiltinAppViaWsmd,
  getProvisionStatus,
  checkAppViaWsmd,
  removeAppViaWsmd,
  sanitizeRuntimeText,
  getOpenWindows,
  compactVmViaWsmd,
  getSetupPlan,
  chooseSetupStorage,
  openExistingRuntime,
  beginMacOsProvisioning,
  getSetupProgress,
};
