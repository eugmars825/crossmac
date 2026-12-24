"use strict";

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { promisify } = require("node:util");

const { extractAsar } = require("./asar");
const { extractBestPng, buildWindowsIco, buildWindowsIcoFromIcns } = require("./icns");
const paths = require("./paths");

const execFileAsync = promisify(execFile);

function copyDirSync(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true });
}

async function extractEntryToBuffer(sourcePath, isDir, innerPath) {
  if (!innerPath) return null;
  if (isDir) {
    const full = path.join(sourcePath, innerPath);
    return fs.existsSync(full) ? fs.readFileSync(full) : null;
  }
  const sevenz = paths.find7z();
  const { stdout } = await execFileAsync(sevenz, ["e", "-so", sourcePath, innerPath], {
    encoding: "buffer",
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
    timeout: 60000,
  });
  return stdout;
}

async function extractSubtree(sourcePath, isDir, innerGlob, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  if (isDir) {
    const full = path.join(sourcePath, innerGlob);
    if (fs.existsSync(full)) copyDirSync(full, outDir);
    return;
  }
  const sevenz = paths.find7z();
  await execFileAsync(sevenz, ["x", "-y", `-o${outDir}`, sourcePath, innerGlob], {
    windowsHide: true,
    timeout: 60000,
  });
}

async function writeBottleIcons({ inspection, bottleDir, nativeImage }) {
  const isDir = inspection.sourceType === "app";
  let iconBuf = null;
  let pngBuf = null;

  if (inspection.iconFile) {
    iconBuf = await extractEntryToBuffer(inspection.sourcePath, isDir, inspection.iconFile).catch(() => null);
  }
  if (iconBuf) {
    pngBuf = extractBestPng(iconBuf);
  }
  if (!pngBuf) {
    const appPng = path.join(bottleDir, "app", "build", "icon.png");
    if (fs.existsSync(appPng)) pngBuf = fs.readFileSync(appPng);
  }

  const iconPngPath = path.join(bottleDir, "icon.png");
  const iconIcoPath = path.join(bottleDir, "icon.ico");
  if (pngBuf) {
    fs.writeFileSync(iconPngPath, pngBuf);
    const ico = iconBuf
      ? buildWindowsIcoFromIcns(iconBuf, nativeImage) || buildWindowsIco(pngBuf, nativeImage)
      : buildWindowsIco(pngBuf, nativeImage);
    fs.writeFileSync(iconIcoPath, ico);
    const appBuildDir = path.join(bottleDir, "app", "build");
    if (fs.existsSync(appBuildDir)) {
      fs.writeFileSync(path.join(appBuildDir, "icon.ico"), ico);
    }
    return { iconPngPath, iconIcoPath, pngBuf };
  }
  return { iconPngPath: null, iconIcoPath: null, pngBuf: null };
}

function patchFreehandElectronFiles(appDir) {
  // 1. Patch main.js for native Windows freehand.exe discovery, windowsHide, WIN_ICON, CRLF split, and no startup update modal.
  const mainPath = path.join(appDir, "main.js");
  if (fs.existsSync(mainPath)) {
    let main = fs.readFileSync(mainPath, "utf8");
    main = main.replace(
      'const ICON = path.join(__dirname, "build", "icon.png");',
      'const ICON = path.join(__dirname, "build", "icon.png");\nconst WIN_ICON = path.join(__dirname, "build", "icon.ico");'
    );
    main = main.replace(
      `const bundled = path.join(process.resourcesPath || __dirname, "freehand", "freehand");`,
      `const binName = process.platform === "win32" ? "freehand.exe" : "freehand";\n  const bundled = path.join(process.resourcesPath || __dirname, "freehand", binName);`
    );
    main = main.replace(
      `const candidate = path.join(dir, "freehand");`,
      `const candidate = path.join(dir, binName);`
    );
    main = main.replace(
      `spawn(bin, ["web", "--background"], { cwd: lastFolder(), stdio: ["ignore", "pipe", "pipe"] });`,
      `spawn(bin, ["web", "--background"], { cwd: lastFolder(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });`
    );
    main = main.replace(
      `JSON.parse(out.split("\\n")[0])`,
      `JSON.parse(out.trim().split(/\\r?\\n/)[0])`
    );
    main = main.replace(
      `minHeight: 480, show: false, title: "Freehand", icon: ICON,`,
      `minHeight: 480, show: false, title: "Freehand", icon: process.platform === "win32" && fs.existsSync(WIN_ICON) ? WIN_ICON : ICON,`
    );
    main = main.replace(
      `if (!DEVELOPMENT && !SMOKE) setTimeout(() => checkUpdates(), 15000);`,
      `if (!DEVELOPMENT && !SMOKE && process.platform !== "win32") setTimeout(() => checkUpdates(), 15000);`
    );
    main = main.replace(
      `dialog.showOpenDialog({ title: "Choose the freehand executable", properties: ["openFile"] });`,
      `dialog.showOpenDialog({ title: "Choose the freehand executable", properties: ["openFile"], ...(process.platform === "win32" ? { filters: [{ name: "Executable", extensions: ["exe"] }] } : {}) });`
    );
    fs.writeFileSync(mainPath, main, "utf8");
  }

  // 2. Patch recovery.js rename fallback for Windows EPERM/EBUSY.
  const recPath = path.join(appDir, "recovery.js");
  if (fs.existsSync(recPath)) {
    let rec = fs.readFileSync(recPath, "utf8");
    rec = rec.replace(
      `fs.renameSync(file + ".tmp", file);`,
      `try { fs.renameSync(file + ".tmp", file); } catch (err) { if (process.platform === "win32" && (err?.code === "EPERM" || err?.code === "EBUSY")) { fs.copyFileSync(file + ".tmp", file); try { fs.unlinkSync(file + ".tmp"); } catch {} } else { throw err; } }`
    );
    fs.writeFileSync(recPath, rec, "utf8");
  }

  // 3. Patch updates.js for win32 installer discovery.
  const updPath = path.join(appDir, "updates.js");
  if (fs.existsSync(updPath)) {
    let upd = fs.readFileSync(updPath, "utf8");
    upd = upd.replace(
      `function installerNames(version, platform, arch, packageType) {`,
      `function installerNames(version, platform, arch, packageType) {\n  if (platform === "win32" && arch === "x64") return [\`Freehand-\${version}-win-x64-Setup.exe\`, \`Freehand Setup \${version}.exe\`];`
    );
    fs.writeFileSync(updPath, upd, "utf8");
  }
}

const RECIPES = [
  {
    id: "freehand",
    name: "Freehand Native Windows Recipe",
    description: "Extracts app.asar from the Mac DMG, applies Windows desktop patches, and attaches CrossMac's built-in native Windows ConPTY backend (freehand.exe).",
    summary: "CrossMac recipe ready. Installs Freehand natively on Windows in about 2 to 3 seconds with zero macOS VM.",
    details: [
      "Reuses CrossMac's bundled Electron 45.3.4 runtime (zero download).",
      "Includes native Windows ConPTY terminal support (pywinpty + OpenConsole.exe).",
      "Uses Git Bash / PowerShell and Win32 LockFileEx natively.",
    ],
    upgradesToNative: true,
    estimatedInstallSec: 3,
    match(inspection) {
      return (
        inspection.bundleId === "com.microsoft.freehand" ||
        (inspection.engine === "electron" && /^freehand$/i.test(inspection.appName))
      );
    },
    async install({ inspection, bottleDir, nativeImage, onProgress }) {
      const appDir = path.join(bottleDir, "app");
      const resDir = path.join(bottleDir, "resources");
      const isDir = inspection.sourceType === "app";
      fs.mkdirSync(appDir, { recursive: true });
      fs.mkdirSync(resDir, { recursive: true });

      onProgress(22, "Extracting app.asar from Freehand DMG…");
      const asarBuf = await extractEntryToBuffer(inspection.sourcePath, isDir, inspection.asarPath);
      if (!asarBuf) throw new Error("Could not extract app.asar from Freehand package.");
      extractAsar(asarBuf, appDir, { skipDarwinNative: true });

      onProgress(45, "Applying Windows compatibility patches…");
      patchFreehandElectronFiles(appDir);

      // Copy app-update.yml if present
      const updYmlPath = inspection.appRoot
        ? `${inspection.appRoot}\\Contents\\Resources\\app-update.yml`
        : "Contents\\Resources\\app-update.yml";
      const updYml = await extractEntryToBuffer(inspection.sourcePath, isDir, updYmlPath).catch(() => null);
      if (updYml) fs.writeFileSync(path.join(resDir, "app-update.yml"), updYml);

      onProgress(65, "Installing native Windows ConPTY sidecar…");
      const bundledSidecar = paths.findBundledRecipeResource("freehand/freehand");
      if (!bundledSidecar) {
        throw new Error("Bundled Freehand Windows sidecar is missing from CrossMac resources.");
      }
      const targetSidecar = path.join(resDir, "freehand");
      copyDirSync(bundledSidecar, targetSidecar);

      const exeCheck = path.join(targetSidecar, "freehand.exe");
      const conptyCheck = path.join(targetSidecar, "_internal", "winpty", "conpty.dll");
      if (!fs.existsSync(exeCheck) || !fs.existsSync(conptyCheck)) {
        throw new Error("Freehand sidecar verification failed (freehand.exe or conpty.dll missing).");
      }

      onProgress(82, "Converting macOS icon to Windows .ico…");
      const icons = await writeBottleIcons({ inspection, bottleDir, nativeImage });

      return {
        launchMode: "electron-bottle",
        mainEntry: "main.js",
        iconPath: icons.iconIcoPath ? "icon.ico" : null,
        iconPngPath: icons.iconPngPath ? "icon.png" : null,
        options: { shimDock: false },
      };
    },
  },
  {
    id: "generic-electron",
    name: "Native Electron Bottle",
    description: "Extracts app.asar and runs the app natively on CrossMac's shared Windows Electron runtime.",
    upgradesToNative: false,
    estimatedInstallSec: 3,
    match(inspection) {
      return inspection.engine === "electron";
    },
    async install({ inspection, bottleDir, nativeImage, onProgress }) {
      const appDir = path.join(bottleDir, "app");
      const resDir = path.join(bottleDir, "resources");
      const isDir = inspection.sourceType === "app";
      fs.mkdirSync(appDir, { recursive: true });
      fs.mkdirSync(resDir, { recursive: true });

      onProgress(30, "Extracting Electron application bundle…");
      let mainEntry = inspection.mainEntry || "main.js";
      let skippedNative = [];

      if (inspection.asarPath) {
        const asarBuf = await extractEntryToBuffer(inspection.sourcePath, isDir, inspection.asarPath);
        if (!asarBuf) throw new Error("Failed to read app.asar from package.");
        const res = extractAsar(asarBuf, appDir, { skipDarwinNative: true });
        skippedNative = res.skippedNative;
      } else {
        const tmp = path.join(bottleDir, "_raw_app");
        const prefix = inspection.appRoot ? `${inspection.appRoot}\\Contents\\Resources\\app\\*` : "Contents\\Resources\\app\\*";
        await extractSubtree(inspection.sourcePath, isDir, prefix, tmp);
        const extracted = path.join(tmp, ...prefix.replace(/\\\*$/, "").split("\\"));
        if (fs.existsSync(extracted)) copyDirSync(extracted, appDir);
        fs.rmSync(tmp, { recursive: true, force: true });
      }

      const pkgPath = path.join(appDir, "package.json");
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
          if (pkg.main) mainEntry = pkg.main;
        } catch { /* ignore */ }
      }

      onProgress(78, "Converting macOS icon to Windows .ico…");
      const icons = await writeBottleIcons({ inspection, bottleDir, nativeImage });

      return {
        launchMode: "electron-bottle",
        mainEntry,
        iconPath: icons.iconIcoPath ? "icon.ico" : null,
        iconPngPath: icons.iconPngPath ? "icon.png" : null,
        skippedNative,
        options: { shimDock: true },
      };
    },
  },
  {
    id: "generic-java",
    name: "Java / JAR Bottle",
    description: "Extracts JAR files and launches them natively using Windows Java.",
    upgradesToNative: false,
    estimatedInstallSec: 2,
    match(inspection) {
      return inspection.engine === "java";
    },
    async install({ inspection, bottleDir, nativeImage, onProgress }) {
      const appDir = path.join(bottleDir, "app");
      const isDir = inspection.sourceType === "app";
      fs.mkdirSync(appDir, { recursive: true });

      onProgress(35, "Extracting Java archive…");
      const tmp = path.join(bottleDir, "_raw_jar");
      await extractSubtree(inspection.sourcePath, isDir, "*.jar", tmp);
      const jars = [];
      function collect(dir) {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) collect(full);
          else if (/\.jar$/i.test(e.name)) {
            const dst = path.join(appDir, e.name);
            fs.copyFileSync(full, dst);
            jars.push(e.name);
          }
        }
      }
      if (fs.existsSync(tmp)) collect(tmp);
      fs.rmSync(tmp, { recursive: true, force: true });
      if (!jars.length) throw new Error("No .jar files were extracted.");

      onProgress(80, "Converting macOS icon to Windows .ico…");
      const icons = await writeBottleIcons({ inspection, bottleDir, nativeImage });

      return {
        launchMode: "java",
        mainEntry: jars[0],
        iconPath: icons.iconIcoPath ? "icon.ico" : null,
        iconPngPath: icons.iconPngPath ? "icon.png" : null,
        options: {},
      };
    },
  },
  {
    id: "generic-web",
    name: "Web App Bottle",
    description: "Wraps HTML/CSS/JS web assets inside an isolated native Windows window.",
    upgradesToNative: false,
    estimatedInstallSec: 2,
    match(inspection) {
      return inspection.engine === "web";
    },
    async install({ inspection, bottleDir, nativeImage, onProgress }) {
      const appDir = path.join(bottleDir, "app");
      const isDir = inspection.sourceType === "app";
      fs.mkdirSync(appDir, { recursive: true });

      onProgress(35, "Extracting web assets…");
      const tmp = path.join(bottleDir, "_raw_web");
      await extractSubtree(inspection.sourcePath, isDir, "*", tmp);
      let webRoot = tmp;
      function findIndex(dir) {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isFile() && /^index\.html?$/i.test(e.name)) return dir;
        }
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            const hit = findIndex(full);
            if (hit) return hit;
          }
        }
        return null;
      }
      const found = findIndex(tmp);
      if (found) webRoot = found;
      copyDirSync(webRoot, appDir);
      fs.rmSync(tmp, { recursive: true, force: true });

      const entryScript = path.join(appDir, "bottle-web-main.js");
      fs.writeFileSync(
        entryScript,
        `"use strict";
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1200, height: 800, title: ${JSON.stringify(inspection.appName)} });
  win.loadFile(path.join(__dirname, "index.html"));
});
app.on("window-all-closed", () => app.quit());
`,
        "utf8"
      );

      onProgress(80, "Converting macOS icon to Windows .ico…");
      const icons = await writeBottleIcons({ inspection, bottleDir, nativeImage });

      return {
        launchMode: "electron-bottle",
        mainEntry: "bottle-web-main.js",
        iconPath: icons.iconIcoPath ? "icon.ico" : null,
        iconPngPath: icons.iconPngPath ? "icon.png" : null,
        options: {},
      };
    },
  },
  {
    id: "generic-python",
    name: "Python App Bottle",
    description: "Extracts Python source files into an isolated Windows virtual environment.",
    upgradesToNative: false,
    estimatedInstallSec: 6,
    match(inspection) {
      return inspection.engine === "python";
    },
    async install({ inspection, bottleDir, nativeImage, onProgress }) {
      const appDir = path.join(bottleDir, "app");
      const isDir = inspection.sourceType === "app";
      fs.mkdirSync(appDir, { recursive: true });

      onProgress(35, "Extracting Python app files…");
      const tmp = path.join(bottleDir, "_raw_py");
      const prefix = inspection.appRoot ? `${inspection.appRoot}\\Contents\\Resources\\*` : "*";
      await extractSubtree(inspection.sourcePath, isDir, prefix, tmp);
      const extracted = path.join(tmp, ...prefix.replace(/\\\*$/, "").split("\\"));
      copyDirSync(fs.existsSync(extracted) ? extracted : tmp, appDir);
      fs.rmSync(tmp, { recursive: true, force: true });

      onProgress(60, "Preparing isolated Python environment…");
      const tools = paths.findUvOrPython();
      const venvDir = path.join(bottleDir, ".venv");
      if (tools.uv) {
        await execFileAsync(tools.uv, ["venv", venvDir], { windowsHide: true, timeout: 60000 }).catch(() => {});
      } else if (tools.python) {
        await execFileAsync(tools.python, ["-m", "venv", venvDir], { windowsHide: true, timeout: 60000 }).catch(() => {});
      }

      const mainCandidates = ["main.py", "app.py", "__main__.py"];
      const mainEntry = mainCandidates.find((f) => fs.existsSync(path.join(appDir, f))) || "main.py";

      onProgress(82, "Converting macOS icon to Windows .ico…");
      const icons = await writeBottleIcons({ inspection, bottleDir, nativeImage });

      return {
        launchMode: "python",
        mainEntry,
        iconPath: icons.iconIcoPath ? "icon.ico" : null,
        iconPngPath: icons.iconPngPath ? "icon.png" : null,
        options: {},
      };
    },
  },
];

function matchRecipe(inspection) {
  return RECIPES.find((r) => r.match(inspection)) || null;
}

module.exports = { RECIPES, matchRecipe, writeBottleIcons };
