<p align="center">
  <img src="docs/assets/icon-rounded.png" alt="CrossMac rounded-corner app icon" width="96" height="96">
</p>

<h1 align="center">CrossMac</h1>

<p align="center">
  <strong>Run compatible macOS <code>.dmg</code> and <code>.zip</code> apps natively on Windows 10/11 like CrossOver, in seconds.</strong><br>
  No macOS VM. No Linux VM. No WSL. No Docker.
</p>

<p align="center">
  <a href="https://eugmars825.github.io/crossmac/"><strong>Live Website</strong></a> ·
  <a href="https://github.com/eugmars825/crossmac/releases"><strong>GitHub Releases</strong></a> ·
  <a href="DESIGN.md"><strong>Design System</strong></a> ·
  <a href="docs/WSM_INTEGRATION.md"><strong>WSM Architecture</strong></a>
</p>

CrossMac reads `.dmg`, `.zip`, and `.app` packages directly on Windows, extracts each app into an isolated folder ("bottle"), converts its `.icns` icon into a Windows `.ico`, creates Desktop and Start Menu shortcuts, and launches compatible apps through CrossMac's built-in Windows runtime.

<p align="center">
  <img src="docs/screenshots/bottles-dark.png" alt="CrossMac Bottles library in Dark Acrylic mode showing Freehand installed with converted icon, translucent blue-glass Launch button, and Built-in macOS System Apps shelf" width="880"><br>
  <em>Bottles library (Dark Acrylic): installed Mac apps launch natively on Windows with real frosted Acrylic glass, converted icons, translucent blue-glass controls, a full 56px continuous drag titlebar, and zero VM wait.</em>
</p>

## Why CrossMac

| Aspect | CrossMac | VM-Based Mac Runners |
| :--- | :--- | :--- |
| Install time | About 2 to 3 seconds for compatible apps | Minutes to hours for guest OS setup |
| Disk footprint | App bottle only | Multi-GB guest OS image |
| Background VM / WSL | None (runs directly on Windows) | Full VM or WSL layer |
| Windows integration | Native `.lnk` shortcuts, converted `.ico` icons, optional `.dmg` handler | Separate desktop environment |

## Screenshots

### Native Windows 11 DWM Glass & Unified Controls (v1.1.4)
- **Unified Sheer Windows 11 DWM Glass**: Switch live between **Mica**, **Mica Alt**, **Acrylic**, and **Solid** from the Sidebar or Settings. Transparent root surfaces respond dynamically to your live Windows 11 desktop backdrop and OS accent changes, paired with sheer achromatic glass surfaces, translucent blue-glass primary buttons, toggles, and checkboxes, a full `56px` continuous drag titlebar, translucent scrollbars, and graceful fallback on Windows 10.
- **Zero Native `<select>` Popups & Zero-Flash Motion**: All 7 dropdown controls share one custom animated glass menu (with full keyboard navigation and 200% zoom reflow), alongside pre-paint hydration that eliminates startup theme/material flicker, smooth modal and toast exit transitions, sliding segmented control thumbs, and full `prefers-reduced-motion` support.

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-mica-dark.png" alt="CrossMac Bottles view in Dark Acrylic mode with live Windows 11 DWM Acrylic backdrop and Sidebar Surface glass dropdown open showing Acrylic selected among Mica, Mica Alt, Acrylic, and Solid" width="100%"><br />
      <sub><strong>Dark Acrylic &amp; Surface Switcher</strong><br /><em>Shown in Dark Acrylic with live switching across Mica, Mica Alt, Acrylic, and Solid via a custom animated glass menu.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-acrylic-light.png" alt="CrossMac Settings in Light Acrylic mode with live Windows 11 DWM Acrylic backdrop, translucent blue-glass toggles and buttons, and custom animated glass dropdown open for Runner backend" width="100%"><br />
      <sub><strong>Light Acrylic &amp; Blue-Glass Controls</strong><br /><em>Real desktop backdrop compositing, translucent blue-glass switches, and zero native <code>&lt;select&gt;</code> popups.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-settings-dark.png" alt="CrossMac Settings in Dark Acrylic mode showing Built-in macOS Engine readiness checks, VM controls, and custom animated glass RAM dropdown open" width="100%"><br />
      <sub><strong>Dark Acrylic Settings &amp; Unified Glass Menus</strong><br /><em>Every selector uses one keyboard-navigable animated glass menu with translucent selection states.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/bottles-light.png" alt="CrossMac Bottles library in Light Acrylic mode showing Freehand installed with converted icon, translucent blue-glass Launch button, and Built-in macOS System Apps shelf" width="100%"><br />
      <sub><strong>Light Acrylic Bottles Library</strong><br /><em>Full WCAG AA contrast across sheer frosted Acrylic cards, search controls, translucent blue-glass actions, and badges.</em></sub>
    </td>
  </tr>
</table>

### Instant Inspection & Zero-VM Routing

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/inspector-recipe.png" alt="CrossMac Instant Inspector frosted glass modal in Dark Acrylic mode showing Freehand Native Recipe details, shortcut switches, and translucent blue-glass Install and Launch action" width="100%"><br />
      <sub><strong>Instant Inspector (Dark Acrylic)</strong><br /><em>Reads <code>.dmg</code> metadata, <code>.icns</code> icon, and binary architecture in under 1 second before creating a bottle.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/install-routing.png" alt="CrossMac Install App view in Dark Acrylic mode showing sheer glass dropzone, 3-row package routing matrix, and live host engine checks" width="100%"><br />
      <sub><strong>Zero-VM Package Routing Matrix (Dark Acrylic)</strong><br /><em>Routes Electron, Web, Java, Python, and recipes natively with live host checks and instant <code>macOS-Only Binary</code> flagging.</em></sub>
    </td>
  </tr>
</table>

### Built-in macOS System Apps Shelf & 3-Step Setup (v1.1.4)

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/system-apps-shelf.png" alt="CrossMac empty Bottles view in Dark Acrylic mode showing sheer glass dropzone and Built-in macOS System Apps shelf with Safari, Finder, App Store, System Settings, Console, and Disk Utility" width="100%"><br />
      <sub><strong>Built-in macOS System Apps Shelf (Dark Acrylic)</strong><br /><em>Original inline vector icons for six macOS system apps with 0 MB overhead until clicked.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/system-apps-guide.png" alt="CrossMac 3-step Guided macOS Engine Setup modal in Dark Acrylic mode opened by clicking Safari, showing PC readiness checks, 122 MB engine install button, and Apple SLA consent" width="100%"><br />
      <sub><strong>3-Step Guided macOS Engine Setup (Dark Acrylic)</strong><br /><em>Clicking any system app walks through PC checks, ~122 MB portable engine install, and Apple-direct provisioning.</em></sub>
    </td>
  </tr>
</table>

### Opt-In Mode 2: Two-Mode Switching & Built-in macOS Engine (v1.1.4)

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/two-mode-switch.png" alt="CrossMac Bottle Details frosted glass modal in Dark Acrylic mode showing per-app Zero-VM Native and External Runner sliding mode switcher for Freehand" width="100%"><br />
      <sub><strong>Two-Mode Per-App Switching (Dark Acrylic)</strong><br /><em>Switch compatible bottles between Zero-VM Native and External Runner without losing <code>userData</code>.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/optional-runner.png" alt="CrossMac Settings in Dark Acrylic mode showing Built-in macOS Engine (Mode 2) with live WHPX, RAM, Disk, and Vulkan checks, VM runtime controls, Mac Mode, and vCPUs, RAM, and Graphics selectors" width="100%"><br />
      <sub><strong>Built-in macOS Engine (Dark Acrylic, Mode 2)</strong><br /><em>Live readiness checks, VM lifecycle controls, Mac Mode, and hardware tuning inside CrossMac with no separate companion app.</em></sub>
    </td>
  </tr>
</table>

## What Works (and Honest Limits)

### Runs natively with zero VM
- **Dedicated Windows recipes**: Pre-tuned installs such as Microsoft Research Freehand (extracts `app.asar` from the Mac `.dmg`, applies Windows desktop patches, and attaches a native Windows ConPTY sidecar).
- **Pure Electron apps**: macOS `.dmg`/`.zip` Electron apps using JavaScript, HTML, and CSS without macOS-only native `.node` or `.dylib` addons.
- **Web / HTML bundles**: Launched inside an isolated native CrossMac window.
- **Java (`.jar`) archives**: Launched natively when Java is installed on Windows.
- **Pure Python bundles**: Installed into an isolated per-bottle virtual environment when Python is installed on Windows.

### Detected immediately as macOS-only
- **Compiled native macOS binaries** (Swift, Objective-C, AppKit, Metal Mach-O apps).
- There is no native Windows translation layer for Apple's closed-source AppKit and Metal frameworks. CrossMac inspects the binary header in under 1 second, labels it **`macOS-Only Binary`**, and stops before extraction so you do not waste time or disk space.
- **Optional Built-in macOS Engine (Mode 2, v1.1.4, off by default, no separate WSM install required)**: Mode 1 (Zero-VM Native) is always the default. If an app requires compiled Apple frameworks (Swift, AppKit, or Metal), activate Mode 2 in **Settings** or click any Built-in macOS System App for **1-click fresh setup**. CrossMac ships its own MSVC-compiled Apache-2.0 macOS runtime engine (`wsmd.exe`, `wsm.exe`, `wsmlaunch.exe`, built from vendored `native/wsm-engine/` upstream `mxhm11cr/WSM` source with `NOTICE` and `THIRD_PARTY_NOTICES.md`) alongside cached verified engine ZIP reuse and in-place `EPERM` sync fallback, automatic stale `vms.toml` and `apps.json` recovery after fresh macOS installs, and live macOS app sync with automatic reinstall from local `.dmg` when an app is missing inside the guest. Custom commands and [Darling](https://github.com/darlinghq/darling) in WSL2 remain available as alternatives, and existing standalone WSM runtimes are reused automatically if already installed. See [docs/WSM_INTEGRATION.md](docs/WSM_INTEGRATION.md) for the REA-verified endpoint map.
- **Built-in macOS System Apps shelf & 1-click guided setup (v1.1.4)**: The Bottles view includes a compact shelf for built-in macOS apps (**Safari**, **Finder**, **App Store**, **System Settings**, **Console**, and **Disk Utility**) rendered with original vector icons and zero VM overhead until clicked. Clicking any tile before provisioning opens the guided setup modal (PC compatibility check, automatic ~122 MB engine install if needed, and ~20 GB Apple-direct provisioning with explicit Apple SLA opt-in), then syncs and launches automatically once ready.

## Install (End Users)

Download `v1.1.4` from **[GitHub Releases](https://github.com/eugmars825/crossmac/releases/tag/v1.1.4)** (previous builds remain available in [Releases](https://github.com/eugmars825/crossmac/releases)):
- `CrossMac-1.1.4-win-x64-Setup.exe`: one-click per-user Windows installer with optional `.dmg` double-click association and seamless in-place upgrade from earlier versions.
- `CrossMac-1.1.4-win-x64-Portable.zip`: standalone portable build.
- `SHA256SUMS-1.1.4.txt`: SHA-256 verification checksums for both release packages.

## Build From Source (Developers)

### Prerequisites
- Windows 10 or 11 (x64)
- Node.js 22.12+
- 7-Zip (`7z.exe` on `PATH`, or placed with `7z.dll` inside `resources/tools/`)

### Commands

```bash
npm install
npm start
npm run dist:win
```

`npm run dist:win` outputs installers and the unpacked app into `dist/`.

### Optional Recipe Sidecars
Prebuilt native sidecars (such as the Freehand Windows backend) are intentionally excluded from Git via `.gitignore` to keep the repository lightweight. Place recipe sidecars under `resources/recipes/<recipe-id>/` before running `npm run dist:win`, or download the prebuilt installers from GitHub Releases.

## Architecture

- **`main.js`**: Electron desktop shell and `--launch-bottle=<dir>` zero-overhead shared runtime pivot that runs installed Electron bottles directly without downloading a second copy of Electron per app.
- **`engine/`**: Pure-Node `.dmg`/`.zip` inspector (`inspector.js`), XML and binary plist parser (`plist.js`), `.icns` to multi-size `.ico` converter (`icns.js`), ASAR reader/extractor (`asar.js`), Mach-O binary detector, atomic bottle staging with `userData` preservation (`bottles.js`), recipe matching (`recipes.js`), and Windows shortcut / `.dmg` handler helpers (`windows-os.js`).
- **`ui/`**: Accessible Dark and Light desktop UI with unified sheer Windows 11 DWM glass (`Mica`, `Mica Alt`, `Acrylic`, `Solid`), translucent blue-glass buttons/toggles/checkboxes, a full `56px` continuous drag titlebar, zero native `<select>` popups (custom animated `.glass-menu`), zero-flash pre-paint hydration and smooth transitions, keyboard navigation, modal focus traps, `prefers-reduced-motion` support, live bottle filtering (`Ctrl+K`), Undo restore on uninstall, and WCAG AA verified color tokens (see [DESIGN.md](DESIGN.md)).

## License, Credits, and Third-Party Notices

- CrossMac is released under the [MIT License](LICENSE).
- Bundled release builds include **7-Zip** (`7z.exe`, `7z.dll`), licensed under the GNU LGPL-2.1. See [resources/tools/7z-LICENSE.txt](resources/tools/7z-LICENSE.txt) for details.
- **WSM (Windows Subsystem for macOS)** by `mxhm11cr` and contributors ([github.com/mxhm11cr/WSM](https://github.com/mxhm11cr/WSM), Apache-2.0): vendored source in `native/wsm-engine/` (see [NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)) powers the optional Mode 2 macOS runtime daemon (`wsmd.exe` on `127.0.0.1:17421`) and CLI (`wsm.exe` / `wsmlaunch.exe`). CrossMac never redistributes macOS or Apple system assets.
- **REA (Reverse Engineer Anything)** by `morluto` and contributors ([github.com/morluto/rea](https://github.com/morluto/rea), MIT): credited for static analysis of WSM's local UI API surface (see [docs/WSM_INTEGRATION.md](docs/WSM_INTEGRATION.md)).
- **Darling** ([github.com/darlinghq/darling](https://github.com/darlinghq/darling), GPL-3.0): credited as an optional user-installed WSL2 runner link.
- **Apple macOS Software License Agreement notice**: Optional Mode 2 downloads macOS directly from Apple subject to Apple's macOS Software License Agreement, which restricts macOS to Apple-branded hardware. Users who choose to enable Mode 2 are responsible for complying with Apple's terms; CrossMac does not redistribute macOS or Apple system assets.
