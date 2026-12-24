<p align="center">
  <img src="docs/assets/icon-rounded.png" alt="CrossMac rounded-corner app icon" width="84" height="84">
</p>

<h1 align="center">CrossMac v1.1.0</h1>

<p align="center">
  <strong>Opt-in external runner support for macOS-only binaries, with zero-VM kept as the default.</strong><br>
  No macOS VM. No Linux VM. No WSL. No Docker required by default.
</p>

<p align="center">
  <img src="docs/screenshots/bottles-dark.png" alt="CrossMac Bottles library in Dark mode showing Freehand installed with converted icon and one-click Launch" width="840"><br>
  <em>Zero-VM default: compatible Mac apps still install and launch natively on Windows with converted icons and shortcuts.</em>
</p>

<p align="center">
  <img src="docs/screenshots/two-mode-switch.png" alt="CrossMac Bottle Details showing per-app Zero-VM Native and External Runner mode switching for Freehand" width="840"><br>
  <em>Two-mode per-app switching: switch compatible bottles between <strong>Zero-VM Native</strong> and <strong>External Runner</strong> while keeping <code>userData</code> intact.</em>
</p>

<p align="center">
  <img src="docs/screenshots/optional-runner.png" alt="CrossMac Settings showing Guided WSM setup with live WHPX, RAM, Disk, and Vulkan readiness checks, official WSM installer button, and Sync WSM Apps action" width="840"><br>
  <em>Guided WSM setup (off by default): check PC readiness, download or update the SHA-256-verified official WSM installer, and sync registered WSM apps into Bottles without overwriting native apps.</em>
</p>

## Downloads

| File | Size | SHA-256 |
| :--- | ---: | :--- |
| `CrossMac-1.1.0-win-x64-Setup.exe` | 141.8 MB | `3c613f7bae76b22d66278537d3c5bb7381e3cc5ea48099ce98ecd7e435faf623` |
| `CrossMac-1.1.0-win-x64-Portable.zip` | 177.7 MB | `85383cade379cfe66f6885242fe64622d4e79dbd663df3cb995870e4f3f95231` |
| `SHA256SUMS-1.1.0.txt` | Text checksums | Verify both downloads locally |

Note: Installers are currently unsigned, so Windows SmartScreen may show a prompt on first run.

## What's New in v1.1.0

- **Guided WSM Setup Flow inside Mode 2 (off by default)**:
  - **PC readiness check (`Check PC`)**: checks `WHPX`, `RAM`, `Disk`, and `Vulkan / GPU` without admin rights (and uses real `wsm.exe doctor` JSON output when WSM is already installed).
  - **SHA-256-verified official WSM installer download**: fetches the latest `WSM-Setup-*.exe` and matching `.sha256` from `mxhm11cr/WSM` GitHub Releases over allowlisted HTTPS hosts, verifies the SHA-256 hash before launching, and streams progress directly inside the button.
  - **One-click WSM app sync (`Sync WSM Apps to Bottles`)**: parses `wsm.exe apps` JSON, copies app `.ico` icons when available, skips existing Zero-VM Native bottles so they are never overwritten, preserves `launchCount` on re-sync, and avoids bulk Desktop shortcut clutter.
- **Two-Mode Per-App Switching (`Zero-VM Native` | `External Runner`)**:
  - Mode 2 stays **dormant and off by default** so CrossMac remains 100% zero-VM out of the box. Zero-VM apps keep the Inspector mode bar hidden until you opt in.
  - Switch compatible bottles between **Zero-VM Native** and **External Runner** inside Bottle Details while preserving `userData`.
  - Compiled `macOS-Only Binary` packages stay clearly marked with **Activate optional VM mode** when Mode 2 is off, and require External Runner mode if added as a bottle.
- **Opt-in Optional macOS-Only Runner (off by default)**:
  - Honest disclosure that WSM requires heavy setup and a multi-GB macOS image you install yourself (~20 GB, ~40 to 60 min first-time setup). CrossMac never bundles or requires a VM.
  - **Custom command** template with safe argument tokenization (no shell injection) and `{path}` placeholder substitution.
  - **WSL2 / Darling** detection (`wsl.exe -- which darling`) with automatic Windows-to-Linux path translation.
  - **Real `mxhm11cr/WSM` CLI and launcher integration**: detects both `wsm.exe` and `wsmlaunch.exe`, parses `wsm.exe apps` and `wsm.exe doctor` JSON, launches registered bundles directly with `wsmlaunch.exe <bundleId>` (even if the original `.dmg`/`.zip` moved), installs new packages with `wsmlaunch.exe --install <file>`, and falls back to `wsm.exe open <path>`.
- **Direct upstream project links** inside Settings (only when opted in) using an allowlisted external-URL opener:
  - **WSM Official Releases (mxhm11cr/WSM)**: [github.com/mxhm11cr/WSM/releases](https://github.com/mxhm11cr/WSM/releases)
  - **Darling (macOS translation layer for Linux)**: [github.com/darlinghq/darling](https://github.com/darlinghq/darling)
- **Live runner log streaming**: Stream stdout/stderr and WSM action traces directly inside the Inspector sheet when launching through an optional runner.

## License and Third-Party Notices

- CrossMac is released under the [MIT License](LICENSE).
- Bundled release builds include **7-Zip** (`7z.exe`, `7z.dll`) under GNU LGPL-2.1 (see `resources/tools/7z-LICENSE.txt`).

<!-- When publishing to GitHub Releases, rewrite relative docs/... image URLs to https://raw.githubusercontent.com/<owner>/<repo>/main/docs/... so images render inline on the Releases page. -->
