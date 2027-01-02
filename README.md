<p align="center">
  <img src="docs/assets/icon-rounded.png" alt="CrossMac rounded-corner app icon" width="108" height="108">
</p>

<h1 align="center">CrossMac</h1>

<p align="center">
  <strong>Run Mac <code>.dmg</code> and <code>.zip</code> apps on Windows 10/11.</strong><br>
  Compatible apps launch natively in 2 seconds (Zero-VM). Mac-only Swift, AppKit, and Metal apps run via CrossMac's built-in 1-click macOS engine.
</p>

<p align="center">
  <a href="https://crossmac.pages.dev/"><strong>Live Website</strong></a> ·
  <a href="https://crossmac.pages.dev/#overview"><strong>Demo Reel</strong></a> ·
  <a href="https://github.com/eugmars825/crossmac/releases/tag/v1.2.3"><strong>Download v1.2.3</strong></a> ·
  <a href="COMPATIBILITY.md"><strong>Tested Apps</strong></a> ·
  <a href="DESIGN.md"><strong>Design System</strong></a> ·
  <a href="SECURITY.md"><strong>Security &amp; Verify</strong></a>
</p>

> **Latest Release:** `v1.2.3` · Windows 10/11 x64 · MIT + Apache-2.0 Engine · CI Verified on `windows-2022`

<p align="center">
  <img src="docs/assets/social-preview.png" alt="CrossMac Windows 11 Sheer Glass banner showing Mode 1 Zero-VM native bottles, Mode 2 built-in macOS engine, Coherence windows, 1-drag file copy, and auto-updates" width="880"><br>
  <em>Two modes in one Windows 11 Sheer Glass app: instant Zero-VM native bottles by default, plus an opt-in built-in macOS engine when a compiled binary needs it.</em><br>
  <sub>Watch the 15s 16:9 showcase reel on the <a href="https://crossmac.pages.dev/#overview">live website</a> or open <a href="docs/assets/crossmac-demo-16x9.mp4">crossmac-demo-16x9.mp4</a>.</sub>
</p>

## Two Modes at a Glance

| Aspect | Mode 1: Zero-VM Native (Default) | Mode 2: Built-in macOS Engine (Opt-In) | Traditional VM Setup |
| :--- | :--- | :--- | :--- |
| Install time | ~2 to 3 seconds | 1-click engine (~122 MB) + Apple-direct macOS | Manual setup, hours |
| Disk footprint | App bottle only | ~20 GB shared macOS disk | Multi-GB per VM |
| Best for | Electron, web, Java, Python, recipes | Swift, Objective-C, AppKit, Metal apps | General OS emulation |
| Windows integration | Native `.lnk`, `.ico`, optional `.dmg` handler | Coherence windows, 1-drag Finder/Desktop copy, Tray Pause (0% CPU), `wsm` password controls, `~/Windows` drives | Separate desktop box |

## Tested Mac Apps

| App | Version | Mode | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Freehand** | `0.1.5` | Mode 1 & Mode 2 | Verified | Native Windows recipe (Zero-VM); also verified in Mode 2 |
| **Safari** | `26.6.2` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **Finder** | `26.4` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **App Store** | `3.0` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **System Settings** | `15.0` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **Vela Browser** | `0.3.1` | Mode 2 | Verified | Live tested from universal `.dmg` on macOS Tahoe |
| **Zigzag** | `1.0.1` | Mode 2 | Verified | Live tested from `.dmg` on macOS Tahoe |
| **CamUP** | `0.4.0` | Mode 2 | Verified | Live tested from x86_64 `.dmg` on macOS Tahoe |

See **[COMPATIBILITY.md](COMPATIBILITY.md)** for full details or **[Submit a Tested Mac App](https://github.com/eugmars825/crossmac/issues/new?template=tested-app.yml)**.

## Screenshots

### Core Workflows

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/inspector-recipe.png" alt="CrossMac Instant Inspector frosted glass modal in Dark Acrylic mode" width="100%"><br />
      <sub><strong>Instant Inspector</strong><br /><em>Reads <code>.dmg</code> metadata, <code>.icns</code> icon, and binary architecture in under 1 second.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/install-routing.png" alt="CrossMac Install App view with package routing matrix" width="100%"><br />
      <sub><strong>Smart Package Routing</strong><br /><em>Routes compatible apps natively with zero VM and flags compiled macOS binaries instantly.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/system-apps-shelf.png" alt="Built-in macOS System Apps shelf in Dark Acrylic" width="100%"><br />
      <sub><strong>Built-in macOS System Apps</strong><br /><em>Safari, Finder, App Store, System Settings, Console, and Disk Utility with 0 MB overhead until clicked.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/macos-vm-coherence.png" alt="CrossMac MacOS VM Coherence view in Dark Acrylic mode showing MacOS VM &amp; Coherence, Pause 0% CPU, Share Windows Drives, Open ~/Windows in Finder, Keep in System Tray, masked wsm admin password row, and Quick Launch Mac Apps" width="100%"><br />
      <sub><strong>MacOS VM &amp; Coherence (Mode 2)</strong><br /><em>One-drag Finder and Mac Desktop copy, two-way <code>Ctrl+C</code>/<code>Ctrl+V</code> file copy-paste, masked <code>wsm</code> admin password Show/Copy/Change, and <code>~/Windows</code> drive sharing.</em></sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>More Windows 11 Sheer Glass &amp; Theme Screenshots (Acrylic, Mica, Light Mode, Two-Mode Switch)</strong></summary>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-mica-dark.png" alt="CrossMac Surface glass switcher open in Dark Acrylic" width="100%"><br />
      <sub><strong>Dark Acrylic &amp; Surface Switcher</strong><br /><em>Live switching across Mica, Mica Alt, Acrylic, and Solid via a custom animated glass menu.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-acrylic-light.png" alt="CrossMac Settings in Light Acrylic mode" width="100%"><br />
      <sub><strong>Light Acrylic &amp; Blue-Glass Controls</strong><br /><em>Real desktop backdrop compositing and zero native <code>&lt;select&gt;</code> popups.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-settings-dark.png" alt="CrossMac Settings in Dark Acrylic mode showing the 4-tab sidebar, CrossMac updates card with v1.2.2 Up to date status, Check for Updates button, and Check on startup toggle" width="100%"><br />
      <sub><strong>Dark Acrylic Settings &amp; Updates</strong><br /><em>Built-in <code>CrossMac updates</code> scanner with SHA-256 verified 1-click install, 4-tab sidebar, and unified glass controls.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/bottles-light.png" alt="CrossMac Bottles library in Light Acrylic mode" width="100%"><br />
      <sub><strong>Light Acrylic Bottles Library</strong><br /><em>WCAG AA contrast across sheer frosted Acrylic cards and blue-glass actions.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/two-mode-switch.png" alt="CrossMac Bottle Details two-mode switcher" width="100%"><br />
      <sub><strong>Two-Mode Per-App Switching</strong><br /><em>Switch compatible bottles between Zero-VM Native and External Runner without losing <code>userData</code>.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/system-apps-guide.png" alt="CrossMac Guided macOS Engine Setup modal" width="100%"><br />
      <sub><strong>1-Click Guided macOS Setup</strong><br /><em>PC check, automatic ~122 MB engine install, and Apple-direct provisioning with SLA consent.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/optional-runner.png" alt="CrossMac Settings Mode 2 Built-in macOS Engine panel" width="100%"><br />
      <sub><strong>Built-in macOS Engine Settings (Mode 2)</strong><br /><em>Live WHPX, RAM, Disk, and Vulkan checks, VM controls, UI scale, compact disk, and auto-start.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/bottles-dark.png" alt="CrossMac Bottles library in Dark Acrylic mode showing the 4-tab sidebar with MacOS VM, installed Mac apps, and blue-glass Launch buttons" width="100%"><br />
      <sub><strong>Dark Acrylic Bottles Library</strong><br /><em>4-tab sidebar with <code>MacOS VM</code>, sheer frosted Acrylic cards, converted <code>.ico</code> icons, and blue-glass Launch actions.</em></sub>
    </td>
  </tr>
</table>

</details>

## Release Versions

| Version | Status | Date | Highlights |
| :--- | :--- | :--- | :--- |
| **[v1.2.3](https://github.com/eugmars825/crossmac/releases/tag/v1.2.3)** | Latest | 2027-01-02 | Single-bottle removal uninstalls the Mac app from `MacOS VM` (live when running, queued for next boot when stopped; built-in Apple apps protected), automatic `%LOCALAPPDATA%\CrossMac\macos-runtime` root resolution and wrong-root daemon auto-recovery, and revised `v1.3.0`/`v1.4.0`/`v1.5.0` roadmap |
| **[v1.2.2](https://github.com/eugmars825/crossmac/releases/tag/v1.2.2)** | Prior | 2026-12-31 | One-drag Finder and Mac Desktop copy, bidirectional `Ctrl+C`/`Ctrl+V` file copy-paste, engine auto-upgrade with 1-click **Restart Engine Now**, `MacOS VM` admin password (`wsm`) Show/Copy/Change and Tray copy, Settings **CrossMac updates** scanner with SHA-256 verified 1-click install, Inspector `Done / Open` footer, foreground window pop-out, and Coherence `layer=101` Finder fix |
| **[v1.2.0](https://github.com/eugmars825/crossmac/releases/tag/v1.2.0)** | Prior | 2026-12-30 | Sidebar `macOS VM` tab (Coherence vs. Mac Desktop, Pause 0% CPU, Guide, Keyboard Shortcuts), Windows System Tray menu with optional Keep in Tray on Close, `~/Windows` drive sharing with Open `~/Windows` in Finder and drag-and-drop onto Mode 2 Bottle cards / shared drop box, UI Scale / Compact Disk / Auto-Start, and C++ path/UTF-8 hardening |
| **[v1.1.4](https://github.com/eugmars825/crossmac/releases/tag/v1.1.4)** | Archive | 2026-12-27 | Bundled MSVC-compiled Apache-2.0 engine, 1-click fresh setup, live macOS app sync & auto-reinstall, `EPERM` update fallback |
| **[v1.1.3](https://github.com/eugmars825/crossmac/releases/tag/v1.1.3)** | Archive | 2026-12-27 | Junction-safe updates, `vms.toml` auto-reconciliation, daemon-first `.dmg` install, cancellable Inspector |
| **[v1.1.2](https://github.com/eugmars825/crossmac/releases/tag/v1.1.2)** | Archive | 2026-12-27 | Interactive 4-step Welcome Tutorial with live theme/material preview |
| **[v1.1.1](https://github.com/eugmars825/crossmac/releases/tag/v1.1.1)** | Archive | 2026-12-27 | 1-click WHPX enablement and retryable engine updates |
| **[v1.1.0](https://github.com/eugmars825/crossmac/releases/tag/v1.1.0)** | Archive | 2026-12-26 | Native Windows 11 DWM Glass (Mica, Mica Alt, Acrylic, Solid) and custom glass dropdowns |
| **[v1.0.0](https://github.com/eugmars825/crossmac/releases/tag/v1.0.0)** | Archive | 2026-12-24 | Initial Zero-VM Mac `.dmg`/`.zip` native Windows bottles release |

## Roadmap

- **`v1.3.0` (Planned)**: Opt-in **iPhone, iPad, and watchOS** Developer Simulator tab inside Mode 2 macOS (`xcrun simctl` for iOS, iPadOS, and paired Apple Watch simulators, plus built-in `wsm-sim-tune.sh` tuning).
- **`v1.4.0` (Planned)**: Opt-in **Windows 10 / 11 Sandbox VM** (bring your own Windows 10 or 11 `.iso`, link it, and run; CrossMac never redistributes Windows ISOs) sharing the same feature set as `MacOS VM`: sidebar tab, Coherence/windowed mode, Pause (`0%` CPU), System Tray controls, 1-drag file copy, two-way `Ctrl+C`/`Ctrl+V` file and clipboard sharing, shared host drives, UI scale, and Compact Disk.
- **`v1.5.0` (Planned)**: Opt-in **WSA / Android `.apk` Bottles** (Windows Subsystem for Android / Android runtime) reusing CrossMac's Bottles grid, WHPX/Vulkan setup, and the same `MacOS VM` controls: sidebar tab, rootless Coherence app windows, Pause (`0%` CPU), System Tray controls, 1-drag file copy, two-way file and clipboard sharing, and shared host folder.

## Install & Verify Checksums

Download `v1.2.3` from **[GitHub Releases](https://github.com/eugmars825/crossmac/releases/tag/v1.2.3)**:
- `CrossMac-1.2.3-win-x64-Setup.exe`: one-click per-user Windows installer with optional `.dmg` handler and in-place upgrades.
- `CrossMac-1.2.3-win-x64-Portable.zip`: standalone portable build.
- `SHA256SUMS-1.2.3.txt`: SHA-256 verification checksums.

```powershell
Get-FileHash -Algorithm SHA256 .\CrossMac-1.2.3-win-x64-Setup.exe
Get-FileHash -Algorithm SHA256 .\CrossMac-1.2.3-win-x64-Portable.zip
```

See **[SECURITY.md](SECURITY.md)** for SmartScreen info and how to inspect or trigger reproducible Windows builds via **[CrossMac CI](.github/workflows/ci.yml)** and **[Build Windows Release](.github/workflows/release-build.yml)**.

## Build From Source (Developers)

```bash
npm install
npm start
npm run test:native
npm run dist:win
```

Prerequisites: Windows 10/11 (x64), Node.js 22.12+, and 7-Zip (`7z.exe` on `PATH` or inside `resources/tools/`). Building the optional native engine (`npm run test:native`) requires Visual Studio 2022 C++ Build Tools.

## Architecture

- **`main.js`**: Electron shell, `--launch-bottle=<dir>` shared runtime pivot, Windows System Tray companion, and IPC bridge.
- **`engine/`**: Pure-Node `.dmg`/`.zip` inspector (`inspector.js`), plist parser (`plist.js`), `.icns` to `.ico` converter (`icns.js`), ASAR extractor (`asar.js`), bottle manager (`bottles.js`), loopback runtime client (`wsm-daemon.js`), and tray menu builder (`tray-menu.js`).
- **`native/wsm-engine/`**: Vendored Apache-2.0 macOS runtime engine source compiled via `scripts/build-native-engine.js`.
- **`ui/`**: Dark and Light Windows 11 Sheer Glass UI with Bottles, Install App, MacOS VM (Coherence controls, `wsm` admin password, Guide, Shortcuts), and Settings (including CrossMac updates scanner).

## License, Credits, and Third-Party Notices

- CrossMac is released under the [MIT License](LICENSE).
- Bundled release builds include **7-Zip** (`7z.exe`, `7z.dll`), licensed under GNU LGPL-2.1 ([resources/tools/7z-LICENSE.txt](resources/tools/7z-LICENSE.txt)).
- **WSM (Windows Subsystem for macOS)** by `mxhm11cr` and contributors ([github.com/mxhm11cr/WSM](https://github.com/mxhm11cr/WSM), Apache-2.0): vendored source in `native/wsm-engine/` (see [NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). CrossMac never redistributes macOS or Apple system assets.
- **REA (Reverse Engineer Anything)** by `morluto` and contributors ([github.com/morluto/rea](https://github.com/morluto/rea), MIT): credited for static analysis of WSM's local API surface ([docs/WSM_INTEGRATION.md](docs/WSM_INTEGRATION.md)).
- **Darling** ([github.com/darlinghq/darling](https://github.com/darlinghq/darling), GPL-3.0): optional user-installed WSL2 runner link.
- **Apple macOS SLA notice**: Optional Mode 2 downloads macOS directly from Apple subject to Apple's macOS Software License Agreement. Users who enable Mode 2 are responsible for complying with Apple's terms.
