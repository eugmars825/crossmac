"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "crossmac-v120-test-"));
process.env.CROSSMAC_HOME = tmpHome;

const wsmDaemon = require("../engine/wsm-daemon");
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
          if (req.url === "/api/health") res.end(JSON.stringify({ status: "ok" }));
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
        "engine/optional-runner.js",
        "engine/wsm-daemon.js",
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

    console.log(`\nALL ${passed} TESTS PASSED`);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
