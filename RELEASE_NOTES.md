<p align="center">
  <img src="docs/assets/icon-rounded.png" alt="CrossMac rounded-corner app icon" width="84" height="84">
</p>

<h1 align="center">CrossMac v1.1.0</h1>

<p align="center">
  <strong>Unified Windows 11 DWM Glass, Built-in macOS System Apps shelf, and opt-in Mode 2 Built-in macOS Engine, with zero-VM kept as the default.</strong><br>
  No macOS VM. No Linux VM. No WSL. No Docker required by default.
</p>

<p align="center">
  <img src="docs/screenshots/bottles-dark.png" alt="CrossMac Bottles library in Dark Acrylic mode showing Freehand installed with converted icon, translucent blue-glass Launch button, and Built-in macOS System Apps shelf" width="840"><br>
  <em>Zero-VM default in Dark Acrylic: compatible Mac apps install and launch natively on Windows with real frosted Acrylic glass, converted icons, translucent blue-glass actions, a full 56px continuous drag titlebar, and shortcuts.</em>
</p>

## Visual Showcase (All 11 Screens, Dark & Light Acrylic)

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-mica-dark.png" alt="CrossMac Bottles view in Dark Acrylic mode with live Windows 11 DWM Acrylic glass backdrop and Sidebar Surface glass dropdown open showing Acrylic selected among Mica, Mica Alt, Acrylic, and Solid" width="100%"><br />
      <sub><strong>Dark Acrylic &amp; Surface Switcher</strong><br /><em>Shown in Dark Acrylic with live switching across Mica, Mica Alt, Acrylic, and Solid via custom animated glass menus.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-acrylic-light.png" alt="CrossMac Settings in Light Acrylic mode with live Windows 11 DWM Acrylic glass backdrop, translucent blue-glass toggles and buttons, and custom animated glass dropdown open for Runner backend" width="100%"><br />
      <sub><strong>Light Acrylic &amp; Blue-Glass Controls</strong><br /><em>Real desktop backdrop compositing, translucent blue-glass switches, and zero native <code>&lt;select&gt;</code> popups.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/glass-settings-dark.png" alt="CrossMac Settings in Dark Acrylic mode showing Built-in macOS Engine readiness checks, VM controls, and custom animated glass RAM dropdown open" width="100%"><br />
      <sub><strong>Dark Acrylic Settings &amp; Unified Glass Menus</strong><br /><em>Every dropdown trigger shares one keyboard-navigable animated <code>.glass-menu</code>.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/bottles-light.png" alt="CrossMac Bottles library in Light Acrylic mode showing Freehand installed with converted icon, translucent blue-glass Launch button, and Built-in macOS System Apps shelf" width="100%"><br />
      <sub><strong>Light Acrylic Bottles Library</strong><br /><em>WCAG AA verified contrast across sheer frosted Acrylic cards, search controls, blue-glass actions, and badges.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/inspector-recipe.png" alt="CrossMac Instant Inspector frosted glass modal in Dark Acrylic mode open on Freehand showing Native Recipe details, shortcut switches, and translucent blue-glass Install and Launch button" width="100%"><br />
      <sub><strong>Instant Inspector (Dark Acrylic)</strong><br /><em>Reads <code>.dmg</code> metadata, <code>.icns</code> icons, and binary architecture in under 1 second before creating a bottle.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/install-routing.png" alt="CrossMac Install App view in Dark Acrylic mode showing sheer glass dropzone, 3-row package routing matrix, and live host engine checks" width="100%"><br />
      <sub><strong>Zero-VM Package Routing Matrix (Dark Acrylic)</strong><br /><em>Sheer glass dropzone, live host engine checks, and instant <code>macOS-Only Binary</code> flagging.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/system-apps-shelf.png" alt="CrossMac empty Bottles view in Dark Acrylic mode showing sheer glass dropzone and Built-in macOS System Apps shelf with Safari, Finder, App Store, System Settings, Console, and Disk Utility" width="100%"><br />
      <sub><strong>Built-in macOS System Apps Shelf (Dark Acrylic)</strong><br /><em>Compact launcher with original inline vector icons for six macOS system apps and 0 MB overhead until clicked.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/system-apps-guide.png" alt="CrossMac 3-step Guided macOS Engine Setup modal in Dark Acrylic mode opened by clicking Safari from the Built-in macOS System Apps shelf" width="100%"><br />
      <sub><strong>3-Step Guided macOS Engine Setup (Dark Acrylic)</strong><br /><em>Clicking any built-in macOS system app opens PC checks, ~122 MB engine install, and Apple-direct provisioning.</em></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/two-mode-switch.png" alt="CrossMac Bottle Details frosted glass modal in Dark Acrylic mode showing per-app Zero-VM Native and External Runner sliding mode switching for Freehand" width="100%"><br />
      <sub><strong>Two-Mode Per-App Switching (Dark Acrylic)</strong><br /><em>Toggle compatible bottles between Zero-VM Native and External Runner while keeping <code>userData</code> intact.</em></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/optional-runner.png" alt="CrossMac Settings in Dark Acrylic mode showing Built-in macOS Engine (Mode 2) with live WHPX, RAM, Disk, and Vulkan checks, VM runtime controls, Mac Mode, and vCPUs, RAM, and Graphics selectors" width="100%"><br />
      <sub><strong>Built-in macOS Engine (Dark Acrylic, Mode 2)</strong><br /><em>Clean CrossMac UI with live readiness checks, VM controls, Mac Mode, and hardware tuning right in Settings.</em></sub>
    </td>
  </tr>
</table>

## Downloads

| File | Size | SHA-256 |
| :--- | ---: | :--- |
| `CrossMac-1.1.0-win-x64-Setup.exe` | 141.8 MB | `7aa591d3d54178c5ecefe805311efa81bf5cc925e126ed69171d0028e8ddf096` |
| `CrossMac-1.1.0-win-x64-Portable.zip` | 177.7 MB | `9cd968df8511b3f3fe0d6aec498c6fff167aeb17dcbef68291b9b9eb079816cf` |
| `SHA256SUMS-1.1.0.txt` | Text checksums | Verify both downloads locally |

Note: Installers are currently unsigned, so Windows SmartScreen may show a prompt on first run.

## What's New in v1.1.0

- **Unified Sheer Windows 11 DWM Glass, Blue-Glass Controls, 56px Drag Bar & Zero-Flash Motion**:
  - Live Windows 11 DWM background responsiveness (`Mica`, `Mica Alt` via `tabbed`, `Acrylic`, and `Solid`) with transparent `html`/`body`/`.main` root surfaces, OS accent-color and window-restore re-sync, transparent `titleBarOverlay`, translucent scrollbars, and graceful matte fallback on Windows 10 and Solid mode.
  - Unified sheer achromatic glass surfaces paired with translucent blue-glass primary buttons, toggles, and checkboxes, a full `56px` continuous draggable titlebar and sidebar brand band, plus zero native `<select>` popups (all 7 dropdown triggers unified on one keyboard-navigable animated `.glass-menu`).
  - Pre-paint hydration eliminates startup theme/material flash, alongside smooth modal, dropdown, and toast exit transitions, sliding segmented control thumbs, full `prefers-reduced-motion` support, 200% zoom reflow with zero horizontal overflow, and 110/110 live button + 765/765 WCAG AA contrast verification.

- **Built-in macOS System Apps shelf & 3-step Guided Engine Setup**:
  - The Bottles view features a compact shelf for six built-in macOS system apps (**Safari**, **Finder**, **App Store**, **System Settings**, **Console**, and **Disk Utility**) using original inline vector icons before provisioning (zero Apple asset redistribution and zero idle VM overhead until clicked).
  - Clicking any system app tile before provisioning opens a 3-step guided setup modal (live PC compatibility checks, ~122 MB SHA-256-verified engine install, and ~20 GB Apple-direct provisioning with explicit Apple SLA opt-in or attaching an existing runtime), then automatically enables Mode 2, syncs apps, and launches the selected app once ready.
  - Fixed `syncWsmAppsToBottles` to pass `WSM_ROOT` context cleanly when querying registered apps from embedded runtimes.
- **Upgrade confirmation prompt in Setup**:
  - When an older or existing CrossMac version is detected in HKCU/HKLM, `CrossMac-1.1.0-win-x64-Setup.exe` shows an **OK/Cancel** dialog asking to uninstall the old version and install `v1.1.0`, while keeping user bottles and macOS runtime data intact. Silent (`/S`) installs skip the prompt automatically.
- **Built-in Portable macOS Engine for Mode 2 (zero separate WSM install required)**:
  - Mode 1 (**Zero-VM Native**) remains 100% standalone and the default.
  - When you opt in to Mode 2 for compiled Swift/AppKit/Metal apps, click **Install Built-in macOS Engine (~122 MB)**. CrossMac downloads the open-source portable archive (`WSM-*-win64.zip`) from official GitHub Releases over allowlisted HTTPS hosts, verifies its SHA-256, extracts it cleanly into `<CROSSMAC_HOME>\macos-runtime\` (isolated via `WSM_ROOT`), and preserves your VM disk and registered apps across updates.
  - **In-CrossMac macOS provisioning (`/api/setup/*`)**: choose storage folder or attach an existing runtime, explicitly accept Apple's macOS Software License Agreement, and watch live provisioning progress (~20 GB downloaded directly from Apple, never redistributed by CrossMac).
- **Full WSM Runtime Controls (`engine/wsm-daemon.js`)**:
  - Integrates directly with the embedded (or existing standalone) `wsmd.exe` loopback daemon (`http://127.0.0.1:17421`), mapped via **REA** static analysis (`docs/WSM_INTEGRATION.md`).
  - **VM lifecycle**: `Start VM`, `Pause`, `Stop`, and `Open Mac Desktop` right inside Mode 2 Settings. Passive status checks never spawn `wsmd.exe` or wake a stopped VM (zero idle RAM).
  - **Mac Mode & hardware tuning**: toggle full macOS desktop mode and adjust `vCPUs`, `RAM`, and `Graphics` (`reims-vgpu` GPU acceleration or `vmware-svga` compatible fallback).
  - **Fast daemon app launch**: when `wsmd.exe` is already healthy, launches registered apps via `POST /api/apps/launch` (surfacing WSM hints like Xcode RAM advice), with automatic fallback to `wsmlaunch.exe`.
- **Guided Readiness & App Sync**:
  - **PC readiness check (`Check PC`)**: checks `WHPX`, `RAM`, `Disk`, and `Vulkan / GPU` without admin rights (using real `wsm.exe doctor` JSON output when present).
  - **One-click app sync (`Sync WSM Apps`)**: parses `wsm.exe apps` JSON, copies app `.ico` icons when available, skips existing Zero-VM Native bottles so they are never overwritten, preserves `launchCount` on re-sync, and avoids bulk Desktop shortcut clutter.
- **Two-Mode Per-App Switching (`Zero-VM Native` | `External Runner`)**:
  - Mode 2 stays **dormant and off by default** so CrossMac remains 100% zero-VM out of the box. Zero-VM apps keep the Inspector mode bar hidden until you opt in.
  - Switch compatible bottles between **Zero-VM Native** and **External Runner** inside Bottle Details while preserving `userData`.
  - Compiled `macOS-Only Binary` packages stay clearly marked with **Activate optional VM mode** when Mode 2 is off.
- **Alternative runners**:
  - **Custom command** template with safe argument tokenization (no shell injection) and `{path}` placeholder substitution.
  - **WSL2 / Darling** detection (`wsl.exe -- which darling`) with automatic Windows-to-Linux path translation.
- **Direct upstream project links** inside Settings (only when opted in) using an allowlisted external-URL opener:
  - **WSM Official Releases (mxhm11cr/WSM)**: [github.com/mxhm11cr/WSM/releases](https://github.com/mxhm11cr/WSM/releases)
  - **Darling (macOS translation layer for Linux)**: [github.com/darlinghq/darling](https://github.com/darlinghq/darling)
- **Live runner log streaming**: Stream stdout/stderr and WSM action traces directly inside the Inspector sheet when launching through an optional runner.

## License, Credits, and Third-Party Notices

- CrossMac is released under the [MIT License](LICENSE).
- Bundled release builds include **7-Zip** (`7z.exe`, `7z.dll`) under GNU LGPL-2.1 (see `resources/tools/7z-LICENSE.txt`).
- **WSM (Windows Subsystem for macOS)** by `mxhm11cr` and contributors ([github.com/mxhm11cr/WSM](https://github.com/mxhm11cr/WSM), Apache-2.0): credited for the optional Mode 2 macOS VM daemon API (`wsmd.exe`) and CLI (`wsm.exe` / `wsmlaunch.exe`). CrossMac does not redistribute WSM, QEMU, `reims-vgpu`, `metal2vulkan`, OpenCore, or macOS.
- **REA (Reverse Engineer Anything)** by `morluto` and contributors ([github.com/morluto/rea](https://github.com/morluto/rea), MIT): credited for static analysis of WSM's local UI API surface.
- **Darling** ([github.com/darlinghq/darling](https://github.com/darlinghq/darling), GPL-3.0): credited as an optional user-installed WSL2 backend.
- **Apple macOS Software License Agreement notice**: Optional Mode 2 downloads macOS directly from Apple subject to Apple's macOS Software License Agreement, which restricts macOS to Apple-branded hardware. Users who choose to enable Mode 2 are responsible for complying with Apple's terms; CrossMac does not redistribute macOS or Apple system assets.

<!-- When publishing to GitHub Releases, rewrite relative docs/... image URLs to https://raw.githubusercontent.com/<owner>/<repo>/main/docs/... so images render inline on the Releases page. -->
