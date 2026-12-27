"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "crossmac-v113-test-"));
process.env.CROSSMAC_HOME = tmpHome;
process.env.CROSSMAC_IGNORE_EXTERNAL_WSM = "1";
delete process.env.WSM_BIN;
delete process.env.WSM_LAUNCH_BIN;

const paths = require("../engine/paths");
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

function writeBinStubs(rootDir, { wsmd = true, wsm = true, launcher = true, tag = "stub" } = {}) {
  const binDir = path.join(rootDir, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  if (wsmd) fs.writeFileSync(path.join(binDir, "wsmd.exe"), `${tag}-wsmd`);
  if (wsm) fs.writeFileSync(path.join(binDir, "wsm.exe"), `${tag}-wsm`);
  if (launcher) fs.writeFileSync(path.join(binDir, "wsmlaunch.exe"), `${tag}-launch`);
  return {
    wsmPath: wsm ? path.join(binDir, "wsm.exe") : null,
    launcherPath: launcher ? path.join(binDir, "wsmlaunch.exe") : null,
    wsmdPath: path.join(binDir, "wsmd.exe"),
  };
}

async function main() {
  const prevWsmBin = process.env.WSM_BIN;
  const prevWsmLaunchBin = process.env.WSM_LAUNCH_BIN;
  try {
    await test("makeWsmInfo reports runtimeMissingVm: true and provisioned: false when runtime-ready.json exists without vm.toml", async () => {
      const root = path.join(tmpHome, "wsm-missing-vm");
      const bins = writeBinStubs(root, { wsmd: true, wsm: true, launcher: true });
      const cfgDir = path.join(root, "runtime", "config");
      fs.mkdirSync(cfgDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));

      const info = optionalRunner.makeWsmInfo({
        wsmPath: bins.wsmPath,
        launcherPath: bins.launcherPath,
        wsmRoot: root,
        source: "embedded",
      });
      assert.equal(info.wsmdExists, true);
      assert.equal(info.engineIncomplete, false);
      assert.equal(info.readyMarkerExists, true);
      assert.equal(info.vmExists, false);
      assert.equal(info.runtimeMissingVm, true);
      assert.equal(info.provisioned, false);
      assert.equal(info.storagePath, path.join(root, "runtime", "reims-ctl"));
    });

    await test("makeWsmInfo reports engineIncomplete: true and provisioned: false when wsmd.exe is missing", async () => {
      const root = path.join(tmpHome, "wsm-missing-wsmd");
      const bins = writeBinStubs(root, { wsmd: false, wsm: true, launcher: true });
      const cfgDir = path.join(root, "runtime", "config");
      const vmDir = path.join(root, "runtime", "reims-ctl", "vms", "wsm-default");
      fs.mkdirSync(cfgDir, { recursive: true });
      fs.mkdirSync(vmDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));
      fs.writeFileSync(path.join(vmDir, "vm.toml"), "name = 'wsm-default'\n");

      const info = optionalRunner.makeWsmInfo({
        wsmPath: bins.wsmPath,
        launcherPath: bins.launcherPath,
        wsmRoot: root,
        source: "embedded",
      });
      assert.equal(info.wsmdExists, false);
      assert.equal(info.engineIncomplete, true);
      assert.equal(info.vmExists, true);
      assert.equal(info.runtimeMissingVm, false);
      assert.equal(info.provisioned, false);
    });

    await test("makeWsmInfo reports provisioned: true when wsmd.exe, runtime-ready.json, and vm.toml exist through a junction", async () => {
      const root = path.join(tmpHome, "wsm-junction-ready");
      const extStorage = path.join(tmpHome, "ext-storage-ready");
      const extVms = path.join(extStorage, "vms");
      const extVm = path.join(extVms, "custom-vm");
      fs.mkdirSync(extVm, { recursive: true });
      fs.writeFileSync(path.join(extVm, "vm.toml"), "name = 'custom-vm'\n");

      const bins = writeBinStubs(root, { wsmd: true, wsm: true, launcher: true });
      const cfgDir = path.join(root, "runtime", "config");
      fs.mkdirSync(cfgDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "storage-path.txt"), `${extStorage}\n`);
      fs.writeFileSync(path.join(cfgDir, "runtime-ready.json"), JSON.stringify({ ready: true, vm: "custom-vm" }));

      const vmsLinkParent = path.join(root, "runtime", "reims-ctl");
      fs.mkdirSync(vmsLinkParent, { recursive: true });
      fs.symlinkSync(extVms, path.join(vmsLinkParent, "vms"), "junction");

      const info = optionalRunner.makeWsmInfo({
        wsmPath: bins.wsmPath,
        launcherPath: bins.launcherPath,
        wsmRoot: root,
        source: "embedded",
      });
      assert.equal(info.wsmdExists, true);
      assert.equal(info.engineIncomplete, false);
      assert.equal(info.readyMarkerExists, true);
      assert.equal(info.vmExists, true);
      assert.equal(info.runtimeMissingVm, false);
      assert.equal(info.storagePath, extStorage);
      assert.equal(info.provisioned, true);
    });

    await test("makeWsmInfo resolves vm.toml from vms.toml dir entry", async () => {
      const root = path.join(tmpHome, "wsm-vmstoml-only");
      const externalVm = path.join(tmpHome, "elsewhere-vm", "my-vm");
      fs.mkdirSync(externalVm, { recursive: true });
      fs.writeFileSync(path.join(externalVm, "vm.toml"), "name = 'my-vm'\n");

      const bins = writeBinStubs(root, { wsmd: true, wsm: true, launcher: true });
      const cfgReimsDir = path.join(root, "runtime", "config", "reims-ctl");
      fs.mkdirSync(cfgReimsDir, { recursive: true });
      fs.writeFileSync(path.join(root, "runtime", "config", "runtime-ready.json"), JSON.stringify({ vm: "my-vm" }));
      fs.writeFileSync(path.join(cfgReimsDir, "vms.toml"), `[[vm]]\nname = 'my-vm'\ndir = '${externalVm}'\n`);

      const info = optionalRunner.makeWsmInfo({
        wsmPath: bins.wsmPath,
        launcherPath: bins.launcherPath,
        wsmRoot: root,
        source: "embedded",
      });
      assert.equal(info.vmExists, true);
      assert.equal(info.provisioned, true);
    });

    await test("safeRemoveDirPreservingJunctionTargets removes directory and junction without deleting target files", async () => {
      const targetDir = path.join(tmpHome, "junction-target-keep");
      const nestedTarget = path.join(targetDir, "vms", "wsm-default");
      fs.mkdirSync(nestedTarget, { recursive: true });
      const keepFile = path.join(nestedTarget, "disk.img");
      fs.writeFileSync(keepFile, "precious-vm-data");

      const wrapper = path.join(tmpHome, "dir-with-junction");
      const subDir = path.join(wrapper, "runtime", "reims-ctl");
      fs.mkdirSync(subDir, { recursive: true });
      fs.writeFileSync(path.join(wrapper, "regular.txt"), "delete-me");
      fs.symlinkSync(targetDir, path.join(subDir, "vms"), "junction");

      optionalRunner.safeRemoveDirPreservingJunctionTargets(wrapper);

      assert.equal(fs.existsSync(wrapper), false);
      assert.equal(fs.existsSync(keepFile), true);
      assert.equal(fs.readFileSync(keepFile, "utf8"), "precious-vm-data");
    });

    await test("reconcileWsmRuntimeStorage repairs missing/broken junctions and rewrites stale vms.toml", async () => {
      const wsmRoot = path.join(tmpHome, "wsm-reconcile");
      const storage = path.join(tmpHome, "wsm-reconcile-storage");
      fs.mkdirSync(path.join(storage, "vms", "wsm-default"), { recursive: true });
      fs.mkdirSync(path.join(storage, "installers"), { recursive: true });
      fs.mkdirSync(path.join(storage, "tmp"), { recursive: true });
      fs.writeFileSync(path.join(storage, "vms", "wsm-default", "vm.toml"), "name = 'wsm-default'\n");
      fs.writeFileSync(path.join(storage, "installers", "base.ipsw"), "keep-ipsw");
      fs.writeFileSync(path.join(storage, "tmp", "cache.bin"), "keep-tmp");

      const cfgDir = path.join(wsmRoot, "runtime", "config");
      const cfgReimsDir = path.join(cfgDir, "reims-ctl");
      fs.mkdirSync(cfgReimsDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "storage-path.txt"), storage);

      // Create a broken junction for cache/tmp to verify repair.
      const deadTarget = path.join(tmpHome, "does-not-exist-target");
      fs.mkdirSync(path.join(wsmRoot, "cache"), { recursive: true });
      fs.symlinkSync(deadTarget, path.join(wsmRoot, "cache", "tmp"), "junction");

      const staleDir = "C:\\Users\\Demo\\AppData\\Local\\Programs\\WSM\\runtime\\reims-ctl\\vms\\wsm-default";
      const vmsTomlPath = path.join(cfgReimsDir, "vms.toml");
      fs.writeFileSync(
        vmsTomlPath,
        `[[vm]]\nname = 'wsm-default'\ndir = '${staleDir}'\n`,
        "utf8"
      );

      const res = optionalRunner.reconcileWsmRuntimeStorage(wsmRoot);
      assert.equal(res.rewroteVmsToml, true);
      assert.equal(res.repairedJunctions.length, 3);

      for (const rel of [
        path.join("runtime", "reims-ctl", "vms"),
        path.join("runtime", "reims-ctl", "installers"),
        path.join("cache", "tmp"),
      ]) {
        const full = path.join(wsmRoot, rel);
        assert.equal(fs.lstatSync(full).isSymbolicLink(), true, `${rel} should be a junction`);
      }

      const expectedDir = path.join(wsmRoot, "runtime", "reims-ctl", "vms", "wsm-default");
      const updatedToml = fs.readFileSync(vmsTomlPath, "utf8");
      assert.equal(updatedToml.includes("Programs\\WSM"), false);
      assert.equal(updatedToml.includes(`dir = '${expectedDir}'`), true);
      assert.equal(fs.readFileSync(path.join(storage, "installers", "base.ipsw"), "utf8"), "keep-ipsw");
      assert.equal(fs.readFileSync(path.join(storage, "tmp", "cache.bin"), "utf8"), "keep-tmp");
    });

    await test("installBuiltInMacOsEngine preserves junctions, cache/tmp, cache/reims-util, reconciles vms.toml, and cleans stale siblings", async () => {
      const sevenZip = paths.find7z();
      assert.ok(sevenZip, "Expected 7z.exe to be available");

      const destRoot = path.join(tmpHome, "macos-runtime");
      const extStorage = path.join(tmpHome, "engine-ext-storage");
      fs.mkdirSync(path.join(extStorage, "vms", "wsm-default"), { recursive: true });
      fs.mkdirSync(path.join(extStorage, "installers"), { recursive: true });
      fs.mkdirSync(path.join(extStorage, "tmp"), { recursive: true });
      fs.writeFileSync(path.join(extStorage, "vms", "wsm-default", "vm.toml"), "name = 'wsm-default'\n");
      const extDisk = path.join(extStorage, "vms", "wsm-default", "disk.img");
      fs.writeFileSync(extDisk, "do-not-delete");

      writeBinStubs(destRoot, { wsmd: true, wsm: true, launcher: true, tag: "old" });
      fs.mkdirSync(path.join(destRoot, "runtime", "config", "reims-ctl"), { recursive: true });
      fs.mkdirSync(path.join(destRoot, "runtime", "apps"), { recursive: true });
      fs.mkdirSync(path.join(destRoot, "runtime", "reims-ctl"), { recursive: true });
      fs.mkdirSync(path.join(destRoot, "cache", "reims-util"), { recursive: true });
      fs.writeFileSync(path.join(destRoot, "cache", "reims-util", "tool.bin"), "keep-util");
      fs.writeFileSync(path.join(destRoot, "runtime", "config", "storage-path.txt"), extStorage);
      fs.writeFileSync(path.join(destRoot, "runtime", "config", "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));
      fs.writeFileSync(
        path.join(destRoot, "runtime", "config", "reims-ctl", "vms.toml"),
        "[[vm]]\nname = 'wsm-default'\ndir = 'C:\\Users\\Demo\\AppData\\Local\\Programs\\WSM\\runtime\\reims-ctl\\vms\\wsm-default'\n"
      );
      fs.symlinkSync(path.join(extStorage, "vms"), path.join(destRoot, "runtime", "reims-ctl", "vms"), "junction");
      fs.symlinkSync(path.join(extStorage, "installers"), path.join(destRoot, "runtime", "reims-ctl", "installers"), "junction");
      fs.symlinkSync(path.join(extStorage, "tmp"), path.join(destRoot, "cache", "tmp"), "junction");

      // Create stale sibling dirs with a junction inside to confirm safe cleanup.
      const stalePrev = `${destRoot}.prev-stale-123`;
      fs.mkdirSync(stalePrev, { recursive: true });
      fs.symlinkSync(path.join(extStorage, "vms"), path.join(stalePrev, "vms-link"), "junction");
      const staleStage = `${destRoot}.staging-stale-456`;
      fs.mkdirSync(staleStage, { recursive: true });
      fs.writeFileSync(path.join(staleStage, "junk.txt"), "remove");

      const pkgStage = path.join(tmpHome, "pkg-v113");
      writeBinStubs(path.join(pkgStage, "WSM-1.1.3-win64"), { wsmd: true, wsm: true, launcher: true, tag: "v113" });
      const zipPath = path.join(tmpHome, "WSM-1.1.3-win64.zip");
      execFileSync(sevenZip, ["a", "-tzip", zipPath, path.join(pkgStage, "WSM-1.1.3-win64")], { windowsHide: true });
      const zipBuf = fs.readFileSync(zipPath);
      const zipSha = crypto.createHash("sha256").update(zipBuf).digest("hex");

      const userAgents = [];
      const srv = http.createServer((req, res) => {
        userAgents.push(req.headers["user-agent"] || "");
        if (req.url === "/WSM-1.1.3-win64.zip.sha256") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end(`${zipSha}  WSM-1.1.3-win64.zip\n`);
          return;
        }
        if (req.url === "/WSM-1.1.3-win64.zip") {
          res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": String(zipBuf.length) });
          res.end(zipBuf);
          return;
        }
        res.writeHead(404);
        res.end();
      });
      const baseUrl = await listenOnLoopback(srv);
      try {
        const res = await optionalRunner.installBuiltInMacOsEngine({
          destRoot,
          sevenZipPath: sevenZip,
          allowTestOrigin: true,
          releaseMeta: {
            tag: "v1.1.3",
            version: "1.1.3",
            portableZipName: "WSM-1.1.3-win64.zip",
            portableZipUrl: `${baseUrl}/WSM-1.1.3-win64.zip`,
            portableZipSize: zipBuf.length,
            portableSha256Url: `${baseUrl}/WSM-1.1.3-win64.zip.sha256`,
          },
        });
        assert.equal(res.ok, true);
        assert.equal(fs.readFileSync(path.join(destRoot, "bin", "wsmd.exe"), "utf8"), "v113-wsmd");
        assert.equal(fs.readFileSync(path.join(destRoot, "bin", "wsm.exe"), "utf8"), "v113-wsm");
        assert.equal(fs.readFileSync(path.join(destRoot, "bin", "wsmlaunch.exe"), "utf8"), "v113-launch");
        assert.equal(fs.readFileSync(extDisk, "utf8"), "do-not-delete");
        assert.equal(fs.readFileSync(path.join(destRoot, "cache", "reims-util", "tool.bin"), "utf8"), "keep-util");
        assert.equal(fs.lstatSync(path.join(destRoot, "cache", "tmp")).isSymbolicLink(), true);
        assert.equal(fs.existsSync(stalePrev), false);
        assert.equal(fs.existsSync(staleStage), false);

        const tomlAfter = fs.readFileSync(path.join(destRoot, "runtime", "config", "reims-ctl", "vms.toml"), "utf8");
        assert.equal(tomlAfter.includes("Programs\\WSM"), false);
        assert.equal(
          tomlAfter.includes(`dir = '${path.join(destRoot, "runtime", "reims-ctl", "vms", "wsm-default")}'`),
          true
        );
        assert.ok(userAgents.length >= 2);
        assert.ok(userAgents.every((ua) => ua === "CrossMac/1.1.3"));
      } finally {
        await closeServer(srv);
      }
    });

    await test("launchOptionalRunner fails fast with needsEngineRepair when wsmd.exe is missing", async () => {
      const root = path.join(tmpHome, "launch-missing-wsmd");
      const bins = writeBinStubs(root, { wsmd: false, wsm: true, launcher: true });
      process.env.WSM_BIN = bins.wsmPath;
      process.env.WSM_LAUNCH_BIN = bins.launcherPath;

      const dummyDmg = path.join(tmpHome, "Sample.dmg");
      fs.writeFileSync(dummyDmg, "dummy");

      const res = await optionalRunner.launchOptionalRunner(dummyDmg, {
        enabled: true,
        provider: "wsm",
        customCommand: "",
      });
      assert.equal(res.ok, false);
      assert.equal(res.needsEngineRepair, true);
      assert.match(res.error, /Repair Built-in Engine/i);
    });

    await test("launchOptionalRunner fails fast with needsProvisioning when vm.toml is missing", async () => {
      const root = path.join(tmpHome, "launch-missing-vm");
      const bins = writeBinStubs(root, { wsmd: true, wsm: true, launcher: true });
      const cfgDir = path.join(root, "runtime", "config");
      fs.mkdirSync(cfgDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));
      process.env.WSM_BIN = bins.wsmPath;
      process.env.WSM_LAUNCH_BIN = bins.launcherPath;

      const dummyDmg = path.join(tmpHome, "Sample.dmg");
      fs.writeFileSync(dummyDmg, "dummy");

      const res = await optionalRunner.launchOptionalRunner(dummyDmg, {
        enabled: true,
        provider: "wsm",
        customCommand: "",
      });
      assert.equal(res.ok, false);
      assert.equal(res.needsProvisioning, true);
      assert.match(res.error, /No macOS VM disk was found/i);

      // Verify getSystemAppsCatalog surfaces the same honest fields.
      const cat = optionalRunner.getSystemAppsCatalog();
      assert.equal(cat.engineInstalled, true);
      assert.equal(cat.provisioned, false);
      assert.equal(cat.wsmdExists, true);
      assert.equal(cat.engineIncomplete, false);
      assert.equal(cat.runtimeMissingVm, true);
      assert.equal(cat.vmExists, false);
      assert.equal(cat.storagePath, path.join(root, "runtime", "reims-ctl"));
    });

    await test("cancelOptionalRunner aborts a long-running child cleanly in < 2s", async () => {
      delete process.env.WSM_BIN;
      delete process.env.WSM_LAUNCH_BIN;

      const dummyTarget = path.join(tmpHome, "sleep-target.dmg");
      fs.writeFileSync(dummyTarget, "dummy");
      const nodeExe = process.execPath;
      const customCmd = `"${nodeExe}" -e "console.log('STARTED'); setTimeout(() => process.exit(0), 30000)" "{path}"`;

      let markStarted;
      const startedPromise = new Promise((resolve) => { markStarted = resolve; });
      const pending = optionalRunner.launchOptionalRunner(
        dummyTarget,
        { enabled: true, provider: "custom", customCommand: customCmd },
        (chunk) => {
          if (String(chunk || "").includes("STARTED")) markStarted();
        }
      );

      await Promise.race([
        startedPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error("Child did not start in time")), 8000)),
      ]);
      const cancelStartedAt = Date.now();
      const cancelRes = optionalRunner.cancelOptionalRunner();
      assert.deepEqual(cancelRes, { ok: true, canceled: true });

      const launchRes = await pending;
      const elapsed = Date.now() - cancelStartedAt;
      assert.equal(launchRes.ok, false);
      assert.equal(launchRes.canceled, true);
      assert.equal(launchRes.error, "Canceled by user.");
      assert.ok(elapsed < 2000, `Expected cancel resolution in < 2000ms, got ${elapsed}ms`);

      const idleCancel = optionalRunner.cancelOptionalRunner();
      assert.deepEqual(idleCancel, { ok: true, canceled: false });
    });

    await test("launchOptionalRunner respects launchTimeoutMs guard", async () => {
      const dummyTarget = path.join(tmpHome, "timeout-target.dmg");
      fs.writeFileSync(dummyTarget, "dummy");
      const nodeExe = process.execPath;
      const customCmd = `"${nodeExe}" -e "setTimeout(() => process.exit(0), 30000)" "{path}"`;

      const res = await optionalRunner.launchOptionalRunner(
        dummyTarget,
        { enabled: true, provider: "custom", customCommand: customCmd },
        () => {},
        { launchTimeoutMs: 200 }
      );
      assert.equal(res.ok, false);
      assert.equal(res.timedOut, true);
    });

    await test("v1.1.3 wiring, User-Agent, syntax checks, and zero em dashes", async () => {
      const root = path.resolve(__dirname, "..");
      const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
      assert.equal(pkg.version, "1.1.3");

      const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
      assert.match(mainSrc, /ipcMain\.handle\("cancel-optional-runner"/);

      const preloadSrc = fs.readFileSync(path.join(root, "preload.js"), "utf8");
      assert.match(preloadSrc, /cancelOptionalRunner:\s*\(\)\s*=>\s*ipcRenderer\.invoke\("cancel-optional-runner"\)/);

      const optSrc = fs.readFileSync(path.join(root, "engine", "optional-runner.js"), "utf8");
      assert.equal(optSrc.includes("CrossMac/1.1.2"), false, "Found stale CrossMac/1.1.2 User-Agent");
      assert.ok(optSrc.includes("CrossMac/1.1.3"), "Expected CrossMac/1.1.3 User-Agent");

      const owned = [
        "engine/optional-runner.js",
        "engine/wsm-daemon.js",
        "main.js",
        "preload.js",
        "package.json",
        "tests/test-v113-core-fixes.js",
      ];
      for (const rel of owned) {
        const full = path.join(root, rel);
        if (rel.endsWith(".js")) {
          execFileSync(process.execPath, ["--check", full], { windowsHide: true });
        }
        const text = fs.readFileSync(full, "utf8");
        assert.equal(text.includes("\u2014"), false, `Unexpected em dash in ${rel}`);
      }
    });

    console.log(`\nALL ${passed} TESTS PASSED`);
  } finally {
    if (prevWsmBin === undefined) delete process.env.WSM_BIN;
    else process.env.WSM_BIN = prevWsmBin;
    if (prevWsmLaunchBin === undefined) delete process.env.WSM_LAUNCH_BIN;
    else process.env.WSM_LAUNCH_BIN = prevWsmLaunchBin;
    optionalRunner.safeRemoveDirPreservingJunctionTargets(tmpHome);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
