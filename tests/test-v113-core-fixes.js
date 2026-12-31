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
const wsmDaemon = require("../engine/wsm-daemon");
const bottles = require("../engine/bottles");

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
      const prevDisable = process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = "1";
      try {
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
      } finally {
        if (prevDisable === undefined) delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
        else process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = prevDisable;
      }
    });

    await test("makeWsmInfo falls back to CrossMac bundled wsmd.exe when runtime bin/wsmd.exe is missing", async () => {
      const prevDisable = process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      try {
        const bundledWsmd = paths.findBundledMacOsEngineBin("wsmd.exe");
        assert.ok(bundledWsmd, "Expected bundled resources/tools/macos-engine/wsmd.exe to exist");

        const root = path.join(tmpHome, "wsm-uses-bundled-wsmd");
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
        assert.equal(info.wsmdExists, true);
        assert.equal(info.engineIncomplete, false);
        assert.equal(info.bundledEngineUsed, true);
        assert.equal(info.wsmdPath, bundledWsmd);
        assert.equal(info.provisioned, true);
      } finally {
        if (prevDisable === undefined) delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
        else process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = prevDisable;
      }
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
      const prevDisable = process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = "1";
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
        const expectedUa = `CrossMac/${JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).version}`;
        assert.ok(userAgents.length >= 2);
        assert.ok(userAgents.every((ua) => ua === expectedUa), `Expected ${expectedUa}, got ${userAgents.join(", ")}`);
      } finally {
        if (prevDisable === undefined) delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
        else process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = prevDisable;
        await closeServer(srv);
      }
    });

    await test("launchOptionalRunner fails fast with needsEngineRepair when wsmd.exe is missing", async () => {
      const prevDisable = process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = "1";
      try {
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
      } finally {
        if (prevDisable === undefined) delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
        else process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = prevDisable;
      }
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

    await test("installAppViaWsmd handles real wsmd schema, ignores stale job IDs, and reports errors cleanly", async () => {
      let pollCount = 0;
      const logs = [];
      let currentMode = "success";
      const srv = http.createServer((req, res) => {
        if (req.method === "POST" && req.url === "/api/apps/install") {
          req.resume();
          req.on("end", () => {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, job: currentMode === "success" ? 7 : 8 }));
          });
          return;
        }
        if (req.method === "GET" && req.url === "/api/apps/install/status") {
          pollCount += 1;
          res.writeHead(200, { "Content-Type": "application/json" });
          if (currentMode === "success") {
            if (pollCount === 1) {
              res.end(JSON.stringify({ job: 6, running: false, done: true, ok: true, stage: "Stale" }));
            } else if (pollCount === 2) {
              res.end(JSON.stringify({ job: 7, running: true, done: false, percent: 45, stage: "Opening disk image" }));
            } else {
              res.end(JSON.stringify({
                job: 7,
                running: false,
                done: true,
                ok: true,
                percent: 100,
                stage: "Finishing",
                apps: [{ id: "app.vela.browser", name: "Vela" }],
              }));
            }
          } else {
            res.end(JSON.stringify({
              job: 8,
              running: false,
              done: true,
              ok: false,
              error: "Apple silicon only",
            }));
          }
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const okRes = await wsmDaemon.installAppViaWsmd("C:\\Temp\\Vela.dmg", {
          baseUrl,
          pollIntervalMs: 15,
          timeoutMs: 3000,
          onLog: (chunk) => logs.push(String(chunk)),
        });
        assert.equal(okRes.ok, true);
        assert.equal(okRes.opens, true);
        assert.deepEqual(okRes.apps, [{ id: "app.vela.browser", name: "Vela" }]);
        assert.ok(pollCount >= 3);
        assert.ok(logs.some((l) => l.includes("Opening disk image (45%)")));
        assert.equal(logs.some((l) => l.includes("Stale")), false);

        currentMode = "fail";
        const failRes = await wsmDaemon.installAppViaWsmd("C:\\Temp\\ArmOnly.dmg", {
          baseUrl,
          pollIntervalMs: 15,
          timeoutMs: 3000,
        });
        assert.equal(failRes.ok, false);
        assert.equal(failRes.error, "Apple silicon only");
      } finally {
        await closeServer(srv);
      }
    });

    await test("setVmGraphics sends JSON mode payload with application/json content-type", async () => {
      let capturedBody = "";
      let capturedCt = "";
      const srv = http.createServer((req, res) => {
        if (req.method === "POST" && req.url === "/api/settings/graphics") {
          capturedCt = String(req.headers["content-type"] || "");
          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", () => {
            capturedBody = Buffer.concat(chunks).toString("utf8");
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, mode: "vmware-svga" }));
          });
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const res = await wsmDaemon.setVmGraphics("vmware-svga", { baseUrl });
        assert.equal(res.ok, true);
        assert.equal(res.mode, "vmware-svga");
        assert.match(capturedCt, /^application\/json/i);
        assert.deepEqual(JSON.parse(capturedBody), { mode: "vmware-svga" });
      } finally {
        await closeServer(srv);
      }
    });

    await test("getWsmDaemonSnapshot, getProvisionStatus, checkAppViaWsmd, addBuiltinAppViaWsmd, and compactVmViaWsmd parse real responses", async () => {
      let builtinBody = "";
      let checkBody = "";
      let compactCalled = false;
      const srv = http.createServer((req, res) => {
        const sendJson = (obj) => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(obj));
        };
        if (req.method === "GET" && req.url === "/api/health") return sendJson({ ok: true });
        if (req.method === "GET" && req.url === "/api/vm/status") return sendJson({ state: "ready", ram_mb: 8192 });
        if (req.method === "GET" && req.url === "/api/provision/status") return sendJson({ vm_exists: true, running: false });
        if (req.method === "GET" && req.url === "/api/windows") return sendJson([{ title: "Safari", id: 1 }]);
        if (req.method === "GET" && req.url === "/api/settings/desktop-mode") return sendJson({ enabled: false });
        if (req.method === "GET" && req.url === "/api/settings/resources") return sendJson({ cpus: 4, memory_mib: 8192 });
        if (req.method === "GET" && req.url === "/api/settings/graphics") return sendJson({ mode: "reims-vgpu" });
        if (req.method === "GET" && req.url === "/api/apps") return sendJson([{ id: "com.apple.Safari", name: "Safari" }]);
        if (req.method === "GET" && req.url === "/api/apps/install/status") {
          return sendJson({ job: 12, running: false, done: true, ok: true, stage: "Finishing", apps: [{ id: "com.apple.finder", name: "Finder" }] });
        }
        if (req.method === "GET" && req.url === "/api/setup/progress") return sendJson({ state: "idle" });
        if (req.method === "POST" && req.url === "/api/apps/add-builtin") {
          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", () => {
            builtinBody = Buffer.concat(chunks).toString("utf8");
            sendJson({ ok: true, job: 12 });
          });
          return;
        }
        if (req.method === "POST" && req.url === "/api/apps/check") {
          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", () => {
            checkBody = Buffer.concat(chunks).toString("utf8");
            sendJson({ ok: true, reason: "running", message: "App is running" });
          });
          return;
        }
        if (req.method === "POST" && req.url === "/api/vm/compact") {
          compactCalled = true;
          return sendJson({ ok: true });
        }
        res.writeHead(404);
        res.end();
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const snap = await wsmDaemon.getWsmDaemonSnapshot({ baseUrl });
        assert.equal(snap.serviceRunning, true);
        assert.deepEqual(snap.provisionStatus, { vm_exists: true, running: false });
        assert.deepEqual(snap.windows, [{ title: "Safari", id: 1 }]);
        assert.equal(snap.apps.length, 1);

        const prov = await wsmDaemon.getProvisionStatus({ baseUrl });
        assert.equal(prov.vm_exists, true);

        const wins = await wsmDaemon.getOpenWindows({ baseUrl });
        assert.equal(wins.length, 1);

        const chk = await wsmDaemon.checkAppViaWsmd("com.apple.Safari", { baseUrl });
        assert.equal(checkBody, "com.apple.Safari");
        assert.deepEqual(chk, { ok: true, reason: "running", message: "App is running" });

        const addRes = await wsmDaemon.addBuiltinAppViaWsmd("/System/Library/CoreServices/Finder.app", {
          baseUrl,
          pollIntervalMs: 10,
          timeoutMs: 2000,
        });
        assert.equal(builtinBody, "/System/Library/CoreServices/Finder.app");
        assert.equal(addRes.ok, true);
        assert.deepEqual(addRes.apps, [{ id: "com.apple.finder", name: "Finder" }]);

        const cmp = await wsmDaemon.compactVmViaWsmd({ baseUrl });
        assert.equal(cmp.ok, true);
        assert.equal(compactCalled, true);
      } finally {
        await closeServer(srv);
      }
    });

    await test("launchOptionalRunner and launchSystemApp enforce vm_exists and never spawn wsmlaunch.exe", async () => {
      const root = path.join(tmpHome, "wsm-daemon-only");
      const bins = writeBinStubs(root, { wsmd: true, wsm: true, launcher: true, tag: "not-a-pe" });
      const cfgDir = path.join(root, "runtime", "config");
      const vmDir = path.join(root, "runtime", "reims-ctl", "vms", "wsm-default");
      fs.mkdirSync(cfgDir, { recursive: true });
      fs.mkdirSync(vmDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));
      fs.writeFileSync(path.join(vmDir, "vm.toml"), "name = 'wsm-default'\n");
      process.env.WSM_BIN = bins.wsmPath;
      process.env.WSM_LAUNCH_BIN = bins.launcherPath;

      const dummyDmg = path.join(tmpHome, "Vela.dmg");
      fs.writeFileSync(dummyDmg, "dummy");

      let vmExists = false;
      const seen = { installed: 0, addedBuiltin: 0, launched: [] };
      let appsList = [];
      const srv = http.createServer((req, res) => {
        const sendJson = (obj) => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(obj));
        };
        if (req.method === "GET" && req.url === "/api/health") return sendJson({ ok: true });
        if (req.method === "GET" && req.url === "/api/provision/status") return sendJson({ vm_exists: vmExists });
        if (req.method === "GET" && req.url === "/api/apps") return sendJson(appsList);
        if (req.method === "POST" && req.url === "/api/apps/install") {
          seen.installed += 1;
          req.resume();
          req.on("end", () => sendJson({ ok: true, job: 21 }));
          return;
        }
        if (req.method === "POST" && req.url === "/api/apps/add-builtin") {
          seen.addedBuiltin += 1;
          req.resume();
          req.on("end", () => sendJson({ ok: true, job: 22 }));
          return;
        }
        if (req.method === "GET" && req.url === "/api/apps/install/status") {
          return sendJson({ job: 22, running: false, done: true, ok: true, stage: "Finishing", apps: [] });
        }
        if (req.method === "POST" && req.url === "/api/apps/launch") {
          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", () => {
            const bid = Buffer.concat(chunks).toString("utf8");
            seen.launched.push(bid);
            sendJson({ ok: true, dispatched: true, runtime_state: "ready" });
          });
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const missLaunch = await optionalRunner.launchOptionalRunner(
          dummyDmg,
          { enabled: true, provider: "wsm", customCommand: "" },
          () => {},
          { daemonBaseUrl: baseUrl, pollIntervalMs: 10 }
        );
        assert.equal(missLaunch.ok, false);
        assert.equal(missLaunch.needsProvisioning, true);
        assert.equal(missLaunch.daemon, true);

        const missSys = await optionalRunner.launchSystemApp("com.apple.Safari", () => {}, {
          daemonBaseUrl: baseUrl,
          pollIntervalMs: 10,
        });
        assert.equal(missSys.ok, false);
        assert.equal(missSys.needsProvisioning, true);
        assert.equal(missSys.daemon, true);

        vmExists = true;
        const sysRes = await optionalRunner.launchSystemApp("com.apple.Safari", () => {}, {
          daemonBaseUrl: baseUrl,
          pollIntervalMs: 10,
        });
        assert.equal(sysRes.ok, true);
        assert.equal(sysRes.daemon, true);
        assert.equal(seen.addedBuiltin, 1);
        assert.deepEqual(seen.launched, ["com.apple.Safari"]);

        appsList = [{ id: "app.vela.browser", name: "Vela" }];
        const regLaunch = await optionalRunner.launchOptionalRunner(
          dummyDmg,
          { enabled: true, provider: "wsm", customCommand: "" },
          () => {},
          { daemonBaseUrl: baseUrl, bundleId: "app.vela.browser", pollIntervalMs: 10 }
        );
        assert.equal(regLaunch.ok, true);
        assert.equal(regLaunch.daemon, true);
        assert.deepEqual(seen.launched, ["com.apple.Safari", "app.vela.browser"]);
        assert.equal(seen.installed, 0);
      } finally {
        await closeServer(srv);
        delete process.env.WSM_BIN;
        delete process.env.WSM_LAUNCH_BIN;
      }
    });

    await test("installBuiltInMacOsEngine falls back to in-place sync on EPERM rename and preserves junctions/state", async () => {
      const sevenZip = paths.find7z();
      assert.ok(sevenZip, "Expected 7z.exe to be available");

      const destRoot = path.join(tmpHome, "macos-runtime-eperm");
      const extStorage = path.join(tmpHome, "eperm-ext-storage");
      fs.mkdirSync(path.join(extStorage, "vms", "wsm-default"), { recursive: true });
      fs.mkdirSync(path.join(extStorage, "installers"), { recursive: true });
      fs.mkdirSync(path.join(extStorage, "tmp"), { recursive: true });
      fs.writeFileSync(path.join(extStorage, "vms", "wsm-default", "vm.toml"), "name = 'wsm-default'\n");
      const extDisk = path.join(extStorage, "vms", "wsm-default", "disk.img");
      fs.writeFileSync(extDisk, "keep-me-on-eperm");

      writeBinStubs(destRoot, { wsmd: true, wsm: true, launcher: true, tag: "old-eperm" });
      fs.mkdirSync(path.join(destRoot, "runtime", "config", "reims-ctl"), { recursive: true });
      fs.mkdirSync(path.join(destRoot, "runtime", "reims-ctl"), { recursive: true });
      fs.writeFileSync(path.join(destRoot, "runtime", "config", "storage-path.txt"), extStorage);
      fs.writeFileSync(path.join(destRoot, "runtime", "config", "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));
      fs.writeFileSync(
        path.join(destRoot, "runtime", "config", "reims-ctl", "vms.toml"),
        "[[vm]]\nname = 'wsm-default'\ndir = 'C:\\Users\\Demo\\AppData\\Local\\Programs\\WSM\\runtime\\reims-ctl\\vms\\wsm-default'\n"
      );
      fs.symlinkSync(path.join(extStorage, "vms"), path.join(destRoot, "runtime", "reims-ctl", "vms"), "junction");

      const pkgStage = path.join(tmpHome, "pkg-eperm");
      writeBinStubs(path.join(pkgStage, "WSM-1.1.4-win64"), { wsmd: true, wsm: true, launcher: true, tag: "v114" });
      const zipPath = path.join(tmpHome, "WSM-1.1.4-win64.zip");
      execFileSync(sevenZip, ["a", "-tzip", zipPath, path.join(pkgStage, "WSM-1.1.4-win64")], { windowsHide: true });
      const zipBuf = fs.readFileSync(zipPath);
      const zipSha = crypto.createHash("sha256").update(zipBuf).digest("hex");

      const srv = http.createServer((req, res) => {
        if (req.url === "/WSM-1.1.4-win64.zip.sha256") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end(`${zipSha}  WSM-1.1.4-win64.zip\n`);
          return;
        }
        if (req.url === "/WSM-1.1.4-win64.zip") {
          res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": String(zipBuf.length) });
          res.end(zipBuf);
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const baseUrl = await listenOnLoopback(srv);
      const prevDisable = process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = "1";
      try {
        const res = await optionalRunner.installBuiltInMacOsEngine({
          destRoot,
          sevenZipPath: sevenZip,
          allowTestOrigin: true,
          renameFn: () => {
            const err = new Error("EPERM: simulated lock");
            err.code = "EPERM";
            throw err;
          },
          releaseMeta: {
            tag: "v1.1.4",
            version: "1.1.4",
            portableZipName: "WSM-1.1.4-win64.zip",
            portableZipUrl: `${baseUrl}/WSM-1.1.4-win64.zip`,
            portableZipSize: zipBuf.length,
            portableSha256Url: `${baseUrl}/WSM-1.1.4-win64.zip.sha256`,
          },
        });
        assert.equal(res.ok, true);
        assert.equal(res.inPlaceFallback, true);
        assert.equal(fs.readFileSync(path.join(destRoot, "bin", "wsm.exe"), "utf8"), "v114-wsm");
        assert.equal(fs.readFileSync(path.join(destRoot, "bin", "wsmlaunch.exe"), "utf8"), "v114-launch");
        assert.equal(fs.readFileSync(extDisk, "utf8"), "keep-me-on-eperm");
        assert.deepEqual(
          JSON.parse(fs.readFileSync(path.join(destRoot, "runtime", "config", "runtime-ready.json"), "utf8")),
          { ready: true, vm: "wsm-default" }
        );
        const tomlAfter = fs.readFileSync(path.join(destRoot, "runtime", "config", "reims-ctl", "vms.toml"), "utf8");
        assert.equal(tomlAfter.includes("Programs\\WSM"), false);
        assert.ok(!fs.readdirSync(tmpHome).some((n) => n.startsWith("macos-runtime-eperm.staging-")));
      } finally {
        if (prevDisable === undefined) delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
        else process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = prevDisable;
        await closeServer(srv);
      }
    });

    await test("installBuiltInMacOsEngine reuses a SHA-256 verified cached download without re-fetching ZIP", async () => {
      const sevenZip = paths.find7z();
      assert.ok(sevenZip, "Expected 7z.exe to be available");

      const pkgStage = path.join(tmpHome, "pkg-cached");
      writeBinStubs(path.join(pkgStage, "WSM-1.1.5-win64"), { wsmd: true, wsm: true, launcher: true, tag: "v115" });
      const dlDir = path.join(paths.getHome(), "downloads");
      fs.mkdirSync(dlDir, { recursive: true });
      const cachedZip = path.join(dlDir, "WSM-1.1.5-win64.zip");
      execFileSync(sevenZip, ["a", "-tzip", cachedZip, path.join(pkgStage, "WSM-1.1.5-win64")], { windowsHide: true });
      const zipBuf = fs.readFileSync(cachedZip);
      const zipSha = crypto.createHash("sha256").update(zipBuf).digest("hex");

      let zipFetchCount = 0;
      const srv = http.createServer((req, res) => {
        if (req.url === "/WSM-1.1.5-win64.zip.sha256") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end(`${zipSha}  WSM-1.1.5-win64.zip\n`);
          return;
        }
        if (req.url === "/WSM-1.1.5-win64.zip") {
          zipFetchCount += 1;
          res.writeHead(500);
          res.end("Should not re-download cached ZIP");
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const baseUrl = await listenOnLoopback(srv);
      const destRoot = path.join(tmpHome, "macos-runtime-cached");
      const prevDisable = process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
      process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = "1";
      try {
        const res = await optionalRunner.installBuiltInMacOsEngine({
          destRoot,
          sevenZipPath: sevenZip,
          allowTestOrigin: true,
          releaseMeta: {
            tag: "v1.1.5",
            version: "1.1.5",
            portableZipName: "WSM-1.1.5-win64.zip",
            portableZipUrl: `${baseUrl}/WSM-1.1.5-win64.zip`,
            portableZipSize: zipBuf.length,
            portableSha256Url: `${baseUrl}/WSM-1.1.5-win64.zip.sha256`,
          },
        });
        assert.equal(res.ok, true);
        assert.equal(res.reusedDownload, true);
        assert.equal(zipFetchCount, 0);
        assert.equal(fs.readFileSync(path.join(destRoot, "bin", "wsm.exe"), "utf8"), "v115-wsm");
      } finally {
        if (prevDisable === undefined) delete process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE;
        else process.env.CROSSMAC_DISABLE_BUNDLED_ENGINE = prevDisable;
        await closeServer(srv);
      }
    });

    await test("wsmDaemon.sanitizeRuntimeText strips WSM branding in runtime messages", async () => {
      assert.equal(
        wsmDaemon.sanitizeRuntimeText("App can't run in WSM's macOS or WSM's runtime."),
        "App can't run in the macOS runtime or the macOS runtime."
      );
      assert.equal(
        wsmDaemon.sanitizeRuntimeText("WSM is bringing your apps over in WSM."),
        "CrossMac is bringing your apps over in CrossMac."
      );
    });

    await test("launchOptionalRunner auto-reinstalls when launch is not dispatched and check returns missing with local .dmg", async () => {
      const root = path.join(tmpHome, "wsm-auto-reinstall");
      const bins = writeBinStubs(root, { wsmd: true, wsm: true, launcher: true });
      const cfgDir = path.join(root, "runtime", "config");
      const vmDir = path.join(root, "runtime", "reims-ctl", "vms", "wsm-default");
      fs.mkdirSync(cfgDir, { recursive: true });
      fs.mkdirSync(vmDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));
      fs.writeFileSync(path.join(vmDir, "vm.toml"), "name = 'wsm-default'\n");

      const localDmg = path.join(tmpHome, "Vela-Test.dmg");
      fs.writeFileSync(localDmg, "dummy-dmg-bytes");

      const calls = [];
      let installPolls = 0;
      const srv = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          calls.push(`${req.method} ${req.url} ${body}`.trim());
          res.writeHead(200, { "Content-Type": "application/json" });
          if (req.url === "/api/health") {
            res.end(JSON.stringify({ ok: true }));
          } else if (req.url === "/api/provision/status") {
            res.end(JSON.stringify({ vm_exists: true }));
          } else if (req.url === "/api/apps") {
            res.end(JSON.stringify([{ id: "app.vela.browser", name: "Vela Browser", bundle_path: "/Applications/Vela.app" }]));
          } else if (req.url === "/api/apps/launch") {
            res.end(JSON.stringify({ ok: true, dispatched: false, runtime_state: "ready" }));
          } else if (req.url === "/api/apps/check") {
            res.end(JSON.stringify({ ok: true, reason: "missing", message: "Vela Browser is no longer installed in macOS." }));
          } else if (req.url === "/api/apps/install") {
            res.end(JSON.stringify({ ok: true, job: 7 }));
          } else if (req.url === "/api/apps/install/status") {
            installPolls += 1;
            res.end(JSON.stringify({
              job: 7,
              running: installPolls < 1,
              done: installPolls >= 1,
              ok: true,
              percent: 100,
              stage: "Vela Browser is installed",
              apps: [{ id: "app.vela.browser", name: "Vela Browser" }],
            }));
          } else {
            res.end(JSON.stringify({ ok: true }));
          }
        });
      });

      const baseUrl = await listenOnLoopback(srv);
      const prevWsmBinEnv = process.env.WSM_BIN;
      process.env.WSM_BIN = bins.wsmPath;
      try {
        const res = await optionalRunner.launchOptionalRunner(
          localDmg,
          { enabled: true, provider: "wsm" },
          () => {},
          { bundleId: "app.vela.browser", daemonBaseUrl: baseUrl, pollIntervalMs: 10 }
        );
        assert.equal(res.ok, true);
        assert.ok(calls.some((c) => c.startsWith("POST /api/apps/check app.vela.browser")));
        assert.ok(calls.some((c) => c.startsWith(`POST /api/apps/install ${localDmg}`)));
      } finally {
        if (prevWsmBinEnv === undefined) delete process.env.WSM_BIN;
        else process.env.WSM_BIN = prevWsmBinEnv;
        await closeServer(srv);
      }
    });

    await test("launchOptionalRunner reports appMissingInGuest when missing with no local .dmg", async () => {
      const root = path.join(tmpHome, "wsm-missing-no-dmg");
      const bins = writeBinStubs(root, { wsmd: true, wsm: true, launcher: true });
      const cfgDir = path.join(root, "runtime", "config");
      const vmDir = path.join(root, "runtime", "reims-ctl", "vms", "wsm-default");
      fs.mkdirSync(cfgDir, { recursive: true });
      fs.mkdirSync(vmDir, { recursive: true });
      fs.writeFileSync(path.join(cfgDir, "runtime-ready.json"), JSON.stringify({ ready: true, vm: "wsm-default" }));
      fs.writeFileSync(path.join(vmDir, "vm.toml"), "name = 'wsm-default'\n");

      const srv = http.createServer((req, res) => {
        req.on("data", () => {});
        req.on("end", () => {
          res.writeHead(200, { "Content-Type": "application/json" });
          if (req.url === "/api/health") res.end(JSON.stringify({ ok: true }));
          else if (req.url === "/api/provision/status") res.end(JSON.stringify({ vm_exists: true }));
          else if (req.url === "/api/apps") res.end(JSON.stringify([{ id: "com.eugmars825.camup", name: "CamUP", bundle_path: "/Applications/CamUP.app" }]));
          else if (req.url === "/api/apps/launch") res.end(JSON.stringify({ ok: true, dispatched: false, runtime_state: "ready" }));
          else if (req.url === "/api/apps/check") res.end(JSON.stringify({ ok: true, reason: "missing", message: "CamUP is no longer installed in macOS." }));
          else res.end(JSON.stringify({ ok: true }));
        });
      });

      const baseUrl = await listenOnLoopback(srv);
      const prevWsmBinEnv = process.env.WSM_BIN;
      process.env.WSM_BIN = bins.wsmPath;
      try {
        const res = await optionalRunner.launchOptionalRunner(
          "",
          { enabled: true, provider: "wsm" },
          () => {},
          { bundleId: "com.eugmars825.camup", daemonBaseUrl: baseUrl }
        );
        assert.equal(res.ok, false);
        assert.equal(res.appMissingInGuest, true);
        assert.equal(res.reason, "missing");
      } finally {
        if (prevWsmBinEnv === undefined) delete process.env.WSM_BIN;
        else process.env.WSM_BIN = prevWsmBinEnv;
        await closeServer(srv);
      }
    });

    await test("bottles.syncWsmAppsToBottles preserves local .dmg sourcePath and prunes missing guest apps", async () => {
      const localDmg = path.join(tmpHome, "vela-local.dmg");
      fs.writeFileSync(localDmg, "local-dmg");

      const velaDir = path.join(paths.bottlesDir(), "app.vela.browser");
      const ghostDir = path.join(paths.bottlesDir(), "com.example.ghost");
      fs.mkdirSync(velaDir, { recursive: true });
      fs.mkdirSync(ghostDir, { recursive: true });
      fs.writeFileSync(path.join(velaDir, "bottle.json"), JSON.stringify({
        id: "app.vela.browser",
        name: "Vela Browser",
        bundleId: "app.vela.browser",
        version: "0.3.0",
        launchMode: "external-runner",
        supportsNative: false,
        preferredMode: "external",
        sourcePath: localDmg,
        options: { wsmSynced: true },
      }));
      fs.writeFileSync(path.join(ghostDir, "bottle.json"), JSON.stringify({
        id: "com.example.ghost",
        name: "Ghost App",
        bundleId: "com.example.ghost",
        version: "1.0.0",
        launchMode: "external-runner",
        supportsNative: false,
        preferredMode: "external",
        sourcePath: "/Applications/Ghost.app",
        options: { wsmSynced: true },
      }));

      const removedIds = [];
      const srv = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          res.writeHead(200, { "Content-Type": "application/json" });
          if (req.url === "/api/health") {
            res.end(JSON.stringify({ ok: true }));
          } else if (req.url === "/api/vm/status") {
            res.end(JSON.stringify({ state: "ready", guest_connected: true }));
          } else if (req.url === "/api/apps") {
            res.end(JSON.stringify([
              { id: "app.vela.browser", name: "Vela Browser", version: "0.3.0", bundle_path: "/Applications/Vela.app" },
              { id: "com.example.ghost", name: "Ghost App", version: "1.0.0", bundle_path: "/Applications/Ghost.app" },
            ]));
          } else if (req.url === "/api/apps/check?quiet=1") {
            if (body === "com.example.ghost") {
              res.end(JSON.stringify({ ok: true, reason: "missing", message: "Ghost App is no longer installed in macOS." }));
            } else {
              res.end(JSON.stringify({ ok: true, reason: "running", message: "" }));
            }
          } else if (req.url === "/api/apps/remove") {
            removedIds.push(body);
            res.end(JSON.stringify({ ok: true }));
          } else {
            res.end(JSON.stringify({ ok: true }));
          }
        });
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const syncRes = await bottles.syncWsmAppsToBottles({ daemonBaseUrl: baseUrl });
        assert.equal(syncRes.ok, true);
        assert.equal(syncRes.prunedMissing, 1);
        assert.deepEqual(syncRes.missingIds, ["com.example.ghost"]);
        assert.deepEqual(removedIds, ["com.example.ghost"]);

        const velaMeta = JSON.parse(fs.readFileSync(path.join(velaDir, "bottle.json"), "utf8"));
        assert.equal(velaMeta.sourcePath, localDmg);
        assert.equal(velaMeta.guestBundlePath, "/Applications/Vela.app");
        assert.equal(velaMeta.options.missingInGuest, false);

        const ghostMeta = JSON.parse(fs.readFileSync(path.join(ghostDir, "bottle.json"), "utf8"));
        assert.equal(ghostMeta.options.missingInGuest, true);
      } finally {
        await closeServer(srv);
      }
    });

    await test("v1.2.1+ wiring, dynamic User-Agent, syntax checks, and zero em dashes", async () => {
      const root = path.resolve(__dirname, "..");
      const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
      assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
      const [maj, min, pat] = pkg.version.split(".").map(Number);
      const atLeast121 = maj > 1 || (maj === 1 && (min > 2 || (min === 2 && pat >= 1)));
      assert.equal(atLeast121, true, `Expected version >= 1.2.1, got ${pkg.version}`);

      const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
      assert.match(mainSrc, /ipcMain\.handle\("cancel-optional-runner"/);

      const preloadSrc = fs.readFileSync(path.join(root, "preload.js"), "utf8");
      assert.match(preloadSrc, /cancelOptionalRunner:\s*\(\)\s*=>\s*ipcRenderer\.invoke\("cancel-optional-runner"\)/);

      const optSrc = fs.readFileSync(path.join(root, "engine", "optional-runner.js"), "utf8");
      assert.equal(optionalRunner.CROSSMAC_USER_AGENT, `CrossMac/${pkg.version}`);
      assert.equal(/CrossMac\/\d+\.\d+\.\d+/.test(optSrc), false, "Found hardcoded CrossMac semver User-Agent in optional-runner.js");

      const owned = [
        "engine/optional-runner.js",
        "engine/wsm-daemon.js",
        "engine/bottles.js",
        "ui/app.js",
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
