"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "crossmac-v112-test-"));
process.env.CROSSMAC_HOME = tmpHome;

const bottles = require("../engine/bottles");
const optionalRunner = require("../engine/optional-runner");
const paths = require("../engine/paths");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

function main() {
  const root = path.resolve(__dirname, "..");
  const nodeExe = process.execPath;

  try {
    test("isolated CROSSMAC_HOME is active", () => {
      assert.equal(paths.isIsolatedTestMode(), true);
      assert.equal(paths.getHome(), tmpHome);
    });

    test("fresh readSettings() returns welcomeCompleted: false", () => {
      const settings = bottles.readSettings();
      assert.equal(settings.welcomeCompleted, false);
      assert.equal(settings.theme, "dark");
      assert.equal(settings.windowMaterial, "mica");
      assert.equal(settings.optionalRunner.enabled, false);
    });

    test("readSettings() normalizes non-boolean welcomeCompleted values", () => {
      fs.mkdirSync(paths.getHome(), { recursive: true });
      fs.writeFileSync(
        paths.configPath(),
        JSON.stringify({ welcomeCompleted: "yes", theme: "dark" }, null, 2),
        "utf8"
      );
      assert.equal(bottles.readSettings().welcomeCompleted, true);

      fs.writeFileSync(
        paths.configPath(),
        JSON.stringify({ welcomeCompleted: 0, theme: "dark" }, null, 2),
        "utf8"
      );
      assert.equal(bottles.readSettings().welcomeCompleted, false);
    });

    test("saveSettings({ welcomeCompleted: true }) persists without clobbering other fields", () => {
      fs.rmSync(paths.configPath(), { force: true });
      bottles.saveSettings({
        theme: "light",
        windowMaterial: "acrylic",
        optionalRunner: { enabled: true, provider: "wsm", customCommand: "" },
      });

      const saved = bottles.saveSettings({ welcomeCompleted: true });
      assert.equal(saved.welcomeCompleted, true);
      assert.equal(saved.theme, "light");
      assert.equal(saved.windowMaterial, "acrylic");
      assert.equal(saved.optionalRunner.enabled, true);
      assert.equal(saved.optionalRunner.provider, "wsm");

      const reloaded = bottles.readSettings();
      assert.equal(reloaded.welcomeCompleted, true);
      assert.equal(reloaded.theme, "light");
      assert.equal(reloaded.windowMaterial, "acrylic");
      assert.equal(reloaded.optionalRunner.enabled, true);
      assert.equal(reloaded.optionalRunner.provider, "wsm");
    });

    test("saving other settings preserves welcomeCompleted: true", () => {
      const afterTheme = bottles.saveSettings({ theme: "dark" });
      assert.equal(afterTheme.welcomeCompleted, true);
      assert.equal(afterTheme.theme, "dark");
      assert.equal(afterTheme.windowMaterial, "acrylic");
      assert.equal(afterTheme.optionalRunner.enabled, true);

      const reloaded = bottles.readSettings();
      assert.equal(reloaded.welcomeCompleted, true);
      assert.equal(reloaded.theme, "dark");
      assert.equal(reloaded.windowMaterial, "acrylic");
    });

    test("package.json version is >= 1.1.2 and main.js / preload.js pass node --check", () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
      assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
      const [maj, min, pat] = pkg.version.split(".").map(Number);
      const atLeast112 = maj > 1 || (maj === 1 && (min > 1 || (min === 1 && pat >= 2)));
      assert.equal(atLeast112, true, `Expected version >= 1.1.2, got ${pkg.version}`);

      execFileSync(nodeExe, ["--check", path.join(root, "main.js")], { windowsHide: true });
      execFileSync(nodeExe, ["--check", path.join(root, "preload.js")], { windowsHide: true });

      const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
      assert.match(mainSrc, /--crossmac-smoke=\$\{SMOKE \? "1" : "0"\}/);

      const preloadSrc = fs.readFileSync(path.join(root, "preload.js"), "utf8");
      assert.match(preloadSrc, /isSmoke:\s*readAdditionalArg\("--crossmac-smoke=",\s*"0"\)\s*===\s*"1"/);

      const optSrc = fs.readFileSync(path.join(root, "engine", "optional-runner.js"), "utf8");
      assert.equal(optionalRunner.CROSSMAC_USER_AGENT, `CrossMac/${pkg.version}`);
      assert.equal(/CrossMac\/\d+\.\d+\.\d+/.test(optSrc), false, "Found hardcoded CrossMac semver User-Agent in optional-runner.js");
    });

    test("owned files contain zero em dashes", () => {
      const owned = [
        "engine/bottles.js",
        "engine/optional-runner.js",
        "main.js",
        "preload.js",
        "package.json",
        "tests/test-v112-welcome.js",
      ];
      for (const rel of owned) {
        const text = fs.readFileSync(path.join(root, rel), "utf8");
        assert.equal(text.includes("\u2014"), false, `Unexpected em dash in ${rel}`);
      }
    });

    console.log(`\nALL ${passed} TESTS PASSED`);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

main();
