"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "crossmac-v111-test-"));
process.env.CROSSMAC_HOME = tmpHome;

const paths = require("../engine/paths");
const winOs = require("../engine/windows-os");
const wsmDaemon = require("../engine/wsm-daemon");
const optionalRunner = require("../engine/optional-runner");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

function listenOnLoopback(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function main() {
  try {
    // 1. enableWindowsWhpx tests
    await test("enableWindowsWhpx returns simulated result in isolated mode without execFn", async () => {
      assert.equal(paths.isIsolatedTestMode(), true);
      const res = await winOs.enableWindowsWhpx();
      assert.equal(res.ok, true);
      assert.equal(res.simulated, true);
      assert.equal(res.rebootRequired, true);
      assert.equal(res.canceled, false);
      assert.equal(res.exitCode, 3010);
      assert.match(res.message, /Restart Windows once/i);
    });

    await test("enableWindowsWhpx maps exitCode 0 cleanly and passes EncodedCommand + 180s timeout", async () => {
      let seen = null;
      const res = await winOs.enableWindowsWhpx({
        execFn: async (file, args, opts) => {
          seen = { file, args, opts };
          return { stdout: JSON.stringify({ exitCode: 0, canceled: false, error: "" }) };
        },
      });
      assert.equal(seen.file, "powershell.exe");
      assert.equal(seen.args[2], "-EncodedCommand");
      assert.equal(seen.opts.timeout, 180000);
      const decodedPs = Buffer.from(seen.args[3], "base64").toString("utf16le");
      assert.match(decodedPs, /dism\.exe/i);
      assert.match(decodedPs, /HypervisorPlatform/i);
      assert.deepEqual(res, {
        ok: true,
        canceled: false,
        rebootRequired: false,
        exitCode: 0,
        message: "Windows Hypervisor Platform is now enabled.",
      });
    });

    await test("enableWindowsWhpx maps exitCode 3010 to rebootRequired", async () => {
      const res = await winOs.enableWindowsWhpx({
        execFn: async () => ({ stdout: JSON.stringify({ exitCode: 3010, canceled: false, error: "" }) }),
      });
      assert.equal(res.ok, true);
      assert.equal(res.canceled, false);
      assert.equal(res.rebootRequired, true);
      assert.equal(res.exitCode, 3010);
      assert.match(res.message, /Restart Windows once/i);
    });

    await test("enableWindowsWhpx maps exitCode 1223 / canceled cleanly", async () => {
      const res = await winOs.enableWindowsWhpx({
        execFn: async () => ({ stdout: JSON.stringify({ exitCode: 1223, canceled: true, error: "canceled" }) }),
      });
      assert.equal(res.ok, false);
      assert.equal(res.canceled, true);
      assert.equal(res.rebootRequired, false);
      assert.equal(res.exitCode, 1223);
      assert.match(res.message, /canceled/i);

      const errRes = await winOs.enableWindowsWhpx({
        execFn: async () => {
          const e = new Error("canceled by user");
          e.code = 1223;
          throw e;
        },
      });
      assert.equal(errRes.canceled, true);
      assert.equal(errRes.exitCode, 1223);
    });

    await test("enableWindowsWhpx maps arbitrary non-zero exitCode (50)", async () => {
      const res = await winOs.enableWindowsWhpx({
        execFn: async () => ({ stdout: JSON.stringify({ exitCode: 50, canceled: false, error: "DISM error" }) }),
      });
      assert.equal(res.ok, false);
      assert.equal(res.canceled, false);
      assert.equal(res.rebootRequired, false);
      assert.equal(res.exitCode, 50);
      assert.match(res.message, /\(code 50\)/);
      assert.match(res.message, /Open Windows Features/);
    });

    // 2. openWindowsFeatures tests
    await test("openWindowsFeatures returns simulated result in isolated mode without spawnFn", async () => {
      const res = winOs.openWindowsFeatures();
      assert.deepEqual(res, { ok: true, simulated: true });
    });

    await test("openWindowsFeatures spawns optionalfeatures.exe detached and unref'd", async () => {
      let called = null;
      let unrefCalled = false;
      const res = winOs.openWindowsFeatures({
        spawnFn: (file, args, opts) => {
          called = { file, args, opts };
          return {
            on() {},
            unref() { unrefCalled = true; },
          };
        },
      });
      assert.deepEqual(res, { ok: true });
      assert.equal(called.file, "optionalfeatures.exe");
      assert.equal(called.opts.detached, true);
      assert.equal(called.opts.stdio, "ignore");
      assert.equal(called.opts.windowsHide, false);
      assert.equal(unrefCalled, true);
    });

    // 3. stopRuntimeProcessesInDir tests
    await test("stopRuntimeProcessesInDir handles missing dir cleanly", async () => {
      const res = await wsmDaemon.stopRuntimeProcessesInDir(path.join(tmpHome, "does-not-exist"));
      assert.deepEqual(res, { stopped: 0 });
    });

    await test("stopRuntimeProcessesInDir calls graceful POST /api/vm/stop on healthy mock daemon", async () => {
      const targetDir = path.join(tmpHome, "dummy-runtime");
      fs.mkdirSync(targetDir, { recursive: true });
      const hits = [];
      const srv = http.createServer((req, res) => {
        hits.push(`${req.method} ${req.url}`);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      const baseUrl = await listenOnLoopback(srv);
      try {
        const res = await wsmDaemon.stopRuntimeProcessesInDir(targetDir, { baseUrl, maxWaitMs: 500 });
        assert.equal(res.stopped, 0);
        assert.ok(hits.includes("GET /api/health"));
        assert.ok(hits.includes("POST /api/vm/stop"));
      } finally {
        await closeServer(srv);
      }
    });

    // 4. renameDirWithRetry tests
    await test("renameDirWithRetry recovers from transient EPERM and EBUSY", async () => {
      const codes = ["EPERM", "EBUSY"];
      let calls = 0;
      const delays = [];
      await optionalRunner.renameDirWithRetry("src", "dst", {
        attempts: 5,
        baseDelayMs: 100,
        renameFn: () => {
          calls += 1;
          if (codes.length > 0) {
            const err = new Error("locked");
            err.code = codes.shift();
            throw err;
          }
        },
        sleepFn: async (ms) => { delays.push(ms); },
      });
      assert.equal(calls, 3);
      assert.deepEqual(delays, [100, 200]);
    });

    await test("renameDirWithRetry throws friendly error after exhausting retries", async () => {
      let calls = 0;
      await assert.rejects(
        () => optionalRunner.renameDirWithRetry("src", "dst", {
          attempts: 3,
          baseDelayMs: 50,
          renameFn: () => {
            calls += 1;
            const err = new Error("still busy");
            err.code = "EBUSY";
            throw err;
          },
          sleepFn: async () => {},
        }),
        (err) => {
          assert.equal(err.code, "EBUSY");
          assert.equal(
            err.message,
            "Could not update the built-in engine because a file inside macos-runtime is still in use. Close any running macOS apps or folders inside macos-runtime and try again."
          );
          return true;
        }
      );
      assert.equal(calls, 3);
    });

    await test("renameDirWithRetry immediately rethrows non-retryable errors", async () => {
      let calls = 0;
      await assert.rejects(
        () => optionalRunner.renameDirWithRetry("src", "dst", {
          attempts: 5,
          baseDelayMs: 50,
          renameFn: () => {
            calls += 1;
            const err = new Error("missing");
            err.code = "ENOENT";
            throw err;
          },
          sleepFn: async () => {},
        }),
        (err) => err.code === "ENOENT"
      );
      assert.equal(calls, 1);
    });

    // 5. installBuiltInMacOsEngine update flow test
    await test("installBuiltInMacOsEngine updates existing destRoot and preserves user state", async () => {
      const sevenZip = paths.find7z();
      assert.ok(sevenZip, "Expected 7z.exe to be available for test archive creation");

      const destRoot = path.join(tmpHome, "macos-runtime");
      fs.mkdirSync(path.join(destRoot, "bin"), { recursive: true });
      fs.mkdirSync(path.join(destRoot, "runtime", "config"), { recursive: true });
      fs.mkdirSync(path.join(destRoot, "runtime", "apps"), { recursive: true });
      fs.writeFileSync(path.join(destRoot, "bin", "wsmd.exe"), "old-wsmd");
      fs.writeFileSync(path.join(destRoot, "bin", "wsm.exe"), "old-wsm");
      fs.writeFileSync(path.join(destRoot, "bin", "wsmlaunch.exe"), "old-launch");
      fs.writeFileSync(path.join(destRoot, "runtime", "config", "runtime-ready.json"), JSON.stringify({ ready: true }));
      fs.writeFileSync(path.join(destRoot, "runtime", "apps", "registered.json"), JSON.stringify([{ id: "com.example.App" }]));

      const pkgStage = path.join(tmpHome, "pkg-stage");
      fs.mkdirSync(path.join(pkgStage, "WSM-9.9.9-win64", "bin"), { recursive: true });
      fs.writeFileSync(path.join(pkgStage, "WSM-9.9.9-win64", "bin", "wsmd.exe"), "new-wsmd");
      fs.writeFileSync(path.join(pkgStage, "WSM-9.9.9-win64", "bin", "wsm.exe"), "new-wsm-9.9.9");
      fs.writeFileSync(path.join(pkgStage, "WSM-9.9.9-win64", "bin", "wsmlaunch.exe"), "new-launch");

      const zipPath = path.join(tmpHome, "WSM-9.9.9-win64.zip");
      execFileSync(sevenZip, ["a", "-tzip", zipPath, path.join(pkgStage, "WSM-9.9.9-win64")], { windowsHide: true });
      const zipBuf = fs.readFileSync(zipPath);
      const zipSha = crypto.createHash("sha256").update(zipBuf).digest("hex");

      const userAgents = [];
      const srv = http.createServer((req, res) => {
        userAgents.push(req.headers["user-agent"] || "");
        if (req.url === "/WSM-9.9.9-win64.zip.sha256") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end(`${zipSha}  WSM-9.9.9-win64.zip\n`);
          return;
        }
        if (req.url === "/WSM-9.9.9-win64.zip") {
          res.writeHead(200, {
            "Content-Type": "application/zip",
            "Content-Length": String(zipBuf.length),
          });
          res.end(zipBuf);
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const baseUrl = await listenOnLoopback(srv);
      const phases = [];
      const prevDisable = process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = "1";
      try {
        const res = await optionalRunner.installBuiltInMacOsEngine({
          destRoot,
          sevenZipPath: sevenZip,
          allowTestOrigin: true,
          releaseMeta: {
            tag: "v9.9.9",
            version: "9.9.9",
            portableZipName: "WSM-9.9.9-win64.zip",
            portableZipUrl: `${baseUrl}/WSM-9.9.9-win64.zip`,
            portableZipSize: zipBuf.length,
            portableSha256Url: `${baseUrl}/WSM-9.9.9-win64.zip.sha256`,
          },
          onProgress: (p) => phases.push({ phase: p.phase, percent: p.percent }),
        });

        assert.equal(res.ok, true);
        assert.equal(res.version, "9.9.9");
        assert.equal(res.verifiedSha256, true);
        assert.equal(fs.readFileSync(path.join(destRoot, "bin", "wsm.exe"), "utf8"), "new-wsm-9.9.9");
        assert.deepEqual(
          JSON.parse(fs.readFileSync(path.join(destRoot, "runtime", "config", "runtime-ready.json"), "utf8")),
          { ready: true }
        );
        assert.deepEqual(
          JSON.parse(fs.readFileSync(path.join(destRoot, "runtime", "apps", "registered.json"), "utf8")),
          [{ id: "com.example.App" }]
        );
        assert.ok(phases.some((p) => p.phase === "stopping" && p.percent === 84));
        assert.ok(phases.some((p) => p.phase === "ready" && p.percent === 100));
        const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "..", "package.json"), "utf8"));
        assert.ok(userAgents.length >= 2);
        assert.ok(userAgents.every((ua) => ua === `CrossMac/${pkg.version}`));
      } finally {
        if (prevDisable === undefined) delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
        else process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = prevDisable;
        await closeServer(srv);
      }
    });

    // 6. probeWsmHostReadiness tests
    await test("probeWsmHostReadiness reports feature-disabled with plain-English detail and raw detail", async () => {
      const res = await optionalRunner.probeWsmHostReadiness(tmpHome, {
        arch: "x64",
        ramGb: 32,
        freeDiskGb: 100,
        whpxDllPresent: true,
        vulkanDllPresent: true,
        wsmInfo: { wsmPath: "C:\\fake\\wsm.exe", wsmRoot: "C:\\fake", source: "embedded", provisioned: false },
        wsmApps: [],
        doctor: {
          ok: false,
          whpx: false,
          whpxError: "WHvGetCapability(HypervisorPresent) failed or false (hr=0x0)",
          vulkan: true,
          gpuName: "Test GPU",
          storageFreeGb: 100,
        },
        execFn: async () => ({
          stdout: JSON.stringify({
            hypervisorPresent: false,
            virtualizationFirmware: true,
            gpus: ["Test GPU"],
            vmcompute: "Stopped",
          }),
        }),
      });
      assert.equal(res.whpxStatus, "fail");
      assert.equal(res.whpxActionNeeded, true);
      assert.equal(res.whpxReason, "feature-disabled");
      assert.equal(res.whpxDetail, "Windows Hypervisor Platform is turned off (1-click fix below)");
      assert.equal(res.whpxRawDetail, "WHvGetCapability(HypervisorPresent) failed or false (hr=0x0)");
      assert.equal(res.overallReady, false);
    });

    await test("probeWsmHostReadiness reports bios-disabled when virtualizationFirmware is false", async () => {
      const res = await optionalRunner.probeWsmHostReadiness(tmpHome, {
        arch: "x64",
        ramGb: 32,
        freeDiskGb: 100,
        whpxDllPresent: true,
        vulkanDllPresent: true,
        wsmInfo: null,
        wsmApps: [],
        doctor: null,
        execFn: async () => ({
          stdout: JSON.stringify({
            hypervisorPresent: false,
            virtualizationFirmware: false,
            gpus: ["Test GPU"],
            vmcompute: "missing",
          }),
        }),
      });
      assert.equal(res.whpxStatus, "warn");
      assert.equal(res.whpxActionNeeded, true);
      assert.equal(res.whpxReason, "bios-disabled");
      assert.equal(res.whpxDetail, "Virtualization (VT-x / AMD-V) is off in BIOS/UEFI");
      assert.ok(res.whpxRawDetail.length > 0);
    });

    await test("probeWsmHostReadiness reports arm64 with whpxActionNeeded false", async () => {
      const res = await optionalRunner.probeWsmHostReadiness(tmpHome, {
        arch: "arm64",
        ramGb: 16,
        freeDiskGb: 80,
        whpxDllPresent: false,
        vulkanDllPresent: false,
        wsmInfo: null,
        wsmApps: [],
        doctor: null,
        execFn: async () => ({
          stdout: JSON.stringify({
            hypervisorPresent: false,
            virtualizationFirmware: null,
            gpus: [],
            vmcompute: "missing",
          }),
        }),
      });
      assert.equal(res.whpxStatus, "warn");
      assert.equal(res.whpxActionNeeded, false);
      assert.equal(res.whpxReason, "arm64");
    });

    await test("probeWsmHostReadiness reports ready when doctor verifies WHPX", async () => {
      const res = await optionalRunner.probeWsmHostReadiness(tmpHome, {
        arch: "x64",
        ramGb: 32,
        freeDiskGb: 100,
        whpxDllPresent: true,
        vulkanDllPresent: true,
        wsmInfo: { wsmPath: "C:\\fake\\wsm.exe", wsmRoot: "C:\\fake", source: "embedded", provisioned: false },
        wsmApps: [],
        doctor: {
          ok: true,
          whpx: true,
          whpxError: "",
          vulkan: true,
          gpuName: "Test GPU",
          storageFreeGb: 100,
        },
        execFn: async () => ({
          stdout: JSON.stringify({
            hypervisorPresent: true,
            virtualizationFirmware: true,
            gpus: ["Test GPU"],
            vmcompute: "Running",
          }),
        }),
      });
      assert.equal(res.whpxStatus, "ready");
      assert.equal(res.whpxActionNeeded, false);
      assert.equal(res.whpxReason, "ready");
      assert.equal(res.whpxRawDetail, "");
      assert.equal(res.overallReady, true);
    });

    // 7. Static wiring and hygiene checks
    await test("package.json, main.js, preload.js, and owned files are wired with zero em dashes", async () => {
      const root = path.resolve(__dirname, "..");
      const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
      assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
      const [maj, min, pat] = pkg.version.split(".").map(Number);
      const atLeast111 = maj > 1 || (maj === 1 && (min > 1 || (min === 1 && pat >= 1)));
      assert.equal(atLeast111, true, `Expected version >= 1.1.1, got ${pkg.version}`);

      const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
      assert.match(mainSrc, /ipcMain\.handle\("enable-windows-whpx"/);
      assert.match(mainSrc, /ipcMain\.handle\("open-windows-features"/);

      const preloadSrc = fs.readFileSync(path.join(root, "preload.js"), "utf8");
      assert.match(preloadSrc, /enableWindowsWhpx:\s*\(\)\s*=>\s*ipcRenderer\.invoke\("enable-windows-whpx"\)/);
      assert.match(preloadSrc, /openWindowsFeatures:\s*\(\)\s*=>\s*ipcRenderer\.invoke\("open-windows-features"\)/);

      const owned = [
        "engine/windows-os.js",
        "engine/wsm-daemon.js",
        "engine/optional-runner.js",
        "main.js",
        "preload.js",
        "package.json",
        "tests/test-v111-setup.js",
      ];
      for (const rel of owned) {
        const text = fs.readFileSync(path.join(root, rel), "utf8");
        assert.equal(text.includes("\u2014"), false, `Unexpected em dash in ${rel}`);
      }
      const optSrc = fs.readFileSync(path.join(root, "engine/optional-runner.js"), "utf8");
      assert.equal(optSrc.includes("CrossMac/1.1.0"), false, "Found stale CrossMac/1.1.0 User-Agent");
    });

    console.log(`\nALL ${passed} TESTS PASSED`);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
