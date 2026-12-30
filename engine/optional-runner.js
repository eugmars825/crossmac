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
const paths = require("./paths");
const wsmDaemon = require("./wsm-daemon");

const execFileAsync = promisify(execFile);

const CROSSMAC_USER_AGENT = `CrossMac/${require("../package.json").version}`;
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
  appleSla: "https://www.apple.com/legal/sla/",
});

const VALID_PROVIDERS = new Set(["auto", "custom", "wsl-darling", "wsm"]);

const DEFAULT_OPTIONAL_RUNNER = Object.freeze({
  enabled: false,
  provider: "auto",
  customCommand: "",
});

const BUILTIN_MACOS_SYSTEM_APPS = Object.freeze([
  Object.freeze({
    id: "com.apple.Safari",
    name: "Safari",
    category: "Browser",
    description: "Apple web browser",
    iconKey: "safari",
    appPath: "/Applications/Safari.app",
  }),
  Object.freeze({
    id: "com.apple.finder",
    name: "Finder",
    category: "Files",
    description: "macOS file manager",
    iconKey: "finder",
    appPath: "/System/Library/CoreServices/Finder.app",
  }),
  Object.freeze({
    id: "com.apple.AppStore",
    name: "App Store",
    category: "Store",
    description: "Browse macOS apps",
    iconKey: "appstore",
    appPath: "/System/Applications/App Store.app",
  }),
  Object.freeze({
    id: "com.apple.systempreferences",
    name: "System Settings",
    category: "System",
    description: "Configure macOS",
    iconKey: "settings",
    appPath: "/System/Applications/System Settings.app",
  }),
  Object.freeze({
    id: "com.apple.Console",
    name: "Console",
    category: "Utilities",
    description: "View system logs",
    iconKey: "console",
    appPath: "/System/Applications/Utilities/Console.app",
  }),
  Object.freeze({
    id: "com.apple.DiskUtility",
    name: "Disk Utility",
    category: "Utilities",
    description: "Manage virtual disks",
    iconKey: "disk",
    appPath: "/System/Applications/Utilities/Disk Utility.app",
  }),
]);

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

function getEmbeddedRuntimeRoot() {
  return path.join(paths.getHome(), "macos-runtime");
}

function buildWsmEnv(wsmInfo) {
  if (wsmInfo && wsmInfo.wsmRoot) {
    return { ...process.env, WSM_ROOT: wsmInfo.wsmRoot };
  }
  return process.env;
}

function readTrimmedFile(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").trim();
  } catch {
    return "";
  }
}

function unquoteTomlValue(quote, raw) {
  if (quote === "'") return raw;
  return String(raw || "")
    .replace(/\\\\/g, "\\")
    .replace(/\\"/g, '"')
    .replace(/\\t/g, "\t")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r");
}

function escapeTomlValue(quote, value) {
  if (quote === "'") return String(value);
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function parseVmsTomlDirs(content) {
  const dirs = [];
  const re = /^\s*dir\s*=\s*(?:'([^']*)'|"((?:[^"\\]|\\.)*)")\s*(?:#.*)?$/gm;
  let m;
  while ((m = re.exec(String(content || ""))) !== null) {
    const val = m[1] !== undefined ? unquoteTomlValue("'", m[1]) : unquoteTomlValue('"', m[2]);
    if (val) dirs.push(val);
  }
  return dirs;
}

function readReadyMarker(markerPath) {
  if (!fs.existsSync(markerPath)) {
    return { exists: false, vmName: "wsm-default", data: null };
  }
  try {
    const parsed = JSON.parse(readTrimmedFile(markerPath) || "{}");
    const vmName = typeof parsed?.vm === "string" && parsed.vm.trim() ? parsed.vm.trim() : "wsm-default";
    return { exists: true, vmName, data: parsed };
  } catch {
    return { exists: true, vmName: "wsm-default", data: null };
  }
}

function isPathInsideDir(targetPath, parentDir) {
  const norm = (p) => {
    const resolved = path.resolve(String(p || ""));
    return process.platform === "win32"
      ? resolved.toLowerCase().replace(/[\\/]+$/, "")
      : resolved.replace(/\/+$/, "");
  };
  const t = norm(targetPath);
  const p = norm(parentDir);
  if (!t || !p) return false;
  return t === p || t.startsWith(`${p}${path.sep}`);
}

function unlinkLinkSafe(linkPath) {
  try {
    fs.unlinkSync(linkPath);
  } catch (err) {
    if (err && (err.code === "EISDIR" || err.code === "EPERM")) {
      fs.rmdirSync(linkPath);
    } else if (!err || err.code !== "ENOENT") {
      throw err;
    }
  }
}

function safeRemoveDirPreservingJunctionTargets(dirPath) {
  if (!dirPath) return;
  let rootStat;
  try {
    rootStat = fs.lstatSync(dirPath);
  } catch (err) {
    if (err && err.code === "ENOENT") return;
    throw err;
  }
  if (rootStat.isSymbolicLink()) {
    unlinkLinkSafe(dirPath);
    return;
  }
  if (!rootStat.isDirectory()) {
    try { fs.unlinkSync(dirPath); } catch (err) { if (!err || err.code !== "ENOENT") throw err; }
    return;
  }

  const stripLinksRecursive = (currentDir) => {
    let entries;
    try {
      entries = fs.readdirSync(currentDir);
    } catch (err) {
      if (err && err.code === "ENOENT") return;
      throw err;
    }
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry);
      let st;
      try {
        st = fs.lstatSync(fullPath);
      } catch (err) {
        if (err && err.code === "ENOENT") continue;
        throw err;
      }
      if (st.isSymbolicLink()) {
        unlinkLinkSafe(fullPath);
      } else if (st.isDirectory()) {
        stripLinksRecursive(fullPath);
      }
    }
  };

  stripLinksRecursive(dirPath);
  fs.rmSync(dirPath, { recursive: true, force: true });
}

function reconcileWsmRuntimeStorage(wsmRoot, { targetRoot = wsmRoot } = {}) {
  const result = {
    storagePath: null,
    repairedJunctions: [],
    rewroteVmsToml: false,
  };
  if (!wsmRoot || !fs.existsSync(wsmRoot)) return result;
  const canonicalRoot = targetRoot || wsmRoot;

  const storageTxtPath = path.join(wsmRoot, "runtime", "config", "storage-path.txt");
  const configuredStorage = readTrimmedFile(storageTxtPath);
  if (configuredStorage && fs.existsSync(configuredStorage)) {
    result.storagePath = configuredStorage;
    const links = [
      {
        linkPath: path.join(wsmRoot, "runtime", "reims-ctl", "vms"),
        targetPath: path.join(configuredStorage, "vms"),
      },
      {
        linkPath: path.join(wsmRoot, "runtime", "reims-ctl", "installers"),
        targetPath: path.join(configuredStorage, "installers"),
      },
      {
        linkPath: path.join(wsmRoot, "cache", "tmp"),
        targetPath: path.join(configuredStorage, "tmp"),
      },
    ];
    for (const { linkPath, targetPath } of links) {
      if (!fs.existsSync(targetPath)) continue;
      let stat = null;
      try {
        stat = fs.lstatSync(linkPath);
      } catch (err) {
        if (!err || err.code !== "ENOENT") continue;
      }
      if (!stat) {
        fs.mkdirSync(path.dirname(linkPath), { recursive: true });
        fs.symlinkSync(targetPath, linkPath, "junction");
        result.repairedJunctions.push(linkPath);
        continue;
      }
      if (stat.isSymbolicLink()) {
        let currentTarget = "";
        try { currentTarget = fs.readlinkSync(linkPath); } catch { currentTarget = ""; }
        const targetReachable = fs.existsSync(linkPath);
        const normPath = (p) => process.platform === "win32"
          ? path.resolve(p).toLowerCase().replace(/[\\/]+$/, "")
          : path.resolve(p).replace(/\/+$/, "");
        const matches = currentTarget && normPath(currentTarget) === normPath(targetPath);
        if (!targetReachable || !matches) {
          unlinkLinkSafe(linkPath);
          fs.symlinkSync(targetPath, linkPath, "junction");
          result.repairedJunctions.push(linkPath);
        }
        continue;
      }
      if (stat.isDirectory()) {
        let entries = [];
        try { entries = fs.readdirSync(linkPath); } catch { entries = ["__err__"]; }
        if (entries.length === 0) {
          fs.rmdirSync(linkPath);
          fs.symlinkSync(targetPath, linkPath, "junction");
          result.repairedJunctions.push(linkPath);
        }
      }
    }
  }

  const vmsTomlPath = path.join(wsmRoot, "runtime", "config", "reims-ctl", "vms.toml");
  if (fs.existsSync(vmsTomlPath)) {
    const readyInfo = readReadyMarker(path.join(wsmRoot, "runtime", "config", "runtime-ready.json"));
    const original = fs.readFileSync(vmsTomlPath, "utf8");
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    const lines = original.split(/\r?\n/);
    let sectionVmName = "";
    let changed = false;

    const updated = lines.map((line) => {
      const sectionMatch = line.match(/^\s*\[vms\.([^\]]+)\]\s*(?:#.*)?$/);
      if (sectionMatch) {
        sectionVmName = sectionMatch[1].trim().replace(/^['"]|['"]$/g, "");
        return line;
      }
      if (/^\s*\[\[/.test(line)) {
        sectionVmName = "";
        return line;
      }
      const nameMatch = line.match(/^\s*name\s*=\s*(?:'([^']*)'|"((?:[^"\\]|\\.)*)")\s*(?:#.*)?$/);
      if (nameMatch) {
        sectionVmName = nameMatch[1] !== undefined
          ? unquoteTomlValue("'", nameMatch[1]).trim()
          : unquoteTomlValue('"', nameMatch[2]).trim();
        return line;
      }
      const dirMatch = line.match(/^(\s*dir\s*=\s*)(?:'([^']*)'|"((?:[^"\\]|\\.)*)")(\s*(?:#.*)?)$/);
      if (!dirMatch) return line;
      const prefix = dirMatch[1];
      const quote = dirMatch[2] !== undefined ? "'" : '"';
      const rawVal = dirMatch[2] !== undefined ? dirMatch[2] : dirMatch[3];
      const suffix = dirMatch[4] || "";
      const parsedDir = unquoteTomlValue(quote, rawVal);
      if (!parsedDir || isPathInsideDir(parsedDir, canonicalRoot)) return line;

      const candidateNames = [
        path.basename(parsedDir.replace(/[\\/]+$/, "")),
        sectionVmName,
        readyInfo.vmName,
      ].filter(Boolean);

      for (const vmName of candidateNames) {
        const localDir = path.join(wsmRoot, "runtime", "reims-ctl", "vms", vmName);
        if (fs.existsSync(path.join(localDir, "vm.toml"))) {
          const scopedDir = path.join(canonicalRoot, "runtime", "reims-ctl", "vms", vmName);
          changed = true;
          return `${prefix}${quote}${escapeTomlValue(quote, scopedDir)}${quote}${suffix}`;
        }
      }
      return line;
    });

    if (changed) {
      fs.writeFileSync(vmsTomlPath, updated.join(eol), "utf8");
      result.rewroteVmsToml = true;
    }
  }

  return result;
}

function makeWsmInfo({ wsmPath = null, launcherPath = null, wsmRoot = null, source = "external" }) {
  if (!wsmPath && !launcherPath) return null;
  const resolvedRoot = wsmRoot || path.resolve(path.dirname(wsmPath || launcherPath), "..");
  const localWsmdPath = path.join(resolvedRoot, "bin", "wsmd.exe");
  const bundledWsmdPath = paths.findBundledMacOsEngineBin("wsmd.exe");
  const bundledWsmPath = paths.findBundledMacOsEngineBin("wsm.exe");
  const bundledLauncherPath = paths.findBundledMacOsEngineBin("wsmlaunch.exe");
  const bundledEngineUsed = Boolean(bundledWsmdPath);
  const wsmdPath = bundledWsmdPath || localWsmdPath;
  const wsmdExists = Boolean(bundledWsmdPath || fs.existsSync(localWsmdPath));
  const effectiveWsmPath = wsmPath || bundledWsmPath || null;
  const effectiveLauncherPath = launcherPath || bundledLauncherPath || null;
  const configuredStoragePath = readTrimmedFile(path.join(resolvedRoot, "runtime", "config", "storage-path.txt"));
  const readyMarker = path.join(resolvedRoot, "runtime", "config", "runtime-ready.json");
  const readyInfo = readReadyMarker(readyMarker);
  const readyMarkerExists = readyInfo.exists;
  const vmName = readyInfo.vmName || "wsm-default";

  let vmExists = fs.existsSync(path.join(resolvedRoot, "runtime", "reims-ctl", "vms", vmName, "vm.toml"));
  if (!vmExists && configuredStoragePath) {
    vmExists = fs.existsSync(path.join(configuredStoragePath, "vms", vmName, "vm.toml"));
  }
  if (!vmExists) {
    const vmsTomlPath = path.join(resolvedRoot, "runtime", "config", "reims-ctl", "vms.toml");
    if (fs.existsSync(vmsTomlPath)) {
      const dirs = parseVmsTomlDirs(readTrimmedFile(vmsTomlPath));
      vmExists = dirs.some((dir) => fs.existsSync(path.join(dir, "vm.toml")));
    }
  }

  const engineIncomplete = Boolean(!wsmdExists || !effectiveWsmPath || !effectiveLauncherPath);
  const runtimeMissingVm = Boolean(readyMarkerExists && !vmExists);
  const storagePath = configuredStoragePath || path.join(resolvedRoot, "runtime", "reims-ctl");

  return {
    wsmPath: effectiveWsmPath,
    launcherPath: effectiveLauncherPath,
    wsmdPath,
    wsmdExists,
    bundledEngineUsed,
    bundledWsmdPath: bundledWsmdPath || null,
    wsmRoot: resolvedRoot,
    source,
    engineIncomplete,
    readyMarkerExists,
    vmExists,
    runtimeMissingVm,
    storagePath,
    provisioned: Boolean(wsmdExists && readyMarkerExists && vmExists),
  };
}

function findOptionalWsm() {
  // Lookup priority: explicit env override, embedded portable engine, then standalone install.
  if (process.env.WSM_BIN || process.env.WSM_LAUNCH_BIN) {
    const dirs = [];
    const wsmCandidates = [];
    const launcherCandidates = [];
    if (process.env.WSM_BIN) {
      const raw = process.env.WSM_BIN;
      if (path.basename(raw).toLowerCase() === "wsmlaunch.exe") launcherCandidates.push(raw);
      else wsmCandidates.push(raw);
      dirs.push(path.dirname(raw));
    }
    if (process.env.WSM_LAUNCH_BIN) {
      launcherCandidates.push(process.env.WSM_LAUNCH_BIN);
      dirs.push(path.dirname(process.env.WSM_LAUNCH_BIN));
    }
    for (const dir of dirs) {
      wsmCandidates.push(path.join(dir, "wsm.exe"));
      launcherCandidates.push(path.join(dir, "wsmlaunch.exe"));
    }
    const wsmPath = wsmCandidates.find((c) => c && fs.existsSync(c)) || null;
    const launcherPath = launcherCandidates.find((c) => c && fs.existsSync(c)) || null;
    const found = makeWsmInfo({ wsmPath, launcherPath, source: "env" });
    if (found) return found;
  }

  const embeddedRoot = getEmbeddedRuntimeRoot();
  const embeddedBin = path.join(embeddedRoot, "bin");
  const embWsm = path.join(embeddedBin, "wsm.exe");
  const embLaunch = path.join(embeddedBin, "wsmlaunch.exe");
  const embReims = path.join(embeddedRoot, "cache", "cargo", "bin", "reims-ctl.exe");
  const bundledWsm = paths.findBundledMacOsEngineBin("wsm.exe");
  const bundledLaunch = paths.findBundledMacOsEngineBin("wsmlaunch.exe");
  const embInfo = makeWsmInfo({
    wsmPath: fs.existsSync(embWsm) ? embWsm : (fs.existsSync(embReims) ? bundledWsm : null),
    launcherPath: fs.existsSync(embLaunch) ? embLaunch : (fs.existsSync(embReims) ? bundledLaunch : null),
    wsmRoot: embeddedRoot,
    source: "embedded",
  });
  if (embInfo) return embInfo;

  if (process.env.CROSSMAC_IGNORE_EXTERNAL_WSM === "1") {
    return null;
  }
  const dirs = [];
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  dirs.push(path.join(localAppData, "Programs", "WSM", "bin"));
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (dir) dirs.push(dir);
  }
  const wsmCandidates = dirs.map((d) => path.join(d, "wsm.exe"));
  const launcherCandidates = dirs.map((d) => path.join(d, "wsmlaunch.exe"));
  const wsmPath = wsmCandidates.find((c) => c && fs.existsSync(c)) || null;
  const launcherPath = launcherCandidates.find((c) => c && fs.existsSync(c)) || null;
  return makeWsmInfo({ wsmPath, launcherPath, source: "external" });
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

async function listWsmApps(wsmPath, wsmInfo = null) {
  if (!wsmPath) return [];
  try {
    const { stdout } = await execFileAsync(wsmPath, ["apps"], {
      windowsHide: true,
      timeout: 3000,
      env: buildWsmEnv(wsmInfo),
    });
    return parseWsmAppsOutput(stdout);
  } catch {
    return [];
  }
}

async function isBundleRegisteredInWsm(wsmPath, bundleId, wsmInfo = null) {
  const targetId = String(bundleId || "").trim().toLowerCase();
  if (!wsmPath || !targetId) return false;
  const apps = await listWsmApps(wsmPath, wsmInfo);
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

async function probeWsmDoctor(wsmPath, wsmInfo = null) {
  if (!wsmPath) return null;
  let output = "";
  let ok = false;
  try {
    const res = await execFileAsync(wsmPath, ["doctor"], {
      windowsHide: true,
      timeout: 3500,
      env: buildWsmEnv(wsmInfo),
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

async function probeWsmHostReadiness(homeDir = os.homedir(), opts = {}) {
  const arch = opts.arch || process.arch;
  const isArm64 = arch === "arm64";
  const ramGb = opts.ramGb !== undefined ? opts.ramGb : Math.round((os.totalmem() / 1073741824) * 10) / 10;
  const runExec = opts.execFn || execFileAsync;

  let freeDiskGb = 0;
  if (opts.freeDiskGb !== undefined) {
    freeDiskGb = opts.freeDiskGb;
  } else {
    try {
      const targetDir = homeDir && fs.existsSync(homeDir) ? homeDir : os.homedir();
      const st = fs.statfsSync(targetDir);
      freeDiskGb = Math.round(((st.bavail * st.bsize) / 1073741824) * 10) / 10;
    } catch { /* keep 0 */ }
  }

  const sysRoot = process.env.SystemRoot || "C:\\Windows";
  const whpxDllPresent = opts.whpxDllPresent !== undefined
    ? Boolean(opts.whpxDllPresent)
    : fs.existsSync(path.join(sysRoot, "System32", "WinHvPlatform.dll"));
  const vulkanDllPresent = opts.vulkanDllPresent !== undefined
    ? Boolean(opts.vulkanDllPresent)
    : fs.existsSync(path.join(sysRoot, "System32", "vulkan-1.dll"));

  let hypervisorPresent = false;
  let virtualizationFirmware = null;
  let gpus = [];
  let vmcompute = "unknown";
  try {
    const ps = [
      "$ProgressPreference = 'SilentlyContinue'",
      "$cs = Get-CimInstance Win32_ComputerSystem",
      "$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1",
      "$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name })",
      "$hv = Get-Service vmcompute -ErrorAction SilentlyContinue",
      "[PSCustomObject]@{ hypervisorPresent = [bool]$cs.HypervisorPresent; virtualizationFirmware = if ($null -ne $cpu -and $null -ne $cpu.VirtualizationFirmwareEnabled) { [bool]$cpu.VirtualizationFirmwareEnabled } else { $null }; gpus = $gpus; vmcompute = if ($hv) { $hv.Status.ToString() } else { 'missing' } } | ConvertTo-Json -Compress",
    ].join("; ");
    const enc = Buffer.from(ps, "utf16le").toString("base64");
    const { stdout } = await runExec(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", enc],
      { windowsHide: true, timeout: 5000 }
    );
    const parsed = JSON.parse(String(stdout || "{}").trim());
    hypervisorPresent = Boolean(parsed.hypervisorPresent);
    if (typeof parsed.virtualizationFirmware === "boolean") {
      virtualizationFirmware = parsed.virtualizationFirmware;
    }
    if (Array.isArray(parsed.gpus)) {
      gpus = parsed.gpus.map((g) => String(g || "").trim()).filter(Boolean);
    } else if (typeof parsed.gpus === "string" && parsed.gpus.trim()) {
      gpus = [parsed.gpus.trim()];
    }
    vmcompute = String(parsed.vmcompute || "unknown");
  } catch { /* keep fallback values */ }

  const wsmInfo = opts.wsmInfo !== undefined ? opts.wsmInfo : findOptionalWsm();
  const doctor = opts.doctor !== undefined
    ? opts.doctor
    : (wsmInfo && wsmInfo.wsmPath ? await probeWsmDoctor(wsmInfo.wsmPath, wsmInfo) : null);
  const wsmApps = opts.wsmApps !== undefined
    ? opts.wsmApps
    : (wsmInfo && wsmInfo.wsmPath ? await listWsmApps(wsmInfo.wsmPath, wsmInfo) : []);

  let whpxStatus = "fail";
  let whpxDetail = "Windows Hypervisor Platform unavailable";
  if (doctor && typeof doctor.whpx === "boolean") {
    whpxStatus = doctor.whpx ? "ready" : "fail";
    whpxDetail = doctor.whpx
      ? "Verified by hardware check"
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

  let whpxRawDetail = "";
  let whpxReason = "ready";
  if (whpxStatus !== "ready") {
    if (isArm64) {
      whpxReason = "arm64";
    } else {
      whpxRawDetail = (doctor && typeof doctor.whpx === "boolean" && doctor.whpxError)
        ? doctor.whpxError
        : whpxDetail;
      if (virtualizationFirmware === false && !hypervisorPresent) {
        whpxReason = "bios-disabled";
        whpxDetail = "Virtualization (VT-x / AMD-V) is off in BIOS/UEFI";
      } else {
        whpxReason = "feature-disabled";
        whpxDetail = "Windows Hypervisor Platform is turned off (1-click fix below)";
      }
    }
  }
  const whpxActionNeeded = Boolean(!isArm64 && whpxStatus !== "ready");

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

  const wsmRoot = wsmInfo?.wsmRoot
    || doctor?.wsmRoot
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
    whpxRawDetail,
    whpxReason,
    whpxActionNeeded,
    vulkanStatus,
    vulkanDetail,
    gpus,
    wsm: {
      available: Boolean(wsmInfo),
      source: wsmInfo?.source || null,
      provisioned: Boolean(wsmInfo?.provisioned),
      wsmdExists: Boolean(wsmInfo?.wsmdExists),
      bundledEngineUsed: Boolean(wsmInfo?.bundledEngineUsed),
      engineIncomplete: Boolean(wsmInfo?.engineIncomplete),
      runtimeMissingVm: Boolean(wsmInfo?.runtimeMissingVm),
      vmExists: Boolean(wsmInfo?.vmExists),
      storagePath: wsmInfo?.storagePath || null,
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
          reject(new Error("Too many redirects while contacting macOS engine release server."));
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
      "User-Agent": CROSSMAC_USER_AGENT,
      "Accept": "application/vnd.github+json",
    },
    timeoutMs: 15000,
    allowTestOrigin,
  });
  const data = JSON.parse(text);
  const assets = Array.isArray(data?.assets) ? data.assets : [];
  const portableZip = assets.find((a) => a && typeof a.name === "string" && /^WSM-.*-win64\.zip$/i.test(a.name));
  const installer = assets.find((a) => a && typeof a.name === "string" && /^WSM-Setup-.*\.exe$/i.test(a.name));
  if (!portableZip?.browser_download_url && !installer?.browser_download_url) {
    throw new Error("Could not find portable macOS engine archive in the latest release.");
  }

  const findSha = (asset) => {
    if (!asset?.name) return null;
    const match = assets.find(
      (a) => a && typeof a.name === "string" && a.name.toLowerCase() === `${asset.name.toLowerCase()}.sha256`
    );
    return match?.browser_download_url ? String(match.browser_download_url) : null;
  };

  const portableZipUrl = portableZip?.browser_download_url ? String(portableZip.browser_download_url) : null;
  const portableSha256Url = findSha(portableZip);
  const installerUrl = installer?.browser_download_url ? String(installer.browser_download_url) : null;
  const sha256Url = findSha(installer);

  if (!allowTestOrigin) {
    for (const u of [portableZipUrl, portableSha256Url, installerUrl, sha256Url]) {
      if (u && !u.startsWith(WSM_DOWNLOAD_PREFIX)) {
        throw new Error("Refusing macOS engine asset URL outside official GitHub Releases.");
      }
    }
  }

  const tag = String(data.tag_name || "").trim();
  const version = tag.replace(/^v/i, "")
    || (portableZip?.name || installer?.name || "").replace(/^WSM-(?:Setup-)?|(?:-win64\.zip|\.exe)$/gi, "");
  return {
    tag,
    version,
    releaseUrl: String(data.html_url || UPSTREAM_LINKS.wsm),
    portableZipName: portableZip?.name ? path.basename(portableZip.name) : null,
    portableZipUrl,
    portableZipSize: Number(portableZip?.size || 0),
    portableSha256Url,
    installerName: installer?.name ? path.basename(installer.name) : null,
    installerUrl,
    installerSize: Number(installer?.size || 0),
    sha256Url,
  };
}

const RETRYABLE_RENAME_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

async function renameDirWithRetry(src, dst, { attempts = 8, baseDelayMs = 250, renameFn = fs.renameSync, sleepFn = null } = {}) {
  const maxAttempts = Math.max(1, Number(attempts) || 1);
  const wait = sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));
  let lastErr = null;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      renameFn(src, dst);
      return;
    } catch (err) {
      lastErr = err;
      const code = err?.code || "";
      if (!RETRYABLE_RENAME_CODES.has(code)) {
        throw err;
      }
      if (i < maxAttempts - 1) {
        const delay = Math.max(0, baseDelayMs * (i + 1));
        if (delay > 0) await wait(delay);
      }
    }
  }
  const wrapped = new Error(
    "Could not update the built-in engine because a file inside macos-runtime is still in use. Close any running macOS apps or folders inside macos-runtime and try again."
  );
  wrapped.code = lastErr?.code || "EPERM";
  wrapped.cause = lastErr;
  throw wrapped;
}

function copyUserStateEntry(src, dst) {
  let stat;
  try {
    stat = fs.lstatSync(src);
  } catch {
    return;
  }
  if (stat.isSymbolicLink()) {
    const target = fs.readlinkSync(src);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    safeRemoveDirPreservingJunctionTargets(dst);
    fs.symlinkSync(target, dst, "junction");
  } else if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      copyUserStateEntry(path.join(src, name), path.join(dst, name));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function cleanupStaleEngineSiblings(destRoot, skipPaths = new Set()) {
  try {
    const parent = path.dirname(destRoot);
    const base = path.basename(destRoot);
    if (!fs.existsSync(parent)) return;
    for (const entry of fs.readdirSync(parent)) {
      if (entry.startsWith(`${base}.staging-`) || entry.startsWith(`${base}.prev-`)) {
        const full = path.join(parent, entry);
        if (skipPaths.has(path.resolve(full))) continue;
        try { safeRemoveDirPreservingJunctionTargets(full); } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
}

function overlayBundledEngineAssets(targetRoot) {
  const binDir = path.join(targetRoot, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  for (const exe of ["wsmd.exe", "wsm.exe", "wsmlaunch.exe"]) {
    const src = paths.findBundledMacOsEngineBin(exe);
    if (!src) continue;
    try {
      fs.copyFileSync(src, path.join(binDir, exe));
    } catch { /* bundled engine can still run directly from resources/tools/macos-engine */ }
  }
  const guestSrc = paths.findBundledGuestScriptsDir();
  if (guestSrc) {
    try {
      const guestDst = path.join(targetRoot, "src", "wsm-guest");
      fs.mkdirSync(path.dirname(guestDst), { recursive: true });
      fs.cpSync(guestSrc, guestDst, { recursive: true, force: true });
    } catch { /* ignore read-only copy errors */ }
  }
}

async function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex").toLowerCase()));
  });
}

function normalizeRelPosix(relPath) {
  return String(relPath || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase();
}

function shouldSkipRelPath(relPosix, skipSet) {
  if (!relPosix) return false;
  for (const prefix of skipSet) {
    if (relPosix === prefix || relPosix.startsWith(`${prefix}/`)) return true;
  }
  return false;
}

async function copyFileWithRetry(src, dst, { attempts = 4, baseDelayMs = 120 } = {}) {
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      return;
    } catch (err) {
      lastErr = err;
      const code = err?.code || "";
      if (!RETRYABLE_RENAME_CODES.has(code) || i >= attempts - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, baseDelayMs * (i + 1)));
    }
  }
  throw lastErr;
}

async function syncExtractedEngineInPlace(extractedRoot, destRoot, {
  skipRelPaths = [],
  allowSkipWsmd = false,
} = {}) {
  const skipSet = new Set(skipRelPaths.map(normalizeRelPosix).filter(Boolean));
  const copied = [];
  const skipped = [];

  const walk = async (srcDir, relBase) => {
    const entries = fs.readdirSync(srcDir, { withFileTypes: true });
    for (const entry of entries) {
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      const relNorm = normalizeRelPosix(rel);
      if (shouldSkipRelPath(relNorm, skipSet)) {
        skipped.push(relNorm);
        continue;
      }
      const srcPath = path.join(srcDir, entry.name);
      const dstPath = path.join(destRoot, entry.name);
      const dstWithRel = path.join(destRoot, ...rel.split("/"));

      let dstStat = null;
      try {
        dstStat = fs.lstatSync(dstWithRel);
      } catch (err) {
        if (!err || err.code !== "ENOENT") throw err;
      }
      if (dstStat && dstStat.isSymbolicLink()) {
        skipped.push(relNorm);
        continue;
      }

      if (entry.isDirectory()) {
        fs.mkdirSync(dstWithRel, { recursive: true });
        await walk(srcPath, rel);
      } else if (entry.isFile()) {
        try {
          await copyFileWithRetry(srcPath, dstWithRel);
          copied.push(relNorm);
        } catch (err) {
          const code = err?.code || "";
          if (allowSkipWsmd && relNorm === "bin/wsmd.exe" && (code === "EPERM" || code === "EACCES")) {
            skipped.push(relNorm);
            continue;
          }
          if (RETRYABLE_RENAME_CODES.has(code)) {
            skipped.push(relNorm);
            continue;
          }
          throw err;
        }
      }
      void dstPath;
    }
  };

  fs.mkdirSync(destRoot, { recursive: true });
  await walk(extractedRoot, "");
  return { copiedCount: copied.length, skipped };
}

async function installBuiltInMacOsEngine({
  destRoot = getEmbeddedRuntimeRoot(),
  sevenZipPath = null,
  onProgress = () => {},
  releaseMeta = null,
  allowTestOrigin = false,
  renameFn = fs.renameSync,
} = {}) {
  const meta = releaseMeta || await fetchLatestWsmRelease({ allowTestOrigin });
  if (!meta.portableZipUrl || !meta.portableZipName) {
    throw new Error("Latest release does not include a portable win64 macOS engine archive.");
  }
  if (!allowTestOrigin && !String(meta.portableZipUrl).startsWith(WSM_DOWNLOAD_PREFIX)) {
    throw new Error("Refusing portable engine URL outside official GitHub Releases.");
  }

  const sevenZip = sevenZipPath || paths.find7z();
  if (!sevenZip || !fs.existsSync(sevenZip)) {
    throw new Error("Bundled 7-Zip extractor was not found.");
  }

  const downloadsDir = path.join(paths.getHome(), "downloads");
  fs.mkdirSync(downloadsDir, { recursive: true });
  const zipName = path.basename(String(meta.portableZipName));
  const zipPath = path.join(downloadsDir, zipName);
  const zipPartPath = `${zipPath}.part`;
  const stagingDir = `${destRoot}.staging-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const prevDir = `${destRoot}.prev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  let movedOld = false;
  let swapSucceeded = false;
  let inPlaceFallback = false;
  let reusedDownload = false;

  try {
    let expectedSha256 = null;
    if (meta.portableSha256Url) {
      if (!allowTestOrigin && !String(meta.portableSha256Url).startsWith(WSM_DOWNLOAD_PREFIX)) {
        throw new Error("Refusing portable engine checksum URL outside official GitHub Releases.");
      }
      const shaText = await readResponseText(meta.portableSha256Url, {
        headers: { "User-Agent": CROSSMAC_USER_AGENT },
        timeoutMs: 15000,
        allowTestOrigin,
      });
      const m = shaText.match(/[a-f0-9]{64}/i);
      if (m) expectedSha256 = m[0].toLowerCase();
    }

    let sha256 = null;
    let receivedBytes = 0;
    let totalBytes = Number(meta.portableZipSize || 0);

    if (expectedSha256 && fs.existsSync(zipPath)) {
      try {
        const cachedSha = await computeFileSha256(zipPath);
        if (cachedSha === expectedSha256) {
          sha256 = cachedSha;
          receivedBytes = fs.statSync(zipPath).size;
          totalBytes = totalBytes || receivedBytes;
          reusedDownload = true;
          onProgress({
            phase: "verifying",
            percent: 76,
            receivedBytes,
            totalBytes,
            version: meta.version,
          });
        }
      } catch { /* fall through to fresh download */ }
    }

    if (!reusedDownload) {
      const res = await httpRequestWithRedirects(meta.portableZipUrl, {
        headers: { "User-Agent": CROSSMAC_USER_AGENT },
        timeoutMs: 120000,
        allowTestOrigin,
      });
      totalBytes = Number(res.headers["content-length"] || meta.portableZipSize || 0);
      const hash = crypto.createHash("sha256");
      receivedBytes = 0;
      let lastEmitAt = 0;
      let lastPercent = -1;

      await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(zipPartPath);
        const fail = (err) => {
          try { out.destroy(); } catch { /* ignore */ }
          reject(err);
        };
        res.on("data", (chunk) => {
          receivedBytes += chunk.length;
          hash.update(chunk);
          const now = Date.now();
          const percent = totalBytes > 0 ? Math.min(75, Math.round((receivedBytes / totalBytes) * 75)) : 0;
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

      sha256 = hash.digest("hex").toLowerCase();
      onProgress({ phase: "verifying", percent: 76, receivedBytes, totalBytes: totalBytes || receivedBytes, version: meta.version });
      if (expectedSha256 && sha256 !== expectedSha256) {
        throw new Error("SHA-256 verification failed for portable macOS engine archive.");
      }

      if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
      fs.renameSync(zipPartPath, zipPath);
    }

    onProgress({ phase: "extracting", percent: 78, receivedBytes, totalBytes: totalBytes || receivedBytes, version: meta.version });
    fs.mkdirSync(stagingDir, { recursive: true });
    await execFileAsync(sevenZip, ["x", "-y", `-o${stagingDir}`, zipPath], {
      windowsHide: true,
      timeout: 240000,
    });

    let extractedRoot = stagingDir;
    if (!fs.existsSync(path.join(extractedRoot, "bin", "wsmd.exe"))) {
      const dirs = fs.readdirSync(stagingDir, { withFileTypes: true }).filter((d) => d.isDirectory());
      const nested = dirs.find((d) => fs.existsSync(path.join(stagingDir, d.name, "bin", "wsmd.exe")));
      if (nested) {
        extractedRoot = path.join(stagingDir, nested.name);
      }
    }

    const bundledWsmd = paths.findBundledMacOsEngineBin("wsmd.exe");
    for (const reqExe of ["wsmd.exe", "wsm.exe", "wsmlaunch.exe"]) {
      if (reqExe === "wsmd.exe" && bundledWsmd) continue;
      if (!fs.existsSync(path.join(extractedRoot, "bin", reqExe))) {
        throw new Error(
          `Extracted macOS engine is missing bin/${reqExe}. Your antivirus may have blocked or quarantined it. Add ${destRoot} to your antivirus exclusions and retry.`
        );
      }
    }
    overlayBundledEngineAssets(extractedRoot);

    // Preserve user VM state and registered apps when updating in place.
    const preserveRel = [
      path.join("runtime", "config"),
      path.join("runtime", "apps"),
      path.join("runtime", "reims-ctl", "vms"),
      path.join("runtime", "reims-ctl", "installers"),
      path.join("cache", "tmp"),
      path.join("cache", "reims-util"),
    ];
    if (fs.existsSync(destRoot)) {
      onProgress({
        phase: "stopping",
        percent: 84,
        receivedBytes,
        totalBytes: totalBytes || receivedBytes,
        version: meta.version,
      });
      await wsmDaemon.stopRuntimeProcessesInDir(destRoot);

      for (const rel of preserveRel) {
        copyUserStateEntry(path.join(destRoot, rel), path.join(extractedRoot, rel));
      }
      reconcileWsmRuntimeStorage(extractedRoot, { targetRoot: destRoot });
      try {
        await renameDirWithRetry(destRoot, prevDir, { renameFn });
        movedOld = true;
      } catch (renameErr) {
        if (!RETRYABLE_RENAME_CODES.has(renameErr?.code || "")) {
          throw renameErr;
        }
        onProgress({
          phase: "extracting",
          percent: 90,
          receivedBytes,
          totalBytes: totalBytes || receivedBytes,
          version: meta.version,
        });
        await syncExtractedEngineInPlace(extractedRoot, destRoot, {
          skipRelPaths: [...preserveRel, "logs"],
          allowSkipWsmd: Boolean(bundledWsmd),
        });
        reconcileWsmRuntimeStorage(destRoot, { targetRoot: destRoot });
        inPlaceFallback = true;
        swapSucceeded = true;
      }
    }

    if (!inPlaceFallback) {
      fs.mkdirSync(path.dirname(destRoot), { recursive: true });
      await renameDirWithRetry(extractedRoot, destRoot, { renameFn });
      swapSucceeded = true;
    }

    for (const reqExe of ["wsmd.exe", "wsm.exe", "wsmlaunch.exe"]) {
      if (reqExe === "wsmd.exe" && bundledWsmd) continue;
      if (!fs.existsSync(path.join(destRoot, "bin", reqExe))) {
        throw new Error(
          `Installed macOS engine is missing bin/${reqExe} after swap. Your antivirus may have blocked or quarantined it. Add ${destRoot} to your antivirus exclusions and retry.`
        );
      }
    }

    if (movedOld) {
      try { safeRemoveDirPreservingJunctionTargets(prevDir); } catch { /* ignore */ }
    }
    try { safeRemoveDirPreservingJunctionTargets(stagingDir); } catch { /* ignore */ }
    try { if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath); } catch { /* ignore */ }

    onProgress({ phase: "ready", percent: 100, receivedBytes, totalBytes: totalBytes || receivedBytes, version: meta.version });
    return {
      ok: true,
      version: meta.version,
      runtimeRoot: destRoot,
      sha256,
      verifiedSha256: Boolean(expectedSha256),
      sizeBytes: receivedBytes,
      source: "embedded",
      inPlaceFallback,
      reusedDownload,
    };
  } catch (err) {
    if (movedOld && fs.existsSync(prevDir)) {
      if (swapSucceeded && fs.existsSync(destRoot)) {
        try { safeRemoveDirPreservingJunctionTargets(destRoot); } catch { /* ignore */ }
      }
      if (!fs.existsSync(destRoot)) {
        try { fs.renameSync(prevDir, destRoot); } catch { /* ignore restore */ }
      }
    }
    try { if (fs.existsSync(zipPartPath)) fs.unlinkSync(zipPartPath); } catch { /* ignore */ }
    throw err;
  } finally {
    const skip = new Set();
    if (movedOld && !fs.existsSync(destRoot) && fs.existsSync(prevDir)) {
      skip.add(path.resolve(prevDir));
    }
    cleanupStaleEngineSiblings(destRoot, skip);
  }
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
    throw new Error("Refusing macOS engine installer URL outside official GitHub Releases.");
  }

  let expectedSha256 = null;
  if (meta.sha256Url) {
    if (!allowTestOrigin && !String(meta.sha256Url).startsWith(WSM_DOWNLOAD_PREFIX)) {
      throw new Error("Refusing macOS engine checksum URL outside official GitHub Releases.");
    }
    const shaText = await readResponseText(meta.sha256Url, {
      headers: { "User-Agent": CROSSMAC_USER_AGENT },
      timeoutMs: 15000,
      allowTestOrigin,
    });
    const m = shaText.match(/[a-f0-9]{64}/i);
    if (m) expectedSha256 = m[0].toLowerCase();
  }

  let res;
  try {
    res = await httpRequestWithRedirects(meta.installerUrl, {
      headers: { "User-Agent": CROSSMAC_USER_AGENT },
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
      throw new Error("SHA-256 verification failed for macOS engine installer.");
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
  throw new Error("No usable macOS engine executable or target path available.");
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
  const doctor = wsmInfo && wsmInfo.wsmPath ? await probeWsmDoctor(wsmInfo.wsmPath, wsmInfo) : null;
  const wsm = {
    available: Boolean(wsmInfo),
    source: wsmInfo?.source || null,
    provisioned: Boolean(wsmInfo?.provisioned),
    wsmdExists: Boolean(wsmInfo?.wsmdExists),
    bundledEngineUsed: Boolean(wsmInfo?.bundledEngineUsed),
    engineIncomplete: Boolean(wsmInfo?.engineIncomplete),
    runtimeMissingVm: Boolean(wsmInfo?.runtimeMissingVm),
    vmExists: Boolean(wsmInfo?.vmExists),
    storagePath: wsmInfo?.storagePath || null,
    label: "Built-in macOS Engine",
    path: wsmInfo ? (wsmInfo.launcherPath || wsmInfo.wsmPath) : null,
    wsmPath: wsmInfo ? wsmInfo.wsmPath : null,
    launcherPath: wsmInfo ? wsmInfo.launcherPath : null,
    wsmRoot: wsmInfo?.wsmRoot || null,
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

let activeOptionalRunner = null;

function terminateProcessTree(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  const pid = proc.pid;
  if (process.platform === "win32" && Number.isInteger(pid) && pid > 0) {
    try {
      const killer = spawn("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
      killer.on("error", () => {
        try { proc.kill("SIGKILL"); } catch { /* ignore */ }
      });
      killer.unref();
    } catch {
      try { proc.kill("SIGKILL"); } catch { /* ignore */ }
    }
  } else {
    try { proc.kill("SIGKILL"); } catch { /* ignore */ }
  }
}

function cancelOptionalRunner() {
  if (!activeOptionalRunner) {
    return { ok: true, canceled: false };
  }
  const active = activeOptionalRunner;
  if (active.canceled) {
    return { ok: true, canceled: true };
  }
  active.canceled = true;
  try {
    active.cancelFn();
  } catch { /* ignore */ }
  return { ok: true, canceled: true };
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

  const active = {
    proc: null,
    runner: "",
    canceled: false,
    cancelFn: () => {
      active.canceled = true;
    },
  };
  activeOptionalRunner = active;

  try {
    const detected = await detectOptionalRunners(cfg);
    if (active.canceled) {
      return { ok: false, canceled: true, error: "Canceled by user.", runner: active.runner || "Optional runner" };
    }
    if (!detected.resolved) {
      throw new Error("No configured optional runner is available on this computer.");
    }

    let exe;
    let args;
    const runnerId = detected.resolved.id;
    const runnerLabel = detected.resolved.label;
    active.runner = runnerLabel;

    if (runnerId === "custom") {
      if (!targetExists) {
        throw new Error(`Target file not found: ${absTarget || "(empty)"}`);
      }
      const inv = buildCustomInvocation(cfg.customCommand, absTarget);
      exe = inv.exe;
      args = inv.args;
    } else if (runnerId === "wsm") {
      if (!detected.wsm.wsmdExists || detected.wsm.engineIncomplete) {
        return {
          ok: false,
          code: 1,
          runner: runnerLabel,
          needsEngineRepair: true,
          error: "Built-in macOS Engine files are incomplete (runtime service missing). Open Settings and click Repair Built-in Engine.",
        };
      }
      if (!detected.wsm.provisioned) {
        return {
          ok: false,
          code: 1,
          runner: runnerLabel,
          needsProvisioning: true,
          error: detected.wsm.runtimeMissingVm
            ? `No macOS VM disk was found in ${detected.wsm.storagePath}. Open Settings to attach an existing runtime or provision macOS.`
            : "macOS runtime is not provisioned yet. Open Settings or click a Built-in macOS System App to finish setup.",
        };
      }

      const daemonBaseUrl = extraOpts?.daemonBaseUrl || wsmDaemon.DEFAULT_WSMD_BASE;
      try {
        reconcileWsmRuntimeStorage(detected.wsm.wsmRoot);
      } catch { /* best-effort storage reconciliation */ }

      try {
        await wsmDaemon.ensureWsmdRunning(detected.wsm, { baseUrl: daemonBaseUrl });
      } catch (err) {
        return {
          ok: false,
          code: 1,
          runner: runnerLabel,
          daemon: true,
          error: err?.message || "macOS runtime service failed to start.",
        };
      }
      if (active.canceled) {
        return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
      }

      const prov = await wsmDaemon.getProvisionStatus({ baseUrl: daemonBaseUrl }).catch(() => null);
      if (active.canceled) {
        return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
      }
      if (prov && prov.vm_exists === false) {
        return {
          ok: false,
          code: 1,
          runner: runnerLabel,
          daemon: true,
          needsProvisioning: true,
          error: `No macOS VM was found in ${detected.wsm.storagePath}. Open Settings to attach an existing runtime or provision macOS.`,
        };
      }

      let daemonApps = null;
      try {
        const appsRes = await wsmDaemon.requestWsmd("GET", "/api/apps", null, {
          baseUrl: daemonBaseUrl,
          timeoutMs: 3000,
        });
        if (appsRes.ok && appsRes.data) {
          daemonApps = parseWsmAppsOutput(JSON.stringify(appsRes.data));
        }
      } catch { /* fall back to CLI app check below */ }
      if (active.canceled) {
        return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
      }

      let registeredInWsm = false;
      if (bundleId) {
        if (Array.isArray(daemonApps)) {
          const targetLower = bundleId.toLowerCase();
          registeredInWsm = daemonApps.some((entry) => String(entry.id || "").trim().toLowerCase() === targetLower);
        } else if (detected.wsm.wsmPath) {
          registeredInWsm = await isBundleRegisteredInWsm(detected.wsm.wsmPath, bundleId, detected.wsm);
        }
      }
      if (active.canceled) {
        return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
      }
      if (!targetExists && !registeredInWsm) {
        throw new Error(`Target file not found: ${absTarget || "(empty)"}`);
      }
      if (registeredInWsm && bundleId) {
        try {
          const dres = await wsmDaemon.launchAppViaWsmd(bundleId, {
            baseUrl: daemonBaseUrl,
            wsmInfo: detected.wsm,
          });
          if (active.canceled) {
            return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
          }
          const rtState = String(dres.runtimeState || "").toLowerCase();
          const vmReadyNow = !rtState || rtState === "ready" || rtState === "running";
          if ((!dres.ok || dres.dispatched === false) && vmReadyNow) {
            const checkRes = await wsmDaemon.checkAppViaWsmd(bundleId, {
              baseUrl: daemonBaseUrl,
            }).catch(() => null);
            if (active.canceled) {
              return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
            }
            if (checkRes && (checkRes.reason === "missing" || checkRes.reason === "damaged")) {
              if (targetExists) {
                onLog(`[macOS engine] ${bundleId} is not installed inside macOS yet; installing ${path.basename(absTarget)}...\n`);
                registeredInWsm = false;
              } else {
                return {
                  ok: false,
                  code: 1,
                  runner: runnerLabel,
                  daemon: true,
                  appMissingInGuest: true,
                  reason: checkRes.reason,
                  error: checkRes.message || "This app is not installed inside the current macOS VM yet. Drop its .dmg into CrossMac to reinstall it.",
                };
              }
            } else if (checkRes && (checkRes.reason === "arm64" || checkRes.reason === "needs-macos" || checkRes.reason === "crashed")) {
              return {
                ok: false,
                code: 1,
                runner: runnerLabel,
                daemon: true,
                reason: checkRes.reason,
                error: checkRes.message || dres.error || "Failed to launch macOS app.",
              };
            }
          }
          if (registeredInWsm) {
            if (dres.ok) {
              onLog(`[macOS engine] Launched ${bundleId}${dres.runtimeState ? ` (${dres.runtimeState})` : ""}\n`);
              if (dres.hint) onLog(`[macOS engine] ${dres.hint}\n`);
            }
            return {
              ok: Boolean(dres.ok),
              code: dres.ok ? 0 : 1,
              runner: runnerLabel,
              daemon: true,
              dispatched: Boolean(dres.dispatched),
              hint: dres.hint || "",
              ...(dres.ok ? {} : { error: dres.error || "Failed to launch macOS app." }),
            };
          }
        } catch (err) {
          if (active.canceled) {
            return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
          }
          return {
            ok: false,
            code: 1,
            runner: runnerLabel,
            daemon: true,
            error: err?.message || "Failed to launch macOS app.",
          };
        }
      }
      if (!registeredInWsm && targetExists) {
        try {
          onLog(`[macOS engine] Installing ${path.basename(absTarget)} via runtime service\n`);
          const ires = await wsmDaemon.installAppViaWsmd(absTarget, {
            baseUrl: daemonBaseUrl,
            wsmInfo: detected.wsm,
            onLog,
            timeoutMs: extraOpts?.installTimeoutMs || 180000,
            pollIntervalMs: extraOpts?.pollIntervalMs || 500,
            isCanceled: () => active.canceled,
          });
          if (active.canceled || ires.canceled) {
            return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
          }
          return {
            ok: Boolean(ires.ok),
            code: ires.ok ? 0 : 1,
            runner: runnerLabel,
            daemon: true,
            ...(ires.canceled ? { canceled: true } : {}),
            ...(ires.apps ? { apps: ires.apps } : {}),
            ...(ires.ok ? {} : { error: ires.error || "macOS app install failed." }),
          };
        } catch (err) {
          if (active.canceled) {
            return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
          }
          return {
            ok: false,
            code: 1,
            runner: runnerLabel,
            daemon: true,
            error: err?.message || "macOS app install failed.",
          };
        }
      }
      return {
        ok: false,
        code: 1,
        runner: runnerLabel,
        daemon: true,
        error: "No registered bundle ID or package file was available to launch.",
      };
    } else if (runnerId === "wsl-darling") {
      if (!targetExists) {
        throw new Error(`Target file not found: ${absTarget || "(empty)"}`);
      }
      exe = detected.wslDarling.wslPath;
      const { stdout } = await execFileAsync(exe, ["--", "wslpath", "-a", absTarget], {
        windowsHide: true,
        timeout: 5000,
      });
      if (active.canceled) {
        return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
      }
      const linuxPath = stdout.trim().split(/\r?\n/)[0];
      if (!linuxPath) {
        throw new Error("Could not convert Windows path for WSL2 / Darling.");
      }
      args = ["--", "darling", "shell", linuxPath];
    } else {
      throw new Error(`Unsupported optional runner: ${runnerId}`);
    }

    if (active.canceled) {
      return { ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel };
    }

    const configuredTimeout = Number(extraOpts?.launchTimeoutMs);
    const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
      ? configuredTimeout
      : (runnerId === "wsm" ? 45000 : 0);

    return await new Promise((resolve) => {
      let settled = false;
      let timer = null;
      let proc = null;

      const cleanupStreams = () => {
        if (!proc) return;
        try { proc.stdout?.removeAllListeners("data"); proc.stdout?.destroy(); } catch { /* ignore */ }
        try { proc.stderr?.removeAllListeners("data"); proc.stderr?.destroy(); } catch { /* ignore */ }
      };

      const done = (payload) => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        cleanupStreams();
        resolve(payload);
      };

      active.cancelFn = () => {
        terminateProcessTree(proc);
        cleanupStreams();
        done({ ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel });
      };

      try {
        proc = spawn(exe, args, {
          windowsHide: false,
          stdio: ["ignore", "pipe", "pipe"],
          shell: false,
          env: runnerId === "wsm" ? buildWsmEnv(detected.wsm) : process.env,
        });
        active.proc = proc;
      } catch (err) {
        done({ ok: false, error: err.message, runner: runnerLabel });
        return;
      }

      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          terminateProcessTree(proc);
          done({
            ok: false,
            code: 1,
            timedOut: true,
            error: `Timed out waiting for ${runnerLabel} to finish.`,
            runner: runnerLabel,
          });
        }, timeoutMs);
        if (typeof timer.unref === "function") timer.unref();
      }

      if (proc.stdout) proc.stdout.on("data", (chunk) => onLog(chunk.toString("utf8")));
      if (proc.stderr) proc.stderr.on("data", (chunk) => onLog(chunk.toString("utf8")));
      proc.on("error", (err) => done({ ok: false, error: err.message, runner: runnerLabel }));
      proc.on("exit", (code) => {
        if (active.canceled) {
          done({ ok: false, canceled: true, error: "Canceled by user.", runner: runnerLabel });
        } else {
          done({ ok: code === 0, code, runner: runnerLabel });
        }
      });
    });
  } finally {
    if (activeOptionalRunner === active) {
      activeOptionalRunner = null;
    }
  }
}

function getSystemAppsCatalog() {
  const wsmInfo = findOptionalWsm();
  const engineInstalled = Boolean(wsmInfo);
  const engineSource = wsmInfo?.source || null;
  const provisioned = Boolean(wsmInfo?.provisioned);
  const iconsDir = provisioned && wsmInfo?.wsmRoot
    ? path.join(wsmInfo.wsmRoot, "runtime", "apps", "icons")
    : null;

  const apps = BUILTIN_MACOS_SYSTEM_APPS.map((app) => {
    let iconDataUrl = null;
    if (iconsDir) {
      const iconPath = path.join(iconsDir, `${app.id}.png`);
      if (fs.existsSync(iconPath)) {
        try {
          const buf = fs.readFileSync(iconPath);
          if (buf.length > 0) {
            iconDataUrl = `data:image/png;base64,${buf.toString("base64")}`;
          }
        } catch { /* ignore unreadable icon */ }
      }
    }
    return {
      id: app.id,
      name: app.name,
      category: app.category,
      description: app.description,
      iconKey: app.iconKey,
      iconDataUrl,
    };
  });

  return {
    engineInstalled,
    engineSource,
    provisioned,
    wsmdExists: Boolean(wsmInfo?.wsmdExists),
    bundledEngineUsed: Boolean(wsmInfo?.bundledEngineUsed),
    engineIncomplete: Boolean(wsmInfo?.engineIncomplete),
    runtimeMissingVm: Boolean(wsmInfo?.runtimeMissingVm),
    vmExists: Boolean(wsmInfo?.vmExists),
    storagePath: wsmInfo?.storagePath || null,
    apps,
  };
}

async function launchSystemApp(bundleId, onLog = () => {}, extraOpts = {}) {
  const id = typeof bundleId === "string" ? bundleId.trim() : "";
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) {
    throw new Error("Invalid macOS application bundle identifier.");
  }

  const wsmInfo = findOptionalWsm();
  if (!wsmInfo) {
    throw new Error("Built-in macOS Engine is not installed yet.");
  }
  if (wsmInfo.engineIncomplete || !wsmInfo.wsmdExists) {
    throw new Error("Built-in macOS Engine files are incomplete (runtime service missing).");
  }
  if (!wsmInfo.provisioned) {
    throw new Error("macOS runtime is not provisioned yet.");
  }

  const runnerLabel = "Built-in macOS Engine";
  const daemonBaseUrl = extraOpts?.daemonBaseUrl || wsmDaemon.DEFAULT_WSMD_BASE;

  try {
    reconcileWsmRuntimeStorage(wsmInfo.wsmRoot);
  } catch { /* best-effort storage reconciliation */ }

  try {
    await wsmDaemon.ensureWsmdRunning(wsmInfo, { baseUrl: daemonBaseUrl });
  } catch (err) {
    return {
      ok: false,
      code: 1,
      bundleId: id,
      runner: runnerLabel,
      daemon: true,
      error: err?.message || "macOS runtime service failed to start.",
    };
  }

  const prov = await wsmDaemon.getProvisionStatus({ baseUrl: daemonBaseUrl }).catch(() => null);
  if (prov && prov.vm_exists === false) {
    return {
      ok: false,
      code: 1,
      bundleId: id,
      runner: runnerLabel,
      daemon: true,
      needsProvisioning: true,
      error: `No macOS VM was found in ${wsmInfo.storagePath}. Open Settings to attach an existing runtime or provision macOS.`,
    };
  }

  let registered = false;
  try {
    const appsRes = await wsmDaemon.requestWsmd("GET", "/api/apps", null, {
      baseUrl: daemonBaseUrl,
      timeoutMs: 3000,
    });
    if (appsRes.ok && appsRes.data) {
      const daemonApps = parseWsmAppsOutput(JSON.stringify(appsRes.data));
      const targetLower = id.toLowerCase();
      registered = daemonApps.some((entry) => String(entry.id || "").trim().toLowerCase() === targetLower);
    }
  } catch { /* proceed with builtin add check */ }

  if (!registered) {
    const builtin = BUILTIN_MACOS_SYSTEM_APPS.find((entry) => entry.id.toLowerCase() === id.toLowerCase());
    if (builtin && builtin.appPath) {
      try {
        const addRes = await wsmDaemon.addBuiltinAppViaWsmd(builtin.appPath, {
          baseUrl: daemonBaseUrl,
          wsmInfo,
          onLog,
          pollIntervalMs: extraOpts?.pollIntervalMs || 500,
          timeoutMs: extraOpts?.installTimeoutMs || 120000,
        });
        if (!addRes.ok) {
          return {
            ok: false,
            code: 1,
            bundleId: id,
            runner: runnerLabel,
            daemon: true,
            error: addRes.error || `Failed to register built-in app ${builtin.name}.`,
          };
        }
      } catch (err) {
        return {
          ok: false,
          code: 1,
          bundleId: id,
          runner: runnerLabel,
          daemon: true,
          error: err?.message || `Failed to register built-in app ${builtin.name}.`,
        };
      }
    }
  }

  try {
    const dres = await wsmDaemon.launchAppViaWsmd(id, { baseUrl: daemonBaseUrl, wsmInfo });
    if (dres.ok) {
      onLog(`[macOS engine] Launched ${id}${dres.runtimeState ? ` (${dres.runtimeState})` : ""}\n`);
      if (dres.hint) onLog(`[macOS engine] ${dres.hint}\n`);
      return {
        ok: true,
        code: 0,
        bundleId: id,
        runner: runnerLabel,
        daemon: true,
        ...(dres.hint ? { hint: dres.hint } : {}),
      };
    }
    return {
      ok: false,
      code: 1,
      bundleId: id,
      runner: runnerLabel,
      daemon: true,
      error: dres.error || "Failed to launch macOS app.",
    };
  } catch (err) {
    return {
      ok: false,
      code: 1,
      bundleId: id,
      runner: runnerLabel,
      daemon: true,
      error: err?.message || "Failed to launch macOS app.",
    };
  }
}

module.exports = {
  CROSSMAC_USER_AGENT,
  UPSTREAM_LINKS,
  WSM_LATEST_RELEASE_API,
  DEFAULT_OPTIONAL_RUNNER,
  BUILTIN_MACOS_SYSTEM_APPS,
  normalizeOptionalRunner,
  tokenizeCommand,
  buildCustomInvocation,
  getEmbeddedRuntimeRoot,
  buildWsmEnv,
  makeWsmInfo,
  safeRemoveDirPreservingJunctionTargets,
  reconcileWsmRuntimeStorage,
  findOptionalWsm,
  parseWsmAppsOutput,
  listWsmApps,
  isBundleRegisteredInWsm,
  parseWsmDoctorOutput,
  probeWsmDoctor,
  probeWsmHostReadiness,
  fetchLatestWsmRelease,
  renameDirWithRetry,
  syncExtractedEngineInPlace,
  installBuiltInMacOsEngine,
  downloadOfficialWsmInstaller,
  buildWsmInvocation,
  detectWslDarling,
  detectOptionalRunners,
  launchOptionalRunner,
  cancelOptionalRunner,
  getSystemAppsCatalog,
  launchSystemApp,
};
