"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "crossmac-v120-test-"));
process.env.CROSSMAC_HOME = tmpHome;

const appUpdater = require("../engine/app-updater");
const paths = require("../engine/paths");
const wsmDaemon = require("../engine/wsm-daemon");
const wsmPassword = require("../engine/wsm-password");
const trayMenu = require("../engine/tray-menu");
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

async function main() {
  try {
    await test("toGuestWindowsPath converts local drives and rejects UNC/relative/POSIX paths", async () => {
      assert.equal(wsmDaemon.toGuestWindowsPath("C:\\Users\\Eugene\\Downloads\\file.pdf"), "~/Windows/C/Users/Eugene/Downloads/file.pdf");
      assert.equal(wsmDaemon.toGuestWindowsPath("d:\\Mac Shared\\"), "~/Windows/D/Mac Shared");
      assert.equal(wsmDaemon.toGuestWindowsPath("E:"), "~/Windows/E");
      assert.equal(wsmDaemon.toGuestWindowsPath("\\\\server\\share\\file.txt"), null);
      assert.equal(wsmDaemon.toGuestWindowsPath("/Applications/Safari.app"), null);
      assert.equal(wsmDaemon.toGuestWindowsPath("relative\\file.txt"), null);
      assert.equal(wsmDaemon.toGuestWindowsPath(""), null);
    });

    await test("share, ui-scale, auto-start helpers and getWsmDaemonSnapshot parse live endpoints", async () => {
      const posts = [];
      const srv = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          if (req.method === "POST") posts.push(`${req.url}:${body}`);
          res.writeHead(200, { "Content-Type": "application/json" });
          if (req.url === "/api/health") res.end(JSON.stringify({ status: "ok", engine_version: "1.2.2", features: [...wsmDaemon.REQUIRED_ENGINE_FEATURES] }));
          else if (req.url === "/api/vm/status") res.end(JSON.stringify({ state: "ready", working_set_mb: 7200, open_windows: 2 }));
          else if (req.url === "/api/provision/status") res.end(JSON.stringify({ vm_exists: true }));
          else if (req.url === "/api/windows") res.end(JSON.stringify([]));
          else if (req.url === "/api/settings/desktop-mode") res.end(JSON.stringify({ enabled: false }));
          else if (req.url === "/api/settings/resources") res.end(JSON.stringify({ cpus: 8, memory_mib: 8192 }));
          else if (req.url === "/api/settings/graphics") res.end(JSON.stringify({ mode: "reims-vgpu" }));
          else if (req.url === "/api/share") res.end(JSON.stringify(req.method === "POST" ? { ok: true, enabled: body === "on" } : { enabled: true, mac_path: "~/Windows" }));
          else if (req.url === "/api/settings/ui-scale") res.end(JSON.stringify(req.method === "POST" ? { ok: true, setting: body } : { setting: "125", scale: 125, windows: 100 }));
          else if (req.url === "/api/settings/auto-start") res.end(JSON.stringify(req.method === "POST" ? { ok: true, enabled: body === "on" } : { enabled: true }));
          else if (req.url === "/api/apps") res.end(JSON.stringify([]));
          else if (req.url === "/api/apps/install/status") res.end(JSON.stringify({ running: false, done: false }));
          else if (req.url === "/api/setup/progress") res.end(JSON.stringify({ state: "ready" }));
          else res.end(JSON.stringify({ ok: true }));
        });
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const snap = await wsmDaemon.getWsmDaemonSnapshot({ baseUrl });
        assert.equal(snap.serviceRunning, true);
        assert.deepEqual(snap.share, { enabled: true, mac_path: "~/Windows" });
        assert.deepEqual(snap.uiScale, { setting: "125", scale: 125, windows: 100 });
        assert.deepEqual(snap.autoStart, { enabled: true });

        assert.deepEqual(await wsmDaemon.getFileShareStatus({ baseUrl }), { enabled: true, mac_path: "~/Windows" });
        assert.deepEqual(await wsmDaemon.setFileShare(false, { baseUrl }), { ok: true, enabled: false });
        assert.deepEqual(await wsmDaemon.getUiScale({ baseUrl }), { setting: "125", scale: 125, windows: 100 });
        assert.deepEqual(await wsmDaemon.setUiScale("auto", { baseUrl }), { ok: true, setting: "auto" });
        assert.deepEqual(await wsmDaemon.setUiScale(150, { baseUrl }), { ok: true, setting: "150" });
        await assert.rejects(() => wsmDaemon.setUiScale(50, { baseUrl }));
        assert.deepEqual(await wsmDaemon.getAutoStart({ baseUrl }), { enabled: true });
        assert.deepEqual(await wsmDaemon.setAutoStart(false, { baseUrl }), { ok: true, enabled: false });

        assert.deepEqual(posts, [
          "/api/share:off",
          "/api/settings/ui-scale:auto",
          "/api/settings/ui-scale:150",
          "/api/settings/auto-start:off",
        ]);
      } finally {
        await closeServer(srv);
      }
    });

    await test("trayMenu.buildTrayTemplate handles unprovisioned, Coherence ready, Mac Desktop, paused, and callbacks", async () => {
      const unprov = trayMenu.buildTrayTemplate({ provisioned: false });
      assert.equal(unprov[0].label, "CrossMac · Zero-VM Mode");
      assert.ok(unprov.some((i) => i.label === "Show CrossMac"));
      assert.ok(unprov.some((i) => i.label === "Quit CrossMac"));

      const events = [];
      const coherence = trayMenu.buildTrayTemplate({
        provisioned: true,
        sharedFolderPath: "C:\\Users\\Demo\\AppData\\Local\\CrossMac\\shared",
        pinnedApps: [
          { id: "com.apple.Safari", name: "Safari" },
          { id: "app.vela.browser", name: "Vela Browser" },
        ],
        snapshot: {
          serviceRunning: true,
          vm: { state: "ready" },
          desktopMode: { enabled: false },
          share: { enabled: true },
        },
        handlers: {
          setDesktopMode: (on) => events.push(`dm:${on}`),
          vmAction: (a) => events.push(`vm:${a}`),
          setShare: (on) => events.push(`share:${on}`),
          openSharedFolder: () => events.push("open-shared"),
          revealInFinder: () => events.push("reveal-finder"),
          launchApp: (app) => events.push(`app:${app.id}`),
        },
      });
      assert.equal(coherence[0].label, "CrossMac · macOS Ready (Coherence)");
      const cohRadio = coherence.find((i) => i.label === "Coherence Mode (Separate Windows)");
      const dmRadio = coherence.find((i) => i.label === "Mac Desktop Mode (Full Window)");
      assert.equal(cohRadio.checked, true);
      assert.equal(dmRadio.checked, false);
      const pauseItem = coherence.find((i) => i.label === "Pause VM (0% CPU)");
      const resumeItem = coherence.find((i) => i.label === "Resume / Start VM");
      assert.equal(pauseItem.enabled, true);
      assert.equal(resumeItem.enabled, false);
      const shareItem = coherence.find((i) => i.label === "Share Windows Drives (~/Windows)");
      assert.equal(shareItem.checked, true);
      dmRadio.click();
      pauseItem.click();
      shareItem.click({ checked: false });
      coherence.find((i) => i.label === "Open Shared Folder").click();
      const revealItem = coherence.find((i) => i.label === "Open ~/Windows in Finder");
      assert.equal(revealItem.enabled, true);
      revealItem.click();
      coherence.find((i) => i.label === "Pinned Mac Apps").submenu[1].click();
      assert.deepEqual(events, ["dm:true", "vm:sleep", "share:false", "open-shared", "reveal-finder", "app:app.vela.browser"]);

      const paused = trayMenu.buildTrayTemplate({
        provisioned: true,
        snapshot: {
          serviceRunning: true,
          vm: { state: "paused" },
          desktopMode: { enabled: true },
          share: { enabled: false },
        },
      });
      assert.equal(paused[0].label, "CrossMac · macOS Paused (0% CPU)");
      assert.equal(paused.find((i) => i.label === "Pause VM (0% CPU)").enabled, false);
      assert.equal(paused.find((i) => i.label === "Resume / Start VM").enabled, true);
      assert.equal(paused.find((i) => i.label === "Mac Desktop Mode (Full Window)").checked, true);
      assert.equal(paused.find((i) => i.label === "Share Windows Drives (~/Windows)").checked, false);
      assert.equal(paused.find((i) => i.label === "Open ~/Windows in Finder").enabled, false);
    });

    await test("revealWindowsDrivesInFinder, openFilesInMacApp (ok + 404 fallback), and keepInTrayOnClose setting", async () => {
      assert.equal(bottles.readSettings().keepInTrayOnClose, false);
      const saved = bottles.saveSettings({ keepInTrayOnClose: true });
      assert.equal(saved.keepInTrayOnClose, true);
      assert.equal(bottles.readSettings().keepInTrayOnClose, true);

      let mode = "ok";
      const seen = [];
      const srv = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          seen.push({ method: req.method, url: req.url, body });
          if (req.url === "/api/fs/open") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true }));
          } else if (req.url === "/api/apps/open-file") {
            if (mode === "404") {
              res.writeHead(404, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "not_found" }));
            } else {
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: true, bundle: "com.apple.Safari", count: 2 }));
            }
          } else {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "not_found" }));
          }
        });
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const r1 = await wsmDaemon.revealWindowsDrivesInFinder({ baseUrl });
        assert.equal(r1.ok, true);

        const r2 = await wsmDaemon.openFilesInMacApp("com.apple.Safari", ["C:\\a.html", "D:\\b.pdf"], { baseUrl });
        assert.deepEqual(r2, { ok: true, bundle: "com.apple.Safari", count: 2 });

        await assert.rejects(() => wsmDaemon.openFilesInMacApp("com.apple.Safari\ncom.evil", ["C:\\a.html"], { baseUrl }));
        await assert.rejects(() => wsmDaemon.openFilesInMacApp("com.apple.Safari", ["C:\\a.html\nC:\\b.pdf"], { baseUrl }));
        await assert.rejects(() => wsmDaemon.openFilesInMacApp("com.apple.Safari", ["C:\\a.html\0"], { baseUrl }));

        mode = "404";
        const r3 = await wsmDaemon.openFilesInMacApp("com.apple.Safari", ["C:\\a.html"], { baseUrl });
        assert.equal(r3.ok, false);
        assert.equal(r3.unsupportedByRunningDaemon, true);

        assert.equal(seen[0].url, "/api/fs/open");
        assert.equal(seen[1].url, "/api/apps/open-file");
        assert.equal(seen[1].body, "com.apple.Safari\nC:\\a.html\nD:\\b.pdf");
      } finally {
        await closeServer(srv);
      }
    });

    await test("v1.2.2 isEngineOutdated, getWsmDaemonSnapshot, shutdownWsmdDaemon, restartWsmdDaemon, checkAppViaWsmd quiet, tray & UI wiring", async () => {
      assert.equal(wsmDaemon.EXPECTED_ENGINE_VERSION, "1.2.3");
      assert.deepEqual([...wsmDaemon.REQUIRED_ENGINE_FEATURES], [
        "open-file",
        "clipboard-files",
        "finder-drop-copy",
        "desktop-drop-copy",
        "daemon-shutdown",
        "window-activate",
        "app-remove-sync",
      ]);

      const fullFeatures = [...wsmDaemon.REQUIRED_ENGINE_FEATURES];
      const expectedExe = path.resolve("C:\\CrossMac\\resources\\tools\\macos-engine\\wsmd.exe");
      const expectedRoot = path.resolve("C:\\Users\\Test\\AppData\\Local\\CrossMac\\macos-runtime");
      assert.equal(wsmDaemon.isEngineOutdated(null), true);
      assert.equal(wsmDaemon.isEngineOutdated({ ok: true }), true);
      assert.equal(
        wsmDaemon.isEngineOutdated({ ok: true, engine_version: "1.2.3", features: fullFeatures.slice(0, -1) }),
        true
      );
      assert.equal(
        wsmDaemon.isEngineOutdated({ ok: true, engine_version: "1.2.3", features: fullFeatures.filter((f) => f !== "window-activate") }),
        true
      );
      assert.equal(
        wsmDaemon.isEngineOutdated({ ok: true, engine_version: "1.2.2", features: fullFeatures }),
        true
      );
      assert.equal(
        wsmDaemon.isEngineOutdated(
          { ok: true, engine_version: "1.2.3", features: fullFeatures, exe_path: "C:\\Old\\wsmd.exe" },
          { expectedWsmdPath: expectedExe }
        ),
        true
      );
      assert.equal(
        wsmDaemon.isEngineOutdated(
          { ok: true, engine_version: "1.2.3", features: fullFeatures, exe_path: expectedExe },
          { expectedWsmdPath: expectedExe }
        ),
        false
      );
      assert.equal(
        wsmDaemon.isEngineOutdated(
          { ok: true, engine_version: "1.2.3", features: fullFeatures, wsm_root: "C:\\Users\\Test\\AppData\\Local\\WSM" },
          { expectedWsmRoot: expectedRoot }
        ),
        true
      );
      assert.equal(
        wsmDaemon.isEngineOutdated(
          { ok: true, engine_version: "1.2.3", features: fullFeatures, wsm_root: expectedRoot },
          { expectedWsmRoot: expectedRoot }
        ),
        false
      );

      let healthy = true;
      let healthPayload = { ok: true, engine_version: "1.2.1", features: ["open-file"] };
      const callSeq = [];
      const srv = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          callSeq.push(`${req.method} ${req.url}${body ? `:${body}` : ""}`);
          if (req.url === "/api/health") {
            if (!healthy) {
              res.writeHead(503, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false }));
              return;
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(healthPayload));
            return;
          }
          if (req.url === "/api/vm/status") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ state: "ready" }));
            return;
          }
          if (req.url === "/api/vm/stop") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true }));
            return;
          }
          if (req.url === "/api/daemon/shutdown") {
            healthy = false;
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true }));
            return;
          }
          if (req.url === "/api/apps/check?quiet=1") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, reason: "running", message: "" }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        });
      });

      const baseUrl = await listenOnLoopback(srv);
      try {
        const outdatedSnap = await wsmDaemon.getWsmDaemonSnapshot({ baseUrl });
        assert.equal(outdatedSnap.serviceRunning, true);
        assert.equal(outdatedSnap.engineOutdated, true);
        assert.equal(outdatedSnap.engineVersion, "1.2.1");
        assert.equal(outdatedSnap.expectedEngineVersion, "1.2.3");

        healthPayload = { ok: true, engine_version: "1.2.3", features: fullFeatures };
        const freshSnap = await wsmDaemon.getWsmDaemonSnapshot({ baseUrl });
        assert.equal(freshSnap.engineOutdated, false);
        assert.equal(freshSnap.engineVersion, "1.2.3");

        const chk = await wsmDaemon.checkAppViaWsmd("com.example.App", { baseUrl, quiet: true });
        assert.equal(chk.ok, true);
        assert.ok(callSeq.includes("POST /api/apps/check?quiet=1:com.example.App"));

        const restartSeqStart = callSeq.length;
        const restarted = await wsmDaemon.restartWsmdDaemon(null, { baseUrl, stopVmFirst: true });
        assert.equal(restarted.ok, true);
        assert.equal(restarted.restarted, true);
        const seqAfter = callSeq.slice(restartSeqStart);
        const stopIdx = seqAfter.indexOf("POST /api/vm/stop");
        const shutIdx = seqAfter.indexOf("POST /api/daemon/shutdown");
        assert.ok(stopIdx >= 0 && shutIdx > stopIdx, `Expected vm/stop before daemon/shutdown, got ${seqAfter.join(" -> ")}`);

        const downSnap = await wsmDaemon.getWsmDaemonSnapshot({ baseUrl });
        assert.equal(downSnap.serviceRunning, false);
        assert.equal(downSnap.engineOutdated, false);
        assert.equal(downSnap.health, null);
        assert.equal(downSnap.expectedEngineVersion, "1.2.3");
      } finally {
        await closeServer(srv);
      }

      // Round 2 audit regression: 409 Conflict & active provisioning guard in shutdown/restart
      const conflictCalls = [];
      let conflictMode = "409";
      const conflictSrv = http.createServer((req, res) => {
        conflictCalls.push(`${req.method} ${req.url}`);
        res.setHeader("Content-Type", "application/json");
        if (req.url === "/api/health") {
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, engine_version: "1.2.1", features: fullFeatures }));
          return;
        }
        if (req.url === "/api/setup/progress") {
          res.writeHead(200);
          res.end(JSON.stringify({ state: conflictMode === "provisioning" ? "downloading" : "idle" }));
          return;
        }
        if (req.url === "/api/daemon/shutdown") {
          res.writeHead(409);
          res.end(JSON.stringify({ error: "Setup is busy" }));
          return;
        }
        res.writeHead(200);
        res.end(JSON.stringify({ ok: true }));
      });
      const conflictBase = await listenOnLoopback(conflictSrv);
      try {
        const shut409 = await wsmDaemon.shutdownWsmdDaemon({ baseUrl: conflictBase, stopVmFirst: true });
        assert.equal(shut409.ok, false);
        assert.equal(shut409.stopped, false);
        assert.equal(shut409.conflict, true);
        assert.equal(shut409.usedLegacyKill, false);
        assert.equal(shut409.error, "Setup is busy");

        const restart409 = await wsmDaemon.restartWsmdDaemon(null, { baseUrl: conflictBase, stopVmFirst: true });
        assert.equal(restart409.ok, false);
        assert.equal(restart409.restarted, false);
        assert.equal(restart409.conflict, true);
        assert.equal(restart409.error, "Setup is busy");

        conflictCalls.length = 0;
        conflictMode = "provisioning";
        const shutProv = await wsmDaemon.shutdownWsmdDaemon({ baseUrl: conflictBase, stopVmFirst: true });
        assert.equal(shutProv.ok, false);
        assert.equal(shutProv.stopped, false);
        assert.equal(shutProv.conflict, true);
        assert.equal(conflictCalls.includes("POST /api/vm/stop"), false, "Must not stop VM while provisioning");
        assert.equal(conflictCalls.includes("POST /api/daemon/shutdown"), false, "Must not shutdown daemon while provisioning");

        const restartProv = await wsmDaemon.restartWsmdDaemon(null, { baseUrl: conflictBase, stopVmFirst: true });
        assert.equal(restartProv.ok, false);
        assert.equal(restartProv.restarted, false);
        assert.equal(restartProv.conflict, true);
      } finally {
        await closeServer(conflictSrv);
      }

      let restartClicks = 0;
      const trayOutdated = trayMenu.buildTrayTemplate({
        provisioned: true,
        snapshot: { serviceRunning: true, engineOutdated: true, vm: { state: "ready" } },
        handlers: { restartEngine: () => { restartClicks += 1; } },
      });
      const restartItem = trayOutdated.find((i) => i.label === "Restart Engine (Update Available)");
      assert.ok(restartItem, "Expected Restart Engine (Update Available) tray item when outdated");
      restartItem.click();
      assert.equal(restartClicks, 1);

      const trayFresh = trayMenu.buildTrayTemplate({
        provisioned: true,
        snapshot: { serviceRunning: true, engineOutdated: false, vm: { state: "ready" } },
      });
      assert.equal(
        trayFresh.some((i) => i.label === "Restart Engine (Update Available)"),
        false
      );

      const trayStopped = trayMenu.buildTrayTemplate({
        provisioned: true,
        snapshot: { serviceRunning: false, engineOutdated: true, vm: { state: "stopped" } },
      });
      assert.equal(
        trayStopped.some((i) => i.label === "Restart Engine (Update Available)"),
        false
      );

      const root = path.resolve(__dirname, "..");
      const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
      const preload = fs.readFileSync(path.join(root, "preload.js"), "utf8");
      const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
      assert.ok(html.includes('<span class="nav-label">MacOS VM</span>'), "Missing MacOS VM nav label in ui/index.html");
      assert.ok(html.includes('title="MacOS VM"'), "Missing MacOS VM nav button title in ui/index.html");
      assert.ok(html.includes('aria-label="MacOS VM controls, guide, and shortcuts"'), "Missing MacOS VM view aria-label in ui/index.html");
      assert.ok(html.includes("<h2>MacOS VM &amp; Coherence</h2>"), "Missing MacOS VM & Coherence heading in ui/index.html");
      assert.ok(html.includes("<span>MacOS VM Runtime</span>"), "Missing MacOS VM Runtime label in ui/index.html");
      const appSrc = fs.readFileSync(path.join(root, "ui", "app.js"), "utf8");
      assert.ok(appSrc.includes('vm: "MacOS VM"'), 'Missing vm: "MacOS VM" in ui/app.js');
      assert.ok(
        appSrc.includes("A background engine from another install folder is running (v"),
        "Missing same-version different-path banner wording in ui/app.js"
      );
      assert.ok(
        appSrc.includes("). Restart the engine to switch to this copy."),
        "Missing same-version different-path banner restart wording in ui/app.js"
      );
      const fnMatch = appSrc.match(/function formatEngineUpdateDetail\(snap\) \{[\s\S]*?\n\}/);
      assert.ok(fnMatch, "Missing formatEngineUpdateDetail function in ui/app.js");
      const formatFn = new Function(`${fnMatch[0]}\nreturn formatEngineUpdateDetail;`)();
      assert.equal(
        formatFn({ engineVersion: "1.2.2", expectedEngineVersion: "1.2.2" }),
        "A background engine from another install folder is running (v1.2.2). Restart the engine to switch to this copy."
      );
      assert.equal(
        formatFn({ engineVersion: "1.2.1", expectedEngineVersion: "1.2.2" }),
        "An older background engine is still running. Restart the engine to activate one-drag Finder copy and two-way file copy-paste. Running v1.2.1, bundled v1.2.2."
      );

      for (const id of [
        "vm-engine-update-banner",
        "btn-vm-restart-engine",
        "wsm-engine-update-banner",
        "btn-wsm-restart-engine",
      ]) {
        assert.ok(html.includes(`id="${id}"`), `Missing HTML marker id="${id}"`);
      }
      assert.ok(preload.includes("restartWsmEngine"), "Missing restartWsmEngine in preload.js");
      assert.ok(mainSrc.includes('"wsm-restart-engine"'), "Missing wsm-restart-engine handler in main.js");
      assert.equal(mainSrc.includes('"system-theme"'), false, "Dead system-theme IPC handler should be removed");

      // Round 1 audit regressions: path traversal guard & UI scale step check
      assert.throws(() => bottles.resolveBottleDir(""));
      assert.throws(() => bottles.resolveBottleDir(".."));
      assert.throws(() => bottles.resolveBottleDir("../outside"));
      assert.throws(() => bottles.resolveBottleDir("a\\b"));
      assert.throws(() => bottles.resolveTrashDir("..\\evil"));
      assert.doesNotThrow(() => bottles.resolveBottleDir("com.example.safe"));
      await assert.rejects(() => wsmDaemon.setUiScale(130, { baseUrl: "http://127.0.0.1:1" }));

      const css = fs.readFileSync(path.join(root, "ui", "styles.css"), "utf8");
      assert.equal(css.includes("--badge-success-text"), false, "Use --status-success tokens instead of undefined --badge-success-text");
      assert.equal(css.includes("--badge-warning-text"), false, "Use --status-warning tokens instead of undefined --badge-warning-text");
    });

    await test("wsm-password validation, resolution, reconcile, stdin-only change, tray item, and UI/IPC wiring", async () => {
      assert.equal(wsmPassword.GUEST_USERNAME, "wsm");
      assert.equal(wsmPassword.MIN_PASSWORD_LEN, 8);
      assert.equal(wsmPassword.MAX_PASSWORD_LEN, 128);

      assert.deepEqual(wsmPassword.validateNewPassword("SynthPass123!"), { ok: true, value: "SynthPass123!" });
      assert.deepEqual(wsmPassword.validateNewPassword("Ab cd 12"), { ok: true, value: "Ab cd 12" });
      assert.equal(wsmPassword.validateNewPassword("short7").ok, false);
      assert.equal(wsmPassword.validateNewPassword("a".repeat(129)).ok, false);
      assert.equal(wsmPassword.validateNewPassword("bad\npass1").ok, false);
      assert.equal(wsmPassword.validateNewPassword("bad\rpass1").ok, false);
      assert.equal(wsmPassword.validateNewPassword("bad\x7fpass").ok, false);
      assert.equal(wsmPassword.validateNewPassword("cafe\u00e9123").ok, false);

      const pwRootA = fs.mkdtempSync(path.join(os.tmpdir(), "crossmac-pw-a-"));
      const pwRootB = fs.mkdtempSync(path.join(os.tmpdir(), "crossmac-pw-b-"));
      try {
        const emptyFiles = wsmPassword.resolveGuestPasswordFiles({ wsmRoot: pwRootA }, { fallbackRoot: pwRootB });
        assert.equal(emptyFiles.available, false);
        assert.equal(emptyFiles.pending, false);
        assert.equal(emptyFiles.wsmRoot, pwRootA);

        const guestDirB = path.join(pwRootB, "runtime", "config", "guest");
        fs.mkdirSync(guestDirB, { recursive: true });
        const pwFileB = path.join(guestDirB, "password");
        fs.writeFileSync(pwFileB, "SynthSecret42\r\n", "utf8");

        const fallbackFound = wsmPassword.resolveGuestPasswordFiles({ wsmRoot: pwRootA }, { fallbackRoot: pwRootB });
        assert.equal(fallbackFound.available, true);
        assert.equal(fallbackFound.pending, false);
        assert.equal(fallbackFound.wsmRoot, pwRootB);

        const status = wsmPassword.getRuntimePasswordStatus({ wsmRoot: pwRootA }, { fallbackRoot: pwRootB });
        assert.deepEqual(status, {
          available: true,
          pending: false,
          username: "wsm",
          wsmRoot: pwRootB,
        });
        assert.equal(JSON.stringify(status).includes("SynthSecret42"), false);

        const calls = [];
        const readNoPending = await wsmPassword.readRuntimePassword(
          { wsmRoot: pwRootB },
          {
            fallbackRoot: "",
            runner: async (cmd, opts) => {
              calls.push({ cmd, opts });
              return { ok: true, code: 0, stderr: "" };
            },
          }
        );
        assert.deepEqual(readNoPending, { ok: true, username: "wsm", password: "SynthSecret42" });
        assert.equal(calls.length, 0, "Must not run password-reconcile when no .pending file exists");

        const pendingFileB = path.join(guestDirB, "password.pending");
        fs.writeFileSync(pendingFileB, "NewSynth99\n", "utf8");
        const ensureCalls = [];
        const readPendingFail = await wsmPassword.readRuntimePassword(
          { wsmRoot: pwRootB },
          {
            fallbackRoot: "",
            ensureRunning: async () => { ensureCalls.push("ensure"); },
            runner: async (cmd, opts) => {
              calls.push({ cmd, opts });
              return { ok: false, code: 1, stderr: "WSM's runtime unreachable" };
            },
          }
        ).then(() => null, (err) => err);
        assert.ok(readPendingFail instanceof Error);
        assert.equal(readPendingFail.message, "Start macOS so CrossMac can verify your saved password.");
        assert.deepEqual(ensureCalls, ["ensure"]);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].cmd, "password-reconcile");
        assert.equal(calls[0].opts.stdinText, "");

        calls.length = 0;
        const readPendingOk = await wsmPassword.readRuntimePassword(
          { wsmRoot: pwRootB },
          {
            fallbackRoot: "",
            runner: async (cmd, opts) => {
              calls.push({ cmd, opts });
              fs.renameSync(pendingFileB, pwFileB);
              return { ok: true, code: 0, stderr: "" };
            },
          }
        );
        assert.deepEqual(readPendingOk, { ok: true, username: "wsm", password: "NewSynth99" });
        assert.equal(calls.length, 1);
        assert.equal(calls[0].cmd, "password-reconcile");

        const setCalls = [];
        const changeOk = await wsmPassword.changeRuntimePassword(
          { wsmRoot: pwRootB, wsmPath: "C:\\fake\\wsm.exe" },
          "UpdatedSynth#7",
          {
            wsmBin: "C:\\fake\\wsm.exe",
            fallbackRoot: "",
            ensureRunning: async () => { ensureCalls.push("ensure-set"); },
            runner: async (cmd, opts) => {
              setCalls.push({ cmd, opts });
              return { ok: true, code: 0, stderr: "" };
            },
          }
        );
        assert.deepEqual(changeOk, { ok: true, username: "wsm" });
        assert.equal(setCalls.length, 1);
        assert.equal(setCalls[0].cmd, "password-set");
        assert.equal(setCalls[0].opts.stdinText, "UpdatedSynth#7\n");
        assert.equal(JSON.stringify(setCalls[0].cmd).includes("UpdatedSynth#7"), false);

        const changeErr = await wsmPassword.changeRuntimePassword(
          { wsmRoot: pwRootB, wsmPath: "C:\\fake\\wsm.exe" },
          "UpdatedSynth#8",
          {
            wsmBin: "C:\\fake\\wsm.exe",
            fallbackRoot: "",
            runner: async () => ({ ok: false, code: 1, stderr: "WSM's runtime is not responding." }),
          }
        ).then(() => null, (err) => err);
        assert.ok(changeErr instanceof Error);
        assert.equal(changeErr.message, "the macOS runtime is not responding.");

        await assert.rejects(
          () => wsmPassword.runWsmPasswordCommand("invalid-cmd", { wsmRoot: pwRootB, wsmBin: "C:\\fake\\wsm.exe" }),
          /Unsupported password subcommand/
        );
        await assert.rejects(
          () => wsmPassword.runWsmPasswordCommand("password-set", { wsmRoot: pwRootB, wsmBin: "" }),
          /wsm\.exe/
        );

        await assert.rejects(
          () => wsmPassword.changeRuntimePassword({ wsmRoot: pwRootB }, "short", { wsmBin: "C:\\fake\\wsm.exe", fallbackRoot: "" }),
          /Use 8 to 128 characters/
        );
      } finally {
        fs.rmSync(pwRootA, { recursive: true, force: true });
        fs.rmSync(pwRootB, { recursive: true, force: true });
      }

      let copyClicks = 0;
      const trayWithPw = trayMenu.buildTrayTemplate({
        provisioned: true,
        passwordAvailable: true,
        snapshot: { serviceRunning: true, vm: { state: "ready" }, share: { enabled: true } },
        handlers: { copyPassword: () => { copyClicks += 1; } },
      });
      const finderIdx = trayWithPw.findIndex((i) => i.label === "Open ~/Windows in Finder");
      const copyPwIdx = trayWithPw.findIndex((i) => i.label === "Copy macOS Password (wsm)");
      assert.ok(finderIdx >= 0 && copyPwIdx === finderIdx + 1, "Copy macOS Password (wsm) must appear right below Open ~/Windows in Finder");
      trayWithPw[copyPwIdx].click();
      assert.equal(copyClicks, 1);

      const trayWithoutPw = trayMenu.buildTrayTemplate({
        provisioned: true,
        passwordAvailable: false,
        snapshot: { serviceRunning: true, vm: { state: "ready" }, share: { enabled: true } },
      });
      assert.equal(trayWithoutPw.some((i) => i.label === "Copy macOS Password (wsm)"), false);

      const trayUnprovWithPwFlag = trayMenu.buildTrayTemplate({
        provisioned: false,
        passwordAvailable: true,
      });
      assert.equal(trayUnprovWithPwFlag.some((i) => i.label === "Copy macOS Password (wsm)"), false);

      const root = path.resolve(__dirname, "..");
      const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
      const preload = fs.readFileSync(path.join(root, "preload.js"), "utf8");
      const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
      const appSrc = fs.readFileSync(path.join(root, "ui", "app.js"), "utf8");
      const pwSrc = fs.readFileSync(path.join(root, "engine", "wsm-password.js"), "utf8");
      for (const id of [
        "vm-password-box",
        "vm-password-val",
        "btn-vm-password-toggle",
        "btn-vm-password-copy",
        "btn-vm-password-change",
        "vm-password-hint",
        "wsm-password-box",
        "wsm-password-val",
        "btn-wsm-password-toggle",
        "btn-wsm-password-copy",
        "btn-wsm-password-change",
        "password-overlay",
        "password-modal-title",
        "password-new-input",
        "password-confirm-input",
        "password-modal-error",
        "btn-password-cancel",
        "btn-password-save",
      ]) {
        assert.ok(html.includes(`id="${id}"`), `Missing HTML marker id="${id}"`);
      }
      for (const fn of ["getWsmPasswordStatus", "revealWsmPassword", "copyWsmPassword", "changeWsmPassword"]) {
        assert.ok(preload.includes(fn), `Missing preload API ${fn}`);
      }
      for (const ch of ['"wsm-password-status"', '"wsm-password-reveal"', '"wsm-password-copy"', '"wsm-password-change"']) {
        assert.ok(mainSrc.includes(ch), `Missing IPC handler ${ch}`);
      }
      assert.ok(appSrc.includes("PASSWORD_AUTO_MASK_MS = 30000"), "Missing 30s auto-mask timer");
      assert.ok(appSrc.includes("visibilitychange"), "Missing visibilitychange auto-mask");
      assert.ok(appSrc.includes('window.addEventListener("blur"'), "Missing blur auto-mask");
      assert.equal(pwSrc.includes("\u2014"), false, "Unexpected em dash in engine/wsm-password.js");
      assert.equal(pwSrc.includes("http://"), false, "wsm-password.js must never use HTTP");
      assert.equal(pwSrc.includes("requestWsmd"), false, "wsm-password.js must never call wsmd HTTP API");

      // Addendum regression (#206): Inspector completed state shows Done + Open <App>
      assert.ok(appSrc.includes("let inspectorCompletedRun = null;"), "Missing inspectorCompletedRun state");
      assert.ok(appSrc.includes('dataset.completedAction === "open"'), "Missing completedAction open branch");
      assert.ok(appSrc.includes('dataset.completedAction = "open"'), "Missing completedAction open assignment");
      assert.ok(appSrc.includes('$("insp-cancel").textContent = "Done";'), "Missing Done label on completed install");
      assert.ok(appSrc.includes("`Open ${completedRun.appName}`"), "Missing Open <App> label on completed install");
      assert.ok(appSrc.includes(': "Open";'), "Missing fallback Open label for long app names");
    });

    await test("v1.2.1+ UI wiring, shortcuts, alignment classes, .gitattributes, syntax checks, and zero em dashes", async () => {
      const root = path.resolve(__dirname, "..");
      const gitattrsPath = path.join(root, ".gitattributes");
      assert.equal(fs.existsSync(gitattrsPath), true, "Missing .gitattributes");
      const gitattrs = fs.readFileSync(gitattrsPath, "utf8");
      assert.match(gitattrs, /^\*\.ppm\s+binary\r?$/m, ".gitattributes must mark *.ppm binary");
      assert.match(gitattrs, /^\*\.png\s+binary\r?$/m, ".gitattributes must mark *.png binary");

      const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
      assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
      const [maj, min, pat] = pkg.version.split(".").map(Number);
      const atLeast121 = maj > 1 || (maj === 1 && (min > 2 || (min === 2 && pat >= 1)));
      assert.equal(atLeast121, true, `Expected version >= 1.2.1, got ${pkg.version}`);

      const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
      for (const marker of [
        'data-view="vm"',
        'id="view-vm"',
        'id="nav-vm-status"',
        'id="coherence-quickbar"',
        'id="vm-share-drives"',
        'id="vm-share-box"',
        'id="btn-vm-open-shared"',
        'id="btn-vm-reveal-finder"',
        'id="vm-keep-in-tray"',
        'id="vm-apps-grid"',
        'id="wsm-share-drives"',
        'id="wsm-ui-scale"',
        'id="btn-wsm-compact"',
        'id="wsm-auto-start"',
      ]) {
        assert.ok(html.includes(marker), `Missing UI marker: ${marker}`);
      }

      // Regression: standard 36px rows must not shrink buttons with btn-compact.
      const wsmCompactTag = html.match(/<button\b[^>]*\bid="btn-wsm-compact"[^>]*>/i);
      assert.ok(wsmCompactTag, "Missing #btn-wsm-compact button tag");
      assert.equal(/\bbtn-compact\b/.test(wsmCompactTag[0]), false, "#btn-wsm-compact must not carry .btn-compact");

      const vmOpenDeskTag = html.match(/<button\b[^>]*\bid="btn-vm-open-desktop"[^>]*>/i);
      assert.ok(vmOpenDeskTag, "Missing #btn-vm-open-desktop button tag");
      assert.equal(/\bbtn-compact\b/.test(vmOpenDeskTag[0]), false, "#btn-vm-open-desktop must not carry .btn-compact");

      // Regression: Windows-to-macOS shortcut legend must match window_streamer.cpp.
      assert.ok(
        html.includes("<span>Command (Cmd)</span><kbd>Ctrl</kbd>"),
        "Keyboard shortcuts must map Command (Cmd) to <kbd>Ctrl</kbd>"
      );
      assert.ok(
        html.includes("<span>Control</span><kbd>Win</kbd>"),
        "Keyboard shortcuts must map Control to <kbd>Win</kbd>"
      );

      const files = [
        "main.js",
        "preload.js",
        "package.json",
        "engine/app-updater.js",
        "engine/optional-runner.js",
        "engine/wsm-daemon.js",
        "engine/wsm-password.js",
        "engine/bottles.js",
        "engine/tray-menu.js",
        "ui/app.js",
        "ui/index.html",
        "ui/styles.css",
        "README.md",
        "COMPATIBILITY.md",
        "SECURITY.md",
        "docs/LAUNCH_POSTS.md",
        "site/src/App.tsx",
        "site/index.html",
        "tests/test-v112-welcome.js",
        "tests/test-v113-core-fixes.js",
        "tests/test-v120-coherence.js",
      ];
      for (const rel of files) {
        const full = path.join(root, rel);
        if (rel.endsWith(".js")) {
          execFileSync(process.execPath, ["--check", full], { windowsHide: true });
        }
        const text = fs.readFileSync(full, "utf8");
        assert.equal(text.includes("\u2014"), false, `Unexpected em dash in ${rel}`);
      }
    });

    await test("app-updater SemVer, SHA256 parsing, URL allowlist, mock HTTP check/download/verify/reuse/cancel, launcher, autoCheckUpdates, and UI/IPC wiring", async () => {
      assert.equal(appUpdater.normalizeVersion("v1.2.3"), "1.2.3");
      assert.equal(appUpdater.normalizeVersion(" V2.0.0-rc.1 "), "2.0.0-rc.1");

      assert.equal(appUpdater.compareVersions("1.2.2", "1.2.2"), 0);
      assert.equal(appUpdater.compareVersions("v1.2.3", "1.2.2"), 1);
      assert.equal(appUpdater.compareVersions("1.2.2", "1.2.3"), -1);
      assert.equal(appUpdater.compareVersions("1.2.3-rc.1", "1.2.3"), -1);
      assert.equal(appUpdater.compareVersions("1.2.3", "1.2.3-rc.1"), 1);
      assert.equal(appUpdater.compareVersions("1.2.3-rc.2", "1.2.3-rc.10"), -1);
      assert.equal(appUpdater.compareVersions("1.2.3-alpha", "1.2.3-1"), 1);
      assert.equal(appUpdater.compareVersions("1.2.3+build.1", "1.2.3+build.2"), 0);

      assert.equal(appUpdater.isAllowedReleaseUrl("https://github.com/eugmars825/crossmac/releases"), true);
      assert.equal(appUpdater.isAllowedReleaseUrl("https://github.com/eugmars825/crossmac/releases/tag/v1.2.3-rc.1"), true);
      assert.equal(appUpdater.isAllowedReleaseUrl("https://github.com/other/repo/releases/tag/v1.2.3"), false);
      assert.equal(appUpdater.isAllowedReleaseUrl("http://github.com/eugmars825/crossmac/releases"), false);
      assert.equal(appUpdater.isAllowedReleaseUrl("https://github.com/eugmars825/crossmac/releases/tag/v1.2.3?x=1"), false);
      assert.equal(appUpdater.isAllowedReleaseUrl("https://github.com/eugmars825/crossmac/releases/tag/."), false);
      assert.equal(appUpdater.isAllowedReleaseUrl("https://github.com/eugmars825/crossmac/releases/tag/.."), false);
      assert.equal(appUpdater.isAllowedReleaseUrl("https://github.com/eugmars825/crossmac/releases/tag/v1..2"), false);
      assert.equal(appUpdater.isAllowedReleaseUrl("https://evil.example/releases"), false);

      // BUG-1 regression: traversal and credentialed URLs must fail locally before any network I/O
      await assert.rejects(() => appUpdater.downloadCrossMacUpdate({
        releaseInfo: {
          latestVersion: "1.2.3",
          setupAsset: {
            name: "CrossMac-1.2.3-win-x64-Setup.exe",
            url: "https://github.com/eugmars825/crossmac/releases/download/../../other/repo/raw/main/evil.exe",
            size: 100,
          },
        },
        destDir: path.join(tmpHome, "updates-traversal"),
        allowTestOrigin: false,
      }), /outside official GitHub Releases/i);
      await assert.rejects(() => appUpdater.downloadCrossMacUpdate({
        releaseInfo: {
          latestVersion: "1.2.3",
          setupAsset: {
            name: "CrossMac-1.2.3-win-x64-Setup.exe",
            url: "https://user:pass@github.com/eugmars825/crossmac/releases/download/v1.2.3/CrossMac-1.2.3-win-x64-Setup.exe",
            size: 100,
          },
        },
        destDir: path.join(tmpHome, "updates-creds"),
        allowTestOrigin: false,
      }), /embedded credentials/i);
      await assert.rejects(() => appUpdater.checkForCrossMacUpdate({
        currentVersion: "1.2.2",
        apiUrl: "https://user:pass@api.github.com/repos/eugmars825/crossmac/releases/latest",
        allowTestOrigin: false,
      }), /embedded credentials/i);

      const sampleHash = "a".repeat(64);
      const upperHash = "B".repeat(64);
      const sums = [
        "# comment line",
        `${sampleHash}  CrossMac-1.2.3-win-x64-Setup.exe`,
        `${upperHash} *CrossMac-1.2.3-win-x64-Portable.zip`,
        `${"c".repeat(64)}  evil/Other.exe`,
      ].join("\n");
      assert.equal(appUpdater.parseSha256ForFile(sums, "crossmac-1.2.3-win-x64-setup.exe"), sampleHash);
      assert.equal(appUpdater.parseSha256ForFile(sums, "CrossMac-1.2.3-win-x64-Portable.zip"), "b".repeat(64));
      assert.equal(appUpdater.parseSha256ForFile(sums, "Other.exe"), null);
      assert.equal(appUpdater.parseSha256ForFile(sums, "Missing.exe"), null);

      // Existing settings.json without autoCheckUpdates must default to true
      const cfgPath = path.join(tmpHome, "settings.json");
      fs.writeFileSync(cfgPath, JSON.stringify({ theme: "dark" }), "utf8");
      assert.equal(bottles.readSettings().autoCheckUpdates, true);
      assert.equal(bottles.saveSettings({ autoCheckUpdates: false }).autoCheckUpdates, false);
      assert.equal(bottles.readSettings().autoCheckUpdates, false);
      assert.equal(bottles.saveSettings({ theme: "dark" }).autoCheckUpdates, false);
      assert.equal(bottles.saveSettings({ autoCheckUpdates: true }).autoCheckUpdates, true);

      const installerBytes = Buffer.from("MZ-fake-crossmac-installer-payload-v123");
      const installerSha = crypto.createHash("sha256").update(installerBytes).digest("hex");
      const setupName = "CrossMac-1.2.3-win-x64-Setup.exe";
      const portableName = "CrossMac-1.2.3-win-x64-Portable.zip";
      let releaseMode = "available";
      let checksumMode = "valid";
      let downloadHits = 0;

      const srv = http.createServer((req, res) => {
        const base = `http://127.0.0.1:${srv.address().port}`;
        if (req.url === "/api/releases/latest") {
          res.writeHead(200, { "Content-Type": "application/json" });
          if (releaseMode === "draft") {
            res.end(JSON.stringify({ draft: true, tag_name: "v1.2.3", assets: [] }));
            return;
          }
          const tag = releaseMode === "uptodate" ? "v1.2.2" : "v1.2.3";
          res.end(JSON.stringify({
            draft: false,
            tag_name: tag,
            name: `CrossMac ${tag}`,
            html_url: releaseMode === "badurl"
              ? "https://evil.example/release"
              : `https://github.com/eugmars825/crossmac/releases/tag/${tag}`,
            published_at: "2026-12-31T12:00:00Z",
            body: "## What's New\n- Faster updates\u2014safe SHA-256 check\n- [Notes](https://example.com)",
            assets: [
              { name: setupName, browser_download_url: `${base}/dl/${setupName}`, size: installerBytes.length },
              { name: portableName, browser_download_url: `${base}/dl/${portableName}`, size: 1234 },
              { name: "SHA256SUMS.txt", browser_download_url: `${base}/dl/SHA256SUMS.txt`, size: 128 },
            ],
          }));
          return;
        }
        if (req.url === "/dl/SHA256SUMS.txt") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          if (checksumMode === "mismatch") {
            res.end(`${"0".repeat(64)}  ${setupName}\n`);
          } else if (checksumMode === "missing") {
            res.end(`${installerSha}  OtherFile.exe\n`);
          } else {
            res.end(`${installerSha}  ${setupName}\n`);
          }
          return;
        }
        if (req.url === `/dl/${setupName}`) {
          downloadHits += 1;
          res.writeHead(200, {
            "Content-Type": "application/octet-stream",
            "Content-Length": String(installerBytes.length),
          });
          res.end(installerBytes);
          return;
        }
        res.writeHead(404);
        res.end("not found");
      });

      const baseUrl = await listenOnLoopback(srv);
      const updatesDir = path.join(tmpHome, "updates-test");
      try {
        // Security check: disallow loopback without allowTestOrigin
        await assert.rejects(() => appUpdater.checkForCrossMacUpdate({
          currentVersion: "1.2.2",
          apiUrl: `${baseUrl}/api/releases/latest`,
          allowTestOrigin: false,
        }));

        // Update available
        const info = await appUpdater.checkForCrossMacUpdate({
          currentVersion: "1.2.2",
          apiUrl: `${baseUrl}/api/releases/latest`,
          allowTestOrigin: true,
        });
        assert.equal(info.ok, true);
        assert.equal(info.updateAvailable, true);
        assert.equal(info.latestVersion, "1.2.3");
        assert.equal(info.setupAsset.name, setupName);
        assert.equal(info.portableAsset.name, portableName);
        assert.equal(info.checksumAsset.name, "SHA256SUMS.txt");
        assert.equal(info.notes.includes("\u2014"), false);
        assert.ok(info.notes.includes("Faster updates"));
        assert.equal(info.releaseUrl, "https://github.com/eugmars825/crossmac/releases/tag/v1.2.3");

        // Bad html_url falls back to CROSSMAC_RELEASES_PAGE
        releaseMode = "badurl";
        const badUrlInfo = await appUpdater.checkForCrossMacUpdate({
          currentVersion: "1.2.2",
          apiUrl: `${baseUrl}/api/releases/latest`,
          allowTestOrigin: true,
        });
        assert.equal(badUrlInfo.releaseUrl, appUpdater.CROSSMAC_RELEASES_PAGE);

        // Up to date
        releaseMode = "uptodate";
        const upToDate = await appUpdater.checkForCrossMacUpdate({
          currentVersion: "1.2.2",
          apiUrl: `${baseUrl}/api/releases/latest`,
          allowTestOrigin: true,
        });
        assert.equal(upToDate.updateAvailable, false);

        // Draft rejected
        releaseMode = "draft";
        await assert.rejects(() => appUpdater.checkForCrossMacUpdate({
          currentVersion: "1.2.2",
          apiUrl: `${baseUrl}/api/releases/latest`,
          allowTestOrigin: true,
        }), /draft/i);

        // Download + SHA-256 verify
        const phases = [];
        const dl1 = await appUpdater.downloadCrossMacUpdate({
          releaseInfo: info,
          destDir: updatesDir,
          allowTestOrigin: true,
          onProgress: (p) => phases.push(p.phase),
        });
        assert.equal(dl1.ok, true);
        assert.equal(dl1.verifiedSha256, true);
        assert.equal(dl1.sha256, installerSha);
        assert.equal(dl1.reusedDownload, false);
        assert.equal(downloadHits, 1);
        assert.ok(phases.includes("downloading"));
        assert.ok(phases.includes("verifying"));
        assert.ok(phases.includes("ready"));
        assert.equal(fs.existsSync(dl1.filePath), true);
        assert.equal(fs.existsSync(`${dl1.filePath}.part`), false);

        // Reuse verified download
        const dl2 = await appUpdater.downloadCrossMacUpdate({
          releaseInfo: info,
          destDir: updatesDir,
          allowTestOrigin: true,
        });
        assert.equal(dl2.ok, true);
        assert.equal(dl2.reusedDownload, true);
        assert.equal(downloadHits, 1);

        // Missing checksum entry rejected
        checksumMode = "missing";
        await assert.rejects(() => appUpdater.downloadCrossMacUpdate({
          releaseInfo: info,
          destDir: updatesDir,
          allowTestOrigin: true,
        }), /Release checksum file does not list this installer\./);

        // Mismatch deletes .part
        checksumMode = "mismatch";
        const mismatchDir = path.join(tmpHome, "updates-mismatch");
        await assert.rejects(() => appUpdater.downloadCrossMacUpdate({
          releaseInfo: info,
          destDir: mismatchDir,
          allowTestOrigin: true,
        }), /SHA-256 verification failed/);
        assert.equal(fs.existsSync(path.join(mismatchDir, setupName)), false);
        assert.equal(fs.existsSync(path.join(mismatchDir, `${setupName}.part`)), false);

        // Traversal / non-exe filenames rejected
        await assert.rejects(() => appUpdater.downloadCrossMacUpdate({
          releaseInfo: { ...info, setupAsset: { ...info.setupAsset, name: "../evil.exe" } },
          destDir: updatesDir,
          allowTestOrigin: true,
        }));
        await assert.rejects(() => appUpdater.downloadCrossMacUpdate({
          releaseInfo: { ...info, setupAsset: { ...info.setupAsset, name: "Setup.msi" } },
          destDir: updatesDir,
          allowTestOrigin: true,
        }));

        // Launcher guards + detached spawn
        assert.throws(() => appUpdater.launchCrossMacInstaller(path.join(updatesDir, "..", "outside.exe"), { updatesDir }));
        const nonExe = path.join(updatesDir, "notes.txt");
        fs.writeFileSync(nonExe, "hi", "utf8");
        assert.throws(() => appUpdater.launchCrossMacInstaller(nonExe, { updatesDir }));
        assert.throws(() => appUpdater.launchCrossMacInstaller(path.join(updatesDir, "missing.exe"), { updatesDir }));

        let spawnCall = null;
        let unreffed = false;
        let errHandlerBound = false;
        const launchRes = appUpdater.launchCrossMacInstaller(dl1.filePath, {
          updatesDir,
          spawnFn: (cmd, args, opts) => {
            spawnCall = { cmd, args, opts };
            return {
              on: (evt) => { if (evt === "error") errHandlerBound = true; },
              unref: () => { unreffed = true; },
            };
          },
        });
        assert.equal(launchRes.ok, true);
        assert.equal(launchRes.launched, true);
        assert.equal(spawnCall.cmd, path.resolve(dl1.filePath));
        assert.deepEqual(spawnCall.args, []);
        assert.equal(spawnCall.opts.detached, true);
        assert.equal(spawnCall.opts.stdio, "ignore");
        assert.equal(errHandlerBound, true);
        assert.equal(unreffed, true);
      } finally {
        await closeServer(srv);
      }

      // UI / IPC / Preload markers
      const root = path.resolve(__dirname, "..");
      const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
      const css = fs.readFileSync(path.join(root, "ui", "styles.css"), "utf8");
      const preload = fs.readFileSync(path.join(root, "preload.js"), "utf8");
      const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
      const appSrc = fs.readFileSync(path.join(root, "ui", "app.js"), "utf8");

      for (const id of [
        "nav-settings",
        "nav-settings-update-pill",
        "setting-card-updates",
        "app-update-badge",
        "app-update-status",
        "opt-auto-update",
        "btn-app-check-update",
        "btn-app-install-update",
        "app-update-fill",
        "app-update-install-label",
        "btn-app-cancel-update",
        "btn-app-release-notes",
        "app-update-notes",
        "app-update-error",
      ]) {
        assert.ok(html.includes(`id="${id}"`), `Missing HTML marker id="${id}"`);
      }
      for (const cls of [".nav-update-pill", ".app-update-actions", ".app-update-notes", ".app-update-error"]) {
        assert.ok(css.includes(cls), `Missing CSS selector ${cls}`);
      }
      for (const fn of [
        "getAppUpdateState",
        "checkAppUpdate",
        "downloadAndInstallAppUpdate",
        "cancelAppUpdateDownload",
        "onAppUpdateProgress",
        "onAppUpdateAvailable",
      ]) {
        assert.ok(preload.includes(fn), `Missing preload API ${fn}`);
      }
      for (const ch of [
        '"app-check-update"',
        '"app-get-update-state"',
        '"app-download-install-update"',
        '"app-cancel-update-download"',
        '"app-update-available"',
        '"app-update-progress"',
        "isAllowedReleaseUrl",
      ]) {
        assert.ok(mainSrc.includes(ch), `Missing main.js marker ${ch}`);
      }
      assert.ok(appSrc.includes("applyAppUpdateInfo"), "Missing applyAppUpdateInfo in ui/app.js");
      assert.ok(appSrc.includes("onAppUpdateProgress"), "Missing onAppUpdateProgress wiring in ui/app.js");
      assert.ok(appSrc.includes("onAppUpdateAvailable"), "Missing onAppUpdateAvailable wiring in ui/app.js");
      assert.ok(appSrc.includes("getAppUpdateState"), "Missing getAppUpdateState wiring in ui/app.js");
      assert.equal(mainSrc.includes("opts?.releaseInfo"), false, "main.js must not trust renderer-supplied opts?.releaseInfo");
      assert.equal(appSrc.includes("downloadAndInstallAppUpdate({ releaseInfo"), false, "ui/app.js must not pass untrusted releaseInfo");
    });

    await test("uninstallBottle removes Mode 2 apps from wsmd/guest, handles queued and system apps, and leaves pure Mode 1 bottles isolated", async () => {
      const seen = [];
      let registeredApps = [{ id: "com.eugmars825.camup", name: "CamUP", version: "0.4.0", bundlePath: "/Applications/CamUP.app" }];
      let removeHandler = () => ({ ok: true, removedFromRegistry: true, guestRemoved: true, pendingGuestRemoval: false, isSystemApp: false });
      const srv = http.createServer((req, res) => {
        let body = "";
        req.on("data", (c) => { body += c.toString("utf8"); });
        req.on("end", () => {
          seen.push({ method: req.method, url: req.url, body });
          res.setHeader("Content-Type", "application/json");
          if (req.url === "/api/health") {
            res.end(JSON.stringify({ status: "ok", service: "wsmd" }));
          } else if (req.url === "/api/apps") {
            res.end(JSON.stringify(registeredApps));
          } else if (req.url === "/api/apps/remove" && req.method === "POST") {
            res.end(JSON.stringify(removeHandler(body)));
          } else {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false }));
          }
        });
      });
      await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
      const baseUrl = `http://127.0.0.1:${srv.address().port}`;

      const writeTestBottle = (id, meta) => {
        const dir = path.join(paths.bottlesDir(), id);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "bottle.json"), JSON.stringify(meta, null, 2) + "\n", "utf8");
        return dir;
      };

      try {
        // 1. Mode 2 bottle with running VM -> immediate guest removal.
        seen.length = 0;
        writeTestBottle("com.eugmars825.camup", {
          id: "com.eugmars825.camup",
          name: "CamUP",
          bundleId: "com.eugmars825.camup",
          launchMode: "external-runner",
          preferredMode: "external",
          supportsNative: false,
          guestBundlePath: "/Applications/CamUP.app",
        });
        const r1 = await bottles.uninstallBottle("com.eugmars825.camup", { daemonBaseUrl: baseUrl });
        assert.equal(r1.ok, true);
        assert.equal(r1.vmRemoval.attempted, true);
        assert.equal(r1.vmRemoval.ok, true);
        assert.equal(r1.vmRemoval.guestRemoved, true);
        assert.equal(r1.vmRemoval.pendingGuestRemoval, false);
        const rm1 = seen.find((s) => s.url === "/api/apps/remove");
        assert.ok(rm1, "Expected POST /api/apps/remove for Mode 2 bottle");
        assert.equal(rm1.body, "com.eugmars825.camup\n/Applications/CamUP.app");

        // 2. Mode 2 bottle with stopped VM -> queued removal on next boot.
        seen.length = 0;
        removeHandler = () => ({ ok: true, removedFromRegistry: true, guestRemoved: false, pendingGuestRemoval: true, isSystemApp: false });
        writeTestBottle("app.vela.browser", {
          id: "app.vela.browser",
          name: "Vela Browser",
          bundleId: "app.vela.browser",
          launchMode: "external-runner",
          preferredMode: "external",
          supportsNative: false,
          guestBundlePath: "/Applications/Vela Browser.app",
        });
        const r2 = await bottles.uninstallBottle("app.vela.browser", { daemonBaseUrl: baseUrl });
        assert.equal(r2.vmRemoval.attempted, true);
        assert.equal(r2.vmRemoval.guestRemoved, false);
        assert.equal(r2.vmRemoval.pendingGuestRemoval, true);

        // 3. Built-in Apple system app -> library-only removal flagged isSystemApp.
        seen.length = 0;
        removeHandler = () => ({ ok: true, removedFromRegistry: true, guestRemoved: false, pendingGuestRemoval: false, isSystemApp: true });
        writeTestBottle("com.apple.Safari", {
          id: "com.apple.Safari",
          name: "Safari",
          bundleId: "com.apple.Safari",
          launchMode: "external-runner",
          preferredMode: "external",
          supportsNative: false,
          guestBundlePath: "/Applications/Safari.app",
        });
        const r3 = await bottles.uninstallBottle("com.apple.Safari", { daemonBaseUrl: baseUrl });
        assert.equal(r3.vmRemoval.attempted, true);
        assert.equal(r3.vmRemoval.isSystemApp, true);
        assert.equal(r3.vmRemoval.guestRemoved, false);

        // 4. Pure Mode 1 native bottle not in /api/apps -> never calls POST /api/apps/remove.
        seen.length = 0;
        registeredApps = [];
        writeTestBottle("com.example.nativeapp", {
          id: "com.example.nativeapp",
          name: "Native App",
          bundleId: "com.example.nativeapp",
          launchMode: "electron",
          preferredMode: "native",
          supportsNative: true,
        });
        const r4 = await bottles.uninstallBottle("com.example.nativeapp", { daemonBaseUrl: baseUrl });
        assert.equal(r4.vmRemoval.attempted, false);
        assert.equal(seen.some((s) => s.url === "/api/apps/remove"), false);
      } finally {
        await closeServer(srv);
      }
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
