import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(siteRoot, "..");
const outDir = path.join(siteRoot, "public", "media");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const copies = [
  ["docs/assets/icon-rounded.png", "icon-rounded.png"],
  ["docs/assets/social-preview.png", "social-preview.png"],
  ["docs/assets/crossmac-demo-16x9.mp4", "crossmac-demo-16x9.mp4"],
  ["docs/screenshots/bottles-dark.png", "bottles-dark.png"],
  ["docs/screenshots/bottles-light.png", "bottles-light.png"],
  ["docs/screenshots/glass-mica-dark.png", "glass-mica-dark.png"],
  ["docs/screenshots/glass-acrylic-light.png", "glass-acrylic-light.png"],
  ["docs/screenshots/glass-settings-dark.png", "glass-settings-dark.png"],
  ["docs/screenshots/inspector-recipe.png", "inspector-recipe.png"],
  ["docs/screenshots/install-routing.png", "install-routing.png"],
  ["docs/screenshots/two-mode-switch.png", "two-mode-switch.png"],
  ["docs/screenshots/optional-runner.png", "optional-runner.png"],
  ["docs/screenshots/system-apps-shelf.png", "system-apps-shelf.png"],
  ["docs/screenshots/system-apps-guide.png", "system-apps-guide.png"],
  ["docs/screenshots/macos-vm-coherence.png", "macos-vm-coherence.png"],
];

for (const [srcRel, dstName] of copies) {
  const src = path.join(repoRoot, srcRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required asset: ${src}`);
  }
  fs.copyFileSync(src, path.join(outDir, dstName));
}
console.log(`Synced ${copies.length} media assets into public/media/`);
