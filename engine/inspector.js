"use strict";

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { promisify } = require("node:util");

const { readAsarHeader, readAsarFile, listAsarFiles } = require("./asar");
const { extractBestPng } = require("./icns");
const paths = require("./paths");
const { parsePlist } = require("./plist");

const execFileAsync = promisify(execFile);

const APPLE_FRAMEWORKS = [
  "SwiftUI", "AppKit", "Cocoa", "Metal", "MetalKit", "MetalPerformanceShaders",
  "WebKit", "CoreGraphics", "CoreAudio", "AVFoundation", "UIKit", "SceneKit",
  "SpriteKit", "CoreML", "Vision", "Foundation", "Security", "QuartzCore",
];

function run7zStdout(sevenz, archivePath, innerPath, maxBuffer = 64 * 1024 * 1024) {
  return execFileAsync(sevenz, ["e", "-so", archivePath, innerPath], {
    encoding: "buffer",
    maxBuffer,
    windowsHide: true,
    timeout: 20000,
  }).then((r) => r.stdout).catch(() => null);
}

function parse7zListSlt(stdout) {
  const entries = [];
  let inEntries = false;
  let cur = null;
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "----------") {
      inEntries = true;
      cur = null;
      continue;
    }
    if (!inEntries) continue;
    if (!line) {
      if (cur && cur.path) entries.push(cur);
      cur = null;
      continue;
    }
    const eq = line.indexOf(" = ");
    if (eq === -1) continue;
    if (!cur) cur = {};
    const key = line.slice(0, eq);
    const val = line.slice(eq + 3);
    if (key === "Path") cur.path = val;
    else if (key === "Size") cur.size = Number(val) || 0;
    else if (key === "Folder") cur.isDir = val === "+";
    else if (key === "Attributes") cur.attrs = val;
  }
  if (cur && cur.path) entries.push(cur);
  return entries;
}

function walkAppDir(rootDir) {
  const entries = [];
  function walk(dir) {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, dirent.name);
      const rel = path.relative(rootDir, full);
      if (dirent.isDirectory()) {
        entries.push({ path: rel, size: 0, isDir: true });
        walk(full);
      } else if (dirent.isFile()) {
        let size = 0;
        try { size = fs.statSync(full).size; } catch { /* ignore */ }
        entries.push({ path: rel, size, isDir: false });
      }
    }
  }
  walk(rootDir);
  return entries;
}

function findPrimaryAppRoot(entries) {
  // Match "<prefix>/Foo.app/Contents/Info.plist" at shallowest depth (skip nested Helper.app bundles).
  const plistMatches = entries
    .filter((e) => !e.isDir && /[\\/]Contents[\\/]Info\.plist$/i.test(e.path) || /^Contents[\\/]Info\.plist$/i.test(e.path))
    .map((e) => {
      const idx = e.path.toLowerCase().lastIndexOf("contents");
      const appRoot = idx > 0 ? e.path.slice(0, idx - 1) : "";
      const depth = appRoot ? appRoot.split(/[\\/]/).length : 0;
      return { appRoot, plistPath: e.path, depth };
    })
    .filter((m) => !/helper.*\.app/i.test(m.appRoot))
    .sort((a, b) => a.depth - b.depth);

  return plistMatches[0] || null;
}

function analyzeMachO(buf) {
  const result = { isMachO: false, arch: [], frameworks: [] };
  if (!buf || buf.length < 16) return result;
  const magicBE = buf.readUInt32BE(0);
  const magicLE = buf.readUInt32LE(0);

  if (magicLE === 0xfeedfacf || magicBE === 0xfeedfacf) {
    result.isMachO = true;
    const cpu = magicLE === 0xfeedfacf ? buf.readUInt32LE(4) : buf.readUInt32BE(4);
    if (cpu === 0x0100000c) result.arch.push("arm64");
    else if (cpu === 0x01000007) result.arch.push("x86_64");
    else result.arch.push("64-bit");
  } else if (magicLE === 0xfeedface || magicBE === 0xfeedface) {
    result.isMachO = true;
    result.arch.push("32-bit");
  } else if (magicBE === 0xcafebabe && buf.length >= 8) {
    const nfat = buf.readUInt32BE(4);
    if (nfat >= 1 && nfat <= 8) {
      result.isMachO = true;
      for (let i = 0; i < nfat && 8 + (i + 1) * 20 <= buf.length; i++) {
        const cpu = buf.readUInt32BE(8 + i * 20);
        if (cpu === 0x0100000c) result.arch.push("arm64");
        else if (cpu === 0x01000007) result.arch.push("x86_64");
      }
      if (!result.arch.length) result.arch.push("universal");
    }
  }

  if (result.isMachO) {
    const scanText = buf.subarray(0, Math.min(buf.length, 2 * 1024 * 1024)).toString("latin1");
    for (const fw of APPLE_FRAMEWORKS) {
      if (scanText.includes(`${fw}.framework`)) {
        result.frameworks.push(fw);
      }
    }
  }
  return result;
}

function normJoin(appRoot, rel) {
  const parts = rel.split(/[\\/]/).filter(Boolean);
  return appRoot ? [appRoot, ...parts].join("\\") : parts.join("\\");
}

function findEntryCaseInsensitive(entries, targetNorm) {
  const want = targetNorm.replace(/\//g, "\\").toLowerCase();
  return entries.find((e) => !e.isDir && e.path.replace(/\//g, "\\").toLowerCase() === want) || null;
}

function toDataUrl(pngBuf) {
  if (!pngBuf) return null;
  return `data:image/png;base64,${pngBuf.toString("base64")}`;
}

async function inspectMacPackage(sourcePath) {
  const t0 = Date.now();
  const absPath = path.resolve(sourcePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`File not found: ${absPath}`);
  }
  const stat = fs.statSync(absPath);
  const isDir = stat.isDirectory();
  const ext = path.extname(absPath).toLowerCase();
  const sevenz = paths.find7z();

  if (!isDir && !sevenz) {
    throw new Error("7-Zip engine (7z.exe) was not found.");
  }
  if (!isDir && ![".dmg", ".zip", ".jar", ".7z"].includes(ext)) {
    throw new Error(
      `Unsupported file type (${ext || "unknown"}). Choose a macOS .dmg, .zip, or .app bundle.`
    );
  }

  let entries;
  if (isDir) {
    entries = walkAppDir(absPath);
  } else {
    const { stdout } = await execFileAsync(sevenz, ["l", "-slt", absPath], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
      timeout: 20000,
    });
    entries = parse7zListSlt(stdout);
  }

  const readFileSlice = async (entryPath) => {
    if (!entryPath) return null;
    if (isDir) {
      const full = path.join(absPath, entryPath);
      return fs.existsSync(full) ? fs.readFileSync(full) : null;
    }
    return run7zStdout(sevenz, absPath, entryPath);
  };

  const primary = findPrimaryAppRoot(entries);
  if (!primary) {
    // Check for standalone .jar or web bundle in zip/dmg
    const jars = entries.filter((e) => !e.isDir && /\.jar$/i.test(e.path));
    const htmls = entries.filter((e) => !e.isDir && /(^|[\\/])index\.html?$/i.test(e.path));
    const baseName = path.basename(absPath, ext);
    if (jars.length > 0) {
      return {
        elapsedMs: Date.now() - t0,
        sourcePath: absPath,
        sourceSize: stat.size,
        sourceType: isDir ? "dir" : ext.slice(1),
        appRoot: "",
        appName: baseName,
        bundleId: `local.jar.${baseName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        version: "1.0.0",
        executable: jars[0].path,
        iconDataUrl: null,
        engine: "java",
        compatibility: "native-instant",
        recipe: { id: "generic-java", name: "Java / JAR Runtime" },
        electronVersion: null,
        nativeModules: [],
        sidecars: [],
        frameworks: [],
        arch: ["jvm"],
        estimatedInstallSec: 2,
        summary: "Java archive detected. Runs natively on Windows via Java.",
        details: [`Main archive: ${path.basename(jars[0].path)}`],
      };
    }
    if (htmls.length > 0) {
      return {
        elapsedMs: Date.now() - t0,
        sourcePath: absPath,
        sourceSize: stat.size,
        sourceType: isDir ? "dir" : ext.slice(1),
        appRoot: "",
        appName: baseName,
        bundleId: `local.web.${baseName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        version: "1.0.0",
        executable: htmls[0].path,
        iconDataUrl: null,
        engine: "web",
        compatibility: "native-instant",
        recipe: { id: "generic-web", name: "Web App Bottle" },
        electronVersion: null,
        nativeModules: [],
        sidecars: [],
        frameworks: [],
        arch: ["web"],
        estimatedInstallSec: 2,
        summary: "Web app detected. Runs natively in an isolated CrossMac window.",
        details: [`Entry page: ${htmls[0].path}`],
      };
    }
    throw new Error("No macOS .app bundle found inside this package.");
  }

  const { appRoot, plistPath } = primary;
  const infoBuf = await readFileSlice(plistPath);
  const plist = infoBuf ? parsePlist(infoBuf) : {};

  const appName = String(
    plist.CFBundleDisplayName ||
    plist.CFBundleName ||
    path.basename(appRoot || absPath).replace(/\.app$/i, "")
  );
  const bundleId = String(
    plist.CFBundleIdentifier ||
    `local.mac.${appName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
  );
  const version = String(plist.CFBundleShortVersionString || plist.CFBundleVersion || "1.0.0");
  const executable = String(plist.CFBundleExecutable || appName);
  const minMacOS = plist.LSMinimumSystemVersion ? String(plist.LSMinimumSystemVersion) : null;
  let iconFile = plist.CFBundleIconFile ? String(plist.CFBundleIconFile) : "icon.icns";
  if (!/\.icns$/i.test(iconFile)) iconFile += ".icns";

  const iconEntry =
    findEntryCaseInsensitive(entries, normJoin(appRoot, `Contents/Resources/${iconFile}`)) ||
    entries.find(
      (e) =>
        !e.isDir &&
        e.path.toLowerCase().startsWith((appRoot ? `${appRoot}\\` : "").toLowerCase() + "contents\\resources\\") &&
        /\.icns$/i.test(e.path)
    );

  const efPlistEntry = findEntryCaseInsensitive(
    entries,
    normJoin(appRoot, "Contents/Frameworks/Electron Framework.framework/Versions/A/Resources/Info.plist")
  ) || findEntryCaseInsensitive(
    entries,
    normJoin(appRoot, "Contents/Frameworks/Electron Framework.framework/Resources/Info.plist")
  );
  const asarEntry = findEntryCaseInsensitive(entries, normJoin(appRoot, "Contents/Resources/app.asar"));
  const appPkgEntry = findEntryCaseInsensitive(entries, normJoin(appRoot, "Contents/Resources/app/package.json"));
  const execEntry = findEntryCaseInsensitive(entries, normJoin(appRoot, `Contents/MacOS/${executable}`));

  const isElectron = Boolean(efPlistEntry || asarEntry || appPkgEntry);

  const [iconBuf, efPlistBuf, asarBuf, appPkgBuf] = await Promise.all([
    iconEntry ? readFileSlice(iconEntry.path) : Promise.resolve(null),
    efPlistEntry ? readFileSlice(efPlistEntry.path) : Promise.resolve(null),
    isElectron && asarEntry && asarEntry.size <= 160 * 1024 * 1024
      ? readFileSlice(asarEntry.path)
      : Promise.resolve(null),
    !asarEntry && appPkgEntry ? readFileSlice(appPkgEntry.path) : Promise.resolve(null),
  ]);

  let iconPng = iconBuf ? extractBestPng(iconBuf) : null;
  let electronVersion = null;
  let pkgJson = null;
  let nativeModules = [];
  const sidecars = [];

  if (efPlistBuf) {
    const ef = parsePlist(efPlistBuf);
    electronVersion = String(ef.CFBundleShortVersionString || ef.CFBundleVersion || "") || null;
  }

  // Detect PyInstaller / bundled sidecars in Contents/Resources
  const resPrefix = (appRoot ? `${appRoot}\\` : "").toLowerCase() + "contents\\resources\\";
  const resEntries = entries.filter((e) => !e.isDir && e.path.replace(/\//g, "\\").toLowerCase().startsWith(resPrefix));
  const internalDirs = new Set();
  for (const e of resEntries) {
    const rel = e.path.replace(/\//g, "\\").slice(resPrefix.length);
    const parts = rel.split("\\");
    if (parts.length >= 2 && parts[1].toLowerCase() === "_internal") {
      internalDirs.add(parts[0]);
    }
  }
  for (const sc of internalDirs) sidecars.push(`${sc} (bundled runtime)`);

  // Check unpacked .node/.dylib inside Resources/app.asar.unpacked
  for (const e of resEntries) {
    if (/\.unpacked[\\/].*\.(node|dylib)$/i.test(e.path)) {
      nativeModules.push(path.basename(e.path));
    }
  }

  if (asarBuf) {
    try {
      const { header, dataStart } = readAsarHeader(asarBuf);
      const pkgRaw = readAsarFile(asarBuf, header, dataStart, "package.json");
      if (pkgRaw) pkgJson = JSON.parse(pkgRaw.toString("utf8"));
      if (!iconPng) {
        const fallbackIcon =
          readAsarFile(asarBuf, header, dataStart, "build/icon.png") ||
          readAsarFile(asarBuf, header, dataStart, "icon.png");
        if (fallbackIcon) iconPng = fallbackIcon;
      }
      for (const f of listAsarFiles(header)) {
        if (/\.(node|dylib)$/i.test(f.path)) {
          nativeModules.push(f.path);
        }
      }
    } catch { /* ignore malformed asar */ }
  } else if (appPkgBuf) {
    try { pkgJson = JSON.parse(appPkgBuf.toString("utf8")); } catch { /* ignore */ }
  }

  nativeModules = [...new Set(nativeModules)];

  // Classify engine & compatibility
  const { matchRecipe } = require("./recipes");
  let engine = "native-macos";
  let compatibility = "macos-only";
  let frameworks = [];
  let arch = [];
  let summary = "";
  let details = [];
  let estimatedInstallSec = 3;

  const hasJar = resEntries.some((e) => /\.jar$/i.test(e.path)) ||
    entries.some((e) => !e.isDir && /[\\/]Contents[\\/]Java[\\/].*\.jar$/i.test(e.path));
  const hasPy = resEntries.some((e) => /\.py$/i.test(e.path));
  const hasHtml = resEntries.some((e) => /(^|[\\/])index\.html?$/i.test(e.path));

  if (isElectron) {
    engine = "electron";
    if (nativeModules.length === 0 && sidecars.length === 0) {
      compatibility = "native-instant";
      summary = "Pure Electron app. Runs natively on Windows via CrossMac's built-in runtime.";
      details.push("Zero macOS VM required; installs in ~2–3 seconds.");
      if (electronVersion) details.push(`Bundled Mac Electron: v${electronVersion}`);
    } else {
      compatibility = "native-partial";
      summary = "Electron app with macOS native addons or sidecar binaries.";
      details.push("CrossMac can extract the UI natively; macOS-only native addons are skipped unless covered by a recipe.");
      if (nativeModules.length) details.push(`Native modules: ${nativeModules.slice(0, 5).join(", ")}`);
      if (sidecars.length) details.push(`Sidecars: ${sidecars.join(", ")}`);
    }
    if (pkgJson?.main) details.push(`Entry: ${pkgJson.main}`);
  } else if (hasJar) {
    engine = "java";
    compatibility = "native-instant";
    summary = "Java macOS bundle. Runs natively on Windows via JVM.";
    details.push("Zero macOS VM required.");
  } else if (hasPy) {
    engine = "python";
    compatibility = "native-instant";
    summary = "Python-based macOS bundle. Runs natively in an isolated Windows venv.";
    details.push("Zero macOS VM required.");
  } else if (hasHtml) {
    engine = "web";
    compatibility = "native-instant";
    summary = "HTML/Web macOS bundle. Runs natively in an isolated CrossMac window.";
    details.push("Zero macOS VM required.");
  } else {
    // Native Mach-O binary inspection
    let execBuf = null;
    if (execEntry && execEntry.size <= 32 * 1024 * 1024) {
      execBuf = await readFileSlice(execEntry.path);
    } else if (execEntry && isDir) {
      const fd = fs.openSync(path.join(absPath, execEntry.path), "r");
      execBuf = Buffer.alloc(Math.min(execEntry.size, 2 * 1024 * 1024));
      fs.readSync(fd, execBuf, 0, execBuf.length, 0);
      fs.closeSync(fd);
    }
    const mach = analyzeMachO(execBuf);
    arch = mach.arch;
    frameworks = mach.frameworks;
    engine = "native-macos";
    compatibility = "macos-only";
    estimatedInstallSec = 0;
    const fwLabel = frameworks.length ? frameworks.slice(0, 5).join(", ") : "Apple system frameworks";
    summary = `Compiled native macOS binary (${arch.join("/") || "Mach-O"}) linked against ${fwLabel}.`;
    details.push("Compiled Apple Swift, AppKit, or Metal binaries require a macOS kernel and cannot run natively on Windows.");
    details.push("CrossMac stopped before extraction so no time or disk space was wasted. Check for a Windows build or an Electron, Web, or Java version.");
  }

  const report = {
    elapsedMs: Date.now() - t0,
    sourcePath: absPath,
    sourceSize: stat.size,
    sourceType: isDir ? "app" : ext.slice(1),
    appRoot,
    appName,
    bundleId,
    version,
    executable,
    minMacOS,
    iconFile: iconEntry ? iconEntry.path : null,
    asarPath: asarEntry ? asarEntry.path : null,
    iconDataUrl: toDataUrl(iconPng),
    engine,
    compatibility,
    recipe: null,
    electronVersion,
    mainEntry: pkgJson?.main || "main.js",
    nativeModules,
    sidecars,
    frameworks,
    arch,
    estimatedInstallSec,
    summary,
    details,
  };

  const matched = matchRecipe(report);
  if (matched) {
    report.recipe = {
      id: matched.id,
      name: matched.name,
      description: matched.description,
    };
    if (matched.upgradesToNative) {
      report.compatibility = "native-recipe";
      report.estimatedInstallSec = matched.estimatedInstallSec || 3;
      report.summary = matched.summary || report.summary;
      report.details = matched.details || report.details;
    }
  }

  return report;
}

module.exports = { inspectMacPackage, analyzeMachO, parse7zListSlt };
