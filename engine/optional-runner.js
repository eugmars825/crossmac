"use strict";

// Opt-in external runner backend for compiled native macOS-only binaries.
// Off by default so CrossMac stays 100% zero-VM unless the user enables it.

const { execFile, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");
const wsmDaemon = require("./wsm-daemon");

const execFileAsync = promisify(execFile);

const WSM_LATEST_RELEASE_API = "https://api.github.com/repos/mxhm11cr/WSM/releases/latest";
const WSM_DOWNLOAD_PREFIX = "https://github.com/mxhm11cr/WSM/releases/download/";
const WSM_ALLOWED_HOSTS = new Set([
  "api.github.com",
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
]);

const UPSTREAM_LINKS = Object.freeze({
  wsm: "https://github.com/mxhm11cr/WSM/releases",
  wsmRepo: "https://github.com/mxhm11cr/WSM",
  darling: "https://github.com/darlinghq/darling",
  rea: "https://github.com/morluto/rea",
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

function parseWsmAppsOutput(raw) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw || "[]"));
  } catch {
    return [];
  }
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.apps)
      ? parsed.apps
      : [];
  const out = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const id = String(entry.id || entry.bundleId || entry.bundle_id || "").trim();
    const name = String(entry.name || entry.displayName || entry.display_name || id).trim();
    if (!id && !name) continue;
    out.push({
      id: id || name,
      name: name || id,
      version: String(entry.version || "1.0").trim() || "1.0",
      bundlePath: String(entry.bundle_path || entry.bundlePath || "").trim(),
      executablePath: String(entry.executable_path || entry.executablePath || "").trim(),
      arch: String(entry.arch || "").trim(),
      requiresArm64Translation: Boolean(entry.requires_arm64_translation || entry.requiresArm64Translation),
    });
  }
  return out;
}

async function listWsmApps(wsmPath) {
  if (!wsmPath) return [];
  try {
    const { stdout } = await execFileAsync(wsmPath, ["apps"], {
      windowsHide: true,
      timeout: 3000,
    });
    return parseWsmAppsOutput(stdout);
  } catch {
    return [];
  }
}

async function isBundleRegisteredInWsm(wsmPath, bundleId) {
  const targetId = String(bundleId || "").trim().toLowerCase();
  if (!wsmPath || !targetId) return false;
  const apps = await listWsmApps(wsmPath);
  return apps.some((entry) => String(entry.id || "").trim().toLowerCase() === targetId);
}

function parseWsmDoctorOutput(raw, exitOk = false) {
  const text = String(raw || "").trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const whpx = Boolean(parsed.whpx?.partition_create_verified);
      const vulkan = Boolean(parsed.gpu?.vulkan_supported);
      return {
        ok: Boolean(exitOk || (whpx && vulkan)),
        whpx,
        whpxDllPresent: Boolean(parsed.whpx?.dll_present),
        hypervisorPresent: Boolean(parsed.whpx?.hypervisor_present),
        whpxError: String(parsed.whpx?.error_detail || ""),
        vulkan,
        gpuName: String(parsed.gpu?.name || ""),
        dedicatedVramMb: Number(parsed.gpu?.dedicated_vram_mb || 0),
        isDiscreteGpu: Boolean(parsed.gpu?.is_discrete),
        totalRamMb: Number(parsed.total_ram_mb || 0),
        storageFreeGb: Number(parsed.storage_free_gb || 0),
        wsmRoot: String(parsed.wsm_root || ""),
        cpuName: String(parsed.cpu_name || ""),
        logicalCpus: Number(parsed.logical_cpus || 0),
        raw: text,
      };
    }
  } catch { /* fall through to line parser */ }

  const parseCheck = (keyword) => {
    const line = text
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
    ok: Boolean(exitOk),
    whpx: parseCheck("whpx"),
    vulkan: parseCheck("vulkan"),
    raw: text,
  };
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
  return parseWsmDoctorOutput(output, ok);
}

async function probeWsmHostReadiness(homeDir = os.homedir()) {
  const arch = process.arch;
  const isArm64 = arch === "arm64";
  const ramGb = Math.round((os.totalmem() / 1073741824) * 10) / 10;

  let freeDiskGb = 0;
  try {
    const targetDir = homeDir && fs.existsSync(homeDir) ? homeDir : os.homedir();
    const st = fs.statfsSync(targetDir);
    freeDiskGb = Math.round(((st.bavail * st.bsize) / 1073741824) * 10) / 10;
  } catch { /* keep 0 */ }

  const sysRoot = process.env.SystemRoot || "C:\\Windows";
  const whpxDllPresent = fs.existsSync(path.join(sysRoot, "System32", "WinHvPlatform.dll"));
  const vulkanDllPresent = fs.existsSync(path.join(sysRoot, "System32", "vulkan-1.dll"));

  let hypervisorPresent = false;
  let gpus = [];
  let vmcompute = "unknown";
  try {
    const ps = [
      "$ProgressPreference = 'SilentlyContinue'",
      "$cs = Get-CimInstance Win32_ComputerSystem",
      "$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name })",
      "$hv = Get-Service vmcompute -ErrorAction SilentlyContinue",
      "[PSCustomObject]@{ hypervisorPresent = [bool]$cs.HypervisorPresent; gpus = $gpus; vmcompute = if ($hv) { $hv.Status.ToString() } else { 'missing' } } | ConvertTo-Json -Compress",
    ].join("; ");
    const enc = Buffer.from(ps, "utf16le").toString("base64");
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", enc],
      { windowsHide: true, timeout: 5000 }
    );
    const parsed = JSON.parse(String(stdout || "{}").trim());
    hypervisorPresent = Boolean(parsed.hypervisorPresent);
    if (Array.isArray(parsed.gpus)) {
      gpus = parsed.gpus.map((g) => String(g || "").trim()).filter(Boolean);
    } else if (typeof parsed.gpus === "string" && parsed.gpus.trim()) {
      gpus = [parsed.gpus.trim()];
    }
    vmcompute = String(parsed.vmcompute || "unknown");
  } catch { /* keep fallback values */ }

  const wsmInfo = findOptionalWsm();
  const doctor = wsmInfo && wsmInfo.wsmPath ? await probeWsmDoctor(wsmInfo.wsmPath) : null;
  const wsmApps = wsmInfo && wsmInfo.wsmPath ? await listWsmApps(wsmInfo.wsmPath) : [];

  let whpxStatus = "fail";
  let whpxDetail = "Windows Hypervisor Platform unavailable";
  if (doctor && typeof doctor.whpx === "boolean") {
    whpxStatus = doctor.whpx ? "ready" : "fail";
    whpxDetail = doctor.whpx
      ? "Verified by wsm doctor"
      : (doctor.whpxError || "WHPX partition check failed");
  } else if (isArm64) {
    whpxStatus = "warn";
    whpxDetail = "ARM64 uses slower software emulation";
  } else if (hypervisorPresent && whpxDllPresent) {
    whpxStatus = "ready";
    whpxDetail = vmcompute && vmcompute !== "unknown" && vmcompute !== "missing"
      ? `Hypervisor active (${vmcompute})`
      : "Hypervisor active";
  } else if (whpxDllPresent) {
    whpxStatus = "warn";
    whpxDetail = "Enable Windows Hypervisor Platform";
  }

  let ramStatus = "fail";
  let ramDetail = `${ramGb} GB (6 GB minimum)`;
  if (ramGb >= 16) {
    ramStatus = "ready";
    ramDetail = `${ramGb} GB (Xcode/Simulator ready)`;
  } else if (ramGb >= 6) {
    ramStatus = "warn";
    ramDetail = `${ramGb} GB (6 GB min; 16 GB for Xcode)`;
  }

  const effectiveFreeDiskGb = doctor && doctor.storageFreeGb > 0
    ? doctor.storageFreeGb
    : freeDiskGb;
  let diskStatus = "fail";
  let diskDetail = `${effectiveFreeDiskGb} GB free (needs ~20 GB+)`;
  if (effectiveFreeDiskGb >= 25) {
    diskStatus = "ready";
    diskDetail = `${effectiveFreeDiskGb} GB free (~20 GB needed)`;
  } else if (effectiveFreeDiskGb >= 15) {
    diskStatus = "warn";
    diskDetail = `${effectiveFreeDiskGb} GB free (~20 GB+ recommended)`;
  }

  const preferredGpu = gpus.find((g) => !/microsoft basic/i.test(g) && /nvidia|amd|radeon|rtx|gtx|arc/i.test(g))
    || gpus.find((g) => !/microsoft basic/i.test(g))
    || gpus[0]
    || "";
  let vulkanStatus = "warn";
  let vulkanDetail = "Vulkan runtime not detected (SVGA fallback)";
  if (doctor && typeof doctor.vulkan === "boolean") {
    vulkanStatus = doctor.vulkan ? "ready" : "warn";
    vulkanDetail = doctor.vulkan
      ? (doctor.gpuName ? `${doctor.gpuName} (verified)` : "Vulkan 1.3 verified")
      : `${doctor.gpuName || "GPU"} (SVGA fallback)`;
  } else if (vulkanDllPresent) {
    vulkanStatus = "ready";
    vulkanDetail = preferredGpu ? `${preferredGpu} (Vulkan DLL)` : "Vulkan runtime present";
  }

  const wsmRoot = doctor?.wsmRoot
    || (wsmInfo?.wsmPath ? path.resolve(path.dirname(wsmInfo.wsmPath), "..") : null);
  const overallReady = whpxStatus !== "fail" && ramStatus !== "fail" && diskStatus !== "fail";

  return {
    arch,
    isArm64,
    ramGb,
    ramStatus,
    ramDetail,
    freeDiskGb: effectiveFreeDiskGb,
    diskStatus,
    diskDetail,
    whpxStatus,
    whpxDetail,
    vulkanStatus,
    vulkanDetail,
    gpus,
    wsm: {
      available: Boolean(wsmInfo),
      wsmPath: wsmInfo?.wsmPath || null,
      launcherPath: wsmInfo?.launcherPath || null,
      wsmRoot,
      doctor,
      registeredAppCount: wsmApps.length,
    },
    overallReady,
  };
}

function validateUrlAllowed(rawUrl, { allowTestOrigin = false, allowedOrigin = null } = {}) {
  const u = new URL(String(rawUrl));
  if (allowTestOrigin) {
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw new Error(`Disallowed protocol: ${u.protocol}`);
    }
    if (allowedOrigin && u.origin !== allowedOrigin) {
      throw new Error(`Disallowed redirect origin: ${u.origin}`);
    }
    return u;
  }
  if (u.protocol !== "https:") {
    throw new Error(`Refusing non-HTTPS URL: ${u.href}`);
  }
  if (!WSM_ALLOWED_HOSTS.has(u.hostname.toLowerCase())) {
    throw new Error(`Refusing redirect to non-allowlisted host: ${u.hostname}`);
  }
  return u;
}

function httpRequestWithRedirects(rawUrl, { headers = {}, timeoutMs = 15000, allowTestOrigin = false, maxRedirects = 5 } = {}) {
  const initialOrigin = new URL(String(rawUrl)).origin;
  const doReq = (targetUrl, remaining) => new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = validateUrlAllowed(targetUrl, {
        allowTestOrigin,
        allowedOrigin: allowTestOrigin ? initialOrigin : null,
      });
    } catch (err) {
      reject(err);
      return;
    }
    const client = parsed.protocol === "http:" ? http : https;
    const req = client.get(parsed, { headers }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (remaining <= 0) {
          reject(new Error("Too many redirects while contacting WSM release server."));
          return;
        }
        const nextUrl = new URL(res.headers.location, parsed).href;
        doReq(nextUrl, remaining - 1).then(resolve, reject);
        return;
      }
      if (code < 200 || code >= 300) {
        res.resume();
        reject(new Error(`Server responded with HTTP ${code}.`));
        return;
      }
      resolve(res);
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("Request timed out."));
    });
    req.on("error", reject);
  });
  return doReq(rawUrl, maxRedirects);
}

async function readResponseText(rawUrl, opts) {
  const res = await httpRequestWithRedirects(rawUrl, opts);
  return new Promise((resolve, reject) => {
    const chunks = [];
    res.on("data", (chunk) => chunks.push(chunk));
    res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    res.on("error", reject);
  });
}

async function fetchLatestWsmRelease({ apiUrl = WSM_LATEST_RELEASE_API, allowTestOrigin = false } = {}) {
  const text = await readResponseText(apiUrl, {
    headers: {
      "User-Agent": "CrossMac/1.1.0",
      "Accept": "application/vnd.github+json",
    },
    timeoutMs: 15000,
    allowTestOrigin,
  });
  const data = JSON.parse(text);
  const assets = Array.isArray(data?.assets) ? data.assets : [];
  const installer = assets.find((a) => a && typeof a.name === "string" && /^WSM-Setup-.*\.exe$/i.test(a.name));
  if (!installer || !installer.browser_download_url) {
    throw new Error("Could not find WSM-Setup-*.exe in the latest official WSM release.");
  }
  const shaAsset = assets.find(
    (a) => a && typeof a.name === "string" && a.name.toLowerCase() === `${installer.name.toLowerCase()}.sha256`
  );
  const installerUrl = String(installer.browser_download_url);
  const sha256Url = shaAsset?.browser_download_url ? String(shaAsset.browser_download_url) : null;

  if (!allowTestOrigin) {
    if (!installerUrl.startsWith(WSM_DOWNLOAD_PREFIX)) {
      throw new Error("Refusing WSM installer URL outside official GitHub Releases.");
    }
    if (sha256Url && !sha256Url.startsWith(WSM_DOWNLOAD_PREFIX)) {
      throw new Error("Refusing WSM checksum URL outside official GitHub Releases.");
    }
  }

  const tag = String(data.tag_name || "").trim();
  const version = tag.replace(/^v/i, "") || installer.name.replace(/^WSM-Setup-|\.exe$/gi, "");
  return {
    tag,
    version,
    releaseUrl: String(data.html_url || UPSTREAM_LINKS.wsm),
    installerName: path.basename(installer.name),
    installerUrl,
    installerSize: Number(installer.size || 0),
    sha256Url,
  };
}

async function downloadOfficialWsmInstaller({
  destDir,
  onProgress = () => {},
  releaseMeta = null,
  allowTestOrigin = false,
} = {}) {
  if (!destDir) {
    throw new Error("Download destination directory is required.");
  }
  const meta = releaseMeta || await fetchLatestWsmRelease({ allowTestOrigin });
  const installerName = path.basename(String(meta.installerName || "WSM-Setup.exe"));
  fs.mkdirSync(destDir, { recursive: true });
  const finalPath = path.join(destDir, installerName);
  const partPath = `${finalPath}.part`;

  if (!allowTestOrigin && !String(meta.installerUrl || "").startsWith(WSM_DOWNLOAD_PREFIX)) {
    throw new Error("Refusing WSM installer URL outside official GitHub Releases.");
  }

  let expectedSha256 = null;
  if (meta.sha256Url) {
    if (!allowTestOrigin && !String(meta.sha256Url).startsWith(WSM_DOWNLOAD_PREFIX)) {
      throw new Error("Refusing WSM checksum URL outside official GitHub Releases.");
    }
    const shaText = await readResponseText(meta.sha256Url, {
      headers: { "User-Agent": "CrossMac/1.1.0" },
      timeoutMs: 15000,
      allowTestOrigin,
    });
    const m = shaText.match(/[a-f0-9]{64}/i);
    if (m) expectedSha256 = m[0].toLowerCase();
  }

  let res;
  try {
    res = await httpRequestWithRedirects(meta.installerUrl, {
      headers: { "User-Agent": "CrossMac/1.1.0" },
      timeoutMs: 60000,
      allowTestOrigin,
    });
  } catch (err) {
    try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch { /* ignore */ }
    throw err;
  }

  const totalBytes = Number(res.headers["content-length"] || meta.installerSize || 0);
  const hash = crypto.createHash("sha256");
  let receivedBytes = 0;
  let lastEmitAt = 0;
  let lastPercent = -1;

  try {
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(partPath);
      const fail = (err) => {
        try { out.destroy(); } catch { /* ignore */ }
        reject(err);
      };
      res.on("data", (chunk) => {
        receivedBytes += chunk.length;
        hash.update(chunk);
        const now = Date.now();
        const percent = totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 0;
        if (now - lastEmitAt >= 120 || percent !== lastPercent) {
          lastEmitAt = now;
          lastPercent = percent;
          onProgress({
            phase: "downloading",
            percent,
            receivedBytes,
            totalBytes,
            version: meta.version,
          });
        }
      });
      res.on("error", fail);
      out.on("error", fail);
      out.on("finish", resolve);
      res.pipe(out);
    });

    const sha256 = hash.digest("hex").toLowerCase();
    onProgress({
      phase: "verifying",
      percent: 99,
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      version: meta.version,
    });

    if (expectedSha256 && sha256 !== expectedSha256) {
      throw new Error("SHA-256 verification failed for official WSM installer.");
    }

    if (fs.existsSync(finalPath)) {
      fs.unlinkSync(finalPath);
    }
    fs.renameSync(partPath, finalPath);

    onProgress({
      phase: "verified",
      percent: 100,
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      version: meta.version,
    });

    return {
      ok: true,
      version: meta.version,
      installerName,
      filePath: finalPath,
      sha256,
      verifiedSha256: Boolean(expectedSha256),
      sizeBytes: receivedBytes,
    };
  } catch (err) {
    try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch { /* ignore */ }
    throw err;
  }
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
    if (registeredInWsm && bundleId) {
      const daemonUp = await wsmDaemon.isWsmdHealthy();
      if (daemonUp) {
        try {
          const dres = await wsmDaemon.launchAppViaWsmd(bundleId, { wsmInfo: detected.wsm });
          if (dres.ok) {
            onLog(`[WSM daemon] Launched ${bundleId}${dres.runtimeState ? ` (${dres.runtimeState})` : ""}\n`);
            if (dres.hint) onLog(`[WSM hint] ${dres.hint}\n`);
            return { ok: true, code: 0, runner: runnerLabel, daemon: true, hint: dres.hint || "" };
          }
        } catch { /* fall back to wsmlaunch.exe */ }
      }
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
  WSM_LATEST_RELEASE_API,
  DEFAULT_OPTIONAL_RUNNER,
  normalizeOptionalRunner,
  tokenizeCommand,
  buildCustomInvocation,
  findOptionalWsm,
  parseWsmAppsOutput,
  listWsmApps,
  isBundleRegisteredInWsm,
  parseWsmDoctorOutput,
  probeWsmDoctor,
  probeWsmHostReadiness,
  fetchLatestWsmRelease,
  downloadOfficialWsmInstaller,
  buildWsmInvocation,
  detectWslDarling,
  detectOptionalRunners,
  launchOptionalRunner,
};
