"use strict";

// Compiles CrossMac's bundled native macOS runtime engine binaries (wsmd.exe, wsm.exe, wsmlaunch.exe)
// from native/wsm-engine using MSVC (via vswhere + vcvars64.bat), copies guest scripts and license
// notices into resources/tools/macos-engine/, and optionally builds/runs all 11 C++ headless tests.

const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..");
const ENGINE_SRC = path.join(REPO_ROOT, "native", "wsm-engine");
const BUILD_DIR = path.join(ENGINE_SRC, "build", "msvc-x64-release");
const OUT_DIR = path.join(REPO_ROOT, "resources", "tools", "macos-engine");
const RUN_TESTS = process.argv.includes("--test");

const COMMON_LIBS = [
  "ws2_32.lib",
  "ole32.lib",
  "shell32.lib",
  "advapi32.lib",
  "psapi.lib",
  "winhttp.lib",
  "bcrypt.lib",
  "dxgi.lib",
  "d3d11.lib",
  "dcomp.lib",
  "user32.lib",
  "imm32.lib",
  "comdlg32.lib",
  "gdi32.lib",
  "dbghelp.lib",
];

const INCLUDE_DIRS = [
  path.join(ENGINE_SRC, "src", "wsm-proto", "include"),
  path.join(ENGINE_SRC, "src", "wsm-core", "include"),
  path.join(ENGINE_SRC, "src", "wsm-compositor", "include"),
  path.join(ENGINE_SRC, "src", "wsm-services", "include"),
  path.join(ENGINE_SRC, "src", "wsm-runtime", "include"),
];

const LIB_TARGETS = {
  "wsm-core": [
    "src/wsm-core/src/host_probe.cpp",
    "src/wsm-core/src/event_log.cpp",
    "src/wsm-core/src/vm_manager.cpp",
    "src/wsm-core/src/qmp_unix.cpp",
  ],
  "wsm-compositor": [
    "src/wsm-compositor/src/compositor.cpp",
  ],
  "wsm-services": [
    "src/wsm-services/src/services.cpp",
  ],
  "wsm-appman": [
    "src/wsm-runtime/src/app_registry.cpp",
    "src/wsm-runtime/src/guest_bridge.cpp",
    "src/wsm-runtime/src/shell_integration.cpp",
    "src/wsm-runtime/src/provisioner.cpp",
    "src/wsm-runtime/src/runtime_host.cpp",
    "src/wsm-runtime/src/window_streamer.cpp",
    "src/wsm-runtime/src/setup_assistant.cpp",
    "src/wsm-runtime/src/runtime_storage.cpp",
    "src/wsm-runtime/src/app_installer.cpp",
    "src/wsm-runtime/src/webdav_server.cpp",
    "src/wsm-runtime/src/updater.cpp",
    "src/wsm-runtime/src/macos27_build.cpp",
    "src/wsm-runtime/src/runtime_password.cpp",
  ],
};

const TEST_TARGETS = [
  { name: "wsm_app_sync_tests", src: "tests/wsm_app_sync_tests.cpp", libs: ["wsm-appman", "wsm-services", "wsm-compositor", "wsm-core"], defs: [`WSM_TEST_FIXTURE_DIR=\\"${path.join(ENGINE_SRC, "tests", "fixtures", "setup_assistant").replace(/\\/g, "/")}\\"`] },
  { name: "wsm_child_process_tests", src: "tests/wsm_child_process_tests.cpp", libs: ["wsm-appman", "wsm-services", "wsm-compositor", "wsm-core"] },
  { name: "wsm_qmp_input_tests", src: "tests/wsm_qmp_input_tests.cpp", libs: ["wsm-core"] },
  { name: "wsm_qmp_inheritance_tests", src: "tests/wsm_qmp_inheritance_tests.cpp", libs: ["wsm-core"] },
  { name: "wsm_runtime_storage_tests", src: "tests/wsm_runtime_storage_tests.cpp", libs: ["wsm-appman", "wsm-services", "wsm-compositor", "wsm-core"] },
  { name: "wsm_macos27_tests", src: "tests/wsm_macos27_tests.cpp", libs: [] },
  { name: "wsm_graphics_fallback_tests", src: "tests/wsm_graphics_fallback_tests.cpp", libs: [] },
  { name: "wsm_webdav_tests", src: "tests/wsm_webdav_tests.cpp", libs: ["wsm-appman", "wsm-services", "wsm-compositor", "wsm-core"] },
  { name: "wsm_host_timezone_tests", src: "tests/wsm_host_timezone_tests.cpp", libs: [] },
  { name: "wsm_service_port_tests", src: "tests/wsm_service_port_tests.cpp", libs: [] },
  { name: "wsm_event_log_tests", src: "tests/wsm_event_log_tests.cpp", libs: ["wsm-core"] },
];

function q(p) {
  return `"${String(p)}"`;
}

function findVcVars64() {
  const candidates = [];
  const vswhere = "C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe";
  if (fs.existsSync(vswhere)) {
    try {
      const out = execFileSync(
        vswhere,
        ["-all", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"],
        { encoding: "utf8", windowsHide: true }
      ).trim();
      for (const line of out.split(/\r?\n/)) {
        const dir = line.trim();
        if (dir) candidates.push(path.join(dir, "VC", "Auxiliary", "Build", "vcvars64.bat"));
      }
    } catch { /* fall through to static candidates */ }
  }
  candidates.push(
    "C:\\Program Files\\Microsoft Visual Studio\\2026\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat",
    "C:\\Program Files\\Microsoft Visual Studio\\2026\\Enterprise\\VC\\Auxiliary\\Build\\vcvars64.bat",
    "C:\\Program Files\\Microsoft Visual Studio\\2022\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat",
    "C:\\Program Files\\Microsoft Visual Studio\\2022\\Enterprise\\VC\\Auxiliary\\Build\\vcvars64.bat",
    "C:\\Program Files\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64.bat"
  );
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) {
    throw new Error("Could not locate Visual Studio vcvars64.bat. Install Visual Studio C++ x64 Build Tools.");
  }
  return found;
}

function readUpstreamMeta() {
  const syncPath = path.join(ENGINE_SRC, "UPSTREAM_SYNC.md");
  let commitSha = "";
  let commitDate = "";
  if (fs.existsSync(syncPath)) {
    const text = fs.readFileSync(syncPath, "utf8");
    const shaMatch = text.match(/Commit SHA:\s*`([a-f0-9]{40})`/i);
    const dateMatch = text.match(/Commit Date:\s*`([^`]+)`/i);
    if (shaMatch) commitSha = shaMatch[1];
    if (dateMatch) commitDate = dateMatch[1];
  }
  return {
    upstreamRepo: "https://github.com/mxhm11cr/WSM",
    commitSha,
    commitDate,
  };
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function copyDirClean(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(src, dst, { recursive: true });
}

function main() {
  if (process.platform !== "win32") {
    throw new Error("Native macOS engine helper binaries can only be built on Windows.");
  }
  const vcvars = findVcVars64();
  const objDir = path.join(BUILD_DIR, "obj");
  const libDir = path.join(BUILD_DIR, "lib");
  const binDir = path.join(BUILD_DIR, "bin");
  const testDir = path.join(BUILD_DIR, "tests");
  for (const d of [objDir, libDir, binDir, testDir, OUT_DIR]) {
    fs.mkdirSync(d, { recursive: true });
  }

  const pkgPath = path.join(REPO_ROOT, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const pkgVersion = String(pkg.version || "0.0.0").trim();
  if (!/^[0-9A-Za-z.+-]+$/.test(pkgVersion)) {
    throw new Error(`Invalid package.json version: ${pkgVersion}`);
  }

  const incFlags = INCLUDE_DIRS.map((d) => `/I${q(d)}`).join(" ");
  const clBase = [
    "/nologo",
    "/std:c++20",
    "/O2",
    "/MD",
    "/W3",
    "/utf-8",
    "/EHsc",
    "/MP",
    "/D_CRT_SECURE_NO_WARNINGS",
    "/DNOMINMAX",
    "/DWIN32_LEAN_AND_MEAN",
    "/DUNICODE",
    "/D_UNICODE",
    `/DCROSSMAC_ENGINE_VERSION=\\"${pkgVersion}\\"`,
    incFlags,
  ].join(" ");

  const cmds = [
    "@echo off",
    `call ${q(vcvars)} >nul || exit /b 1`,
    "cl.exe 2>&1 | findstr /C:\"Version\" > " + q(path.join(BUILD_DIR, "compiler.txt")),
  ];

  const libPaths = {};
  for (const [libName, relSources] of Object.entries(LIB_TARGETS)) {
    const subObj = path.join(objDir, libName);
    fs.mkdirSync(subObj, { recursive: true });
    const absSources = relSources.map((r) => path.join(ENGINE_SRC, r));
    const objs = absSources.map((s) => path.join(subObj, `${path.basename(s, ".cpp")}.obj`));
    cmds.push(`echo [build] lib ${libName}`);
    cmds.push(`cl.exe ${clBase} /c /Fo${q(`${subObj.replace(/\\/g, "/")}/`)} ${absSources.map(q).join(" ")} || exit /b 1`);
    const outLib = path.join(libDir, `${libName}.lib`);
    cmds.push(`lib.exe /nologo /OUT:${q(outLib)} ${objs.map(q).join(" ")} || exit /b 1`);
    libPaths[libName] = outLib;
  }

  const resFile = path.join(BUILD_DIR, "wsm.res");
  const rcFile = path.join(ENGINE_SRC, "src", "wsm-runtime", "wsm.rc");
  cmds.push("echo [build] resource wsm.res");
  cmds.push(`rc.exe /nologo /fo ${q(resFile)} ${q(rcFile)} || exit /b 1`);

  const allLibs = [
    libPaths["wsm-appman"],
    libPaths["wsm-services"],
    libPaths["wsm-compositor"],
    libPaths["wsm-core"],
  ];

  const exeSpecs = [
    {
      name: "wsmd.exe",
      src: path.join(ENGINE_SRC, "src", "wsm-runtime", "src", "wsmd.cpp"),
      libs: [...allLibs, ...COMMON_LIBS],
      subsystem: "CONSOLE",
    },
    {
      name: "wsm.exe",
      src: path.join(ENGINE_SRC, "src", "wsm-runtime", "src", "wsm_cli.cpp"),
      libs: [...allLibs, ...COMMON_LIBS],
      subsystem: "CONSOLE",
    },
    {
      name: "wsmlaunch.exe",
      src: path.join(ENGINE_SRC, "src", "wsm-runtime", "src", "wsm_app_launcher.cpp"),
      libs: ["ws2_32.lib", "shell32.lib", "user32.lib", "comctl32.lib"],
      subsystem: "WINDOWS",
    },
  ];

  for (const exe of exeSpecs) {
    const outExe = path.join(binDir, exe.name);
    const objFile = path.join(objDir, `${path.basename(exe.name, ".exe")}.obj`);
    cmds.push(`echo [build] exe ${exe.name}`);
    cmds.push(
      `cl.exe ${clBase} /c /Fo${q(objFile)} ${q(exe.src)} || exit /b 1`
    );
    cmds.push(
      `link.exe /nologo /SUBSYSTEM:${exe.subsystem} /OUT:${q(outExe)} ${q(objFile)} ${q(resFile)} ${exe.libs.map((l) => (l.includes("\\") ? q(l) : l)).join(" ")} || exit /b 1`
    );
  }

  if (RUN_TESTS) {
    for (const t of TEST_TARGETS) {
      const srcPath = path.join(ENGINE_SRC, t.src);
      const objPath = path.join(testDir, `${t.name}.obj`);
      const exePath = path.join(testDir, `${t.name}.exe`);
      const defFlags = (t.defs || []).map((d) => `/D${d}`).join(" ");
      const linkLibs = [
        ...(t.libs || []).map((l) => q(libPaths[l])),
        ...COMMON_LIBS,
      ].join(" ");
      cmds.push(`echo [build-test] ${t.name}`);
      cmds.push(`cl.exe ${clBase} ${defFlags} /c /Fo${q(objPath)} ${q(srcPath)} || exit /b 1`);
      cmds.push(`link.exe /nologo /SUBSYSTEM:CONSOLE /OUT:${q(exePath)} ${q(objPath)} ${linkLibs} || exit /b 1`);
    }
  }

  const batPath = path.join(os.tmpdir(), `crossmac-native-build-${process.pid}.bat`);
  fs.writeFileSync(batPath, `${cmds.join("\r\n")}\r\n`, "utf8");
  try {
    console.log(`Building CrossMac native engine with ${vcvars}`);
    const out = execFileSync("cmd.exe", ["/d", "/c", batPath], {
      cwd: ENGINE_SRC,
      encoding: "utf8",
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024,
    });
    if (out.trim()) console.log(out.trim());
  } finally {
    try { fs.unlinkSync(batPath); } catch { /* ignore */ }
  }

  // Copy compiled binaries, guest scripts, and required notices into resources/tools/macos-engine/.
  const binaries = {};
  for (const exe of exeSpecs) {
    const srcExe = path.join(binDir, exe.name);
    const dstExe = path.join(OUT_DIR, exe.name);
    fs.copyFileSync(srcExe, dstExe);
    binaries[exe.name] = {
      bytes: fs.statSync(dstExe).size,
      sha256: sha256File(dstExe),
    };
  }

  copyDirClean(path.join(ENGINE_SRC, "src", "wsm-guest"), path.join(OUT_DIR, "wsm-guest"));

  const licOut = path.join(OUT_DIR, "licenses");
  fs.rmSync(licOut, { recursive: true, force: true });
  fs.mkdirSync(licOut, { recursive: true });
  for (const f of ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md", "UPSTREAM_SYNC.md"]) {
    const s = path.join(ENGINE_SRC, f);
    if (fs.existsSync(s)) fs.copyFileSync(s, path.join(licOut, f));
  }
  copyDirClean(path.join(ENGINE_SRC, "LICENSES", "third-party"), path.join(licOut, "third-party"));
  copyDirClean(path.join(ENGINE_SRC, "packaging", "patches"), path.join(licOut, "patches"));

  let compiler = "MSVC x64";
  const compilerTxt = path.join(BUILD_DIR, "compiler.txt");
  if (fs.existsSync(compilerTxt)) {
    const line = fs.readFileSync(compilerTxt, "utf8").trim().split(/\r?\n/)[0];
    if (line) compiler = line.trim();
  }

  const upstream = readUpstreamMeta();
  const manifest = {
    name: "CrossMac bundled native macOS runtime engine",
    engineVersion: pkgVersion,
    ...upstream,
    compiler,
    builtAt: new Date().toISOString(),
    binaries,
  };
  fs.writeFileSync(path.join(OUT_DIR, "build-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log("Artifacts written to", OUT_DIR);
  for (const [name, info] of Object.entries(binaries)) {
    console.log(`  ${name}: ${info.bytes} bytes | SHA-256 ${info.sha256}`);
  }

  if (RUN_TESTS) {
    console.log(`\nRunning ${TEST_TARGETS.length} C++ headless test suites...`);
    let passed = 0;
    for (const t of TEST_TARGETS) {
      const exePath = path.join(testDir, `${t.name}.exe`);
      const res = execFileSync(exePath, [], {
        cwd: testDir,
        encoding: "utf8",
        windowsHide: true,
        timeout: 60000,
      });
      passed += 1;
      const summary = res.trim().split(/\r?\n/).pop() || "OK";
      console.log(`PASS ${t.name}: ${summary}`);
    }
    console.log(`\nALL ${passed}/${TEST_TARGETS.length} C++ TEST SUITES PASSED`);
  }
}

main();
