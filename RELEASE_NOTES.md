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
  <img src="docs/screenshots/optional-runner.png" alt="CrossMac Settings showing Built-in macOS Engine (Mode 2) with live WHPX, RAM, Disk, and Vulkan checks, VM runtime controls, Mac Mode, and CPU/RAM/GPU tuning" width="840"><br>
  <em>Built-in macOS Engine (off by default): clean CrossMac UI with no separate companion app required. Download the SHA-256-verified portable engine inside CrossMac, provision macOS directly from Apple, and control the VM right in Settings.</em>
</p>

<p align="center">
  <img src="docs/screenshots/system-apps-guide.png" alt="CrossMac 3-step Guided macOS Engine Setup modal opened by clicking Safari from the Built-in macOS System Apps shelf" width="840"><br>
  <em>Built-in macOS System Apps shelf &amp; guided setup: clicking any built-in macOS system app (Safari, Finder, App Store, System Settings, Console, or Disk Utility) opens the 3-step guided engine setup modal.</em>
</p>

<p align="center">
  <img src="docs/screenshots/glass-mica-dark.png" alt="CrossMac in Dark mode with real Windows 11 DWM Mica glass backdrop and the open animated surface dropdown switcher showing Mica, Mica Alt, Acrylic, and Solid" width="840"><br>
  <em>Real Windows 11 DWM glass theme &amp; zero-flash motion: switch live between <strong>Mica</strong>, <strong>Mica Alt</strong>, <strong>Acrylic</strong>, and <strong>Solid</strong> from the animated dropdown switcher with flicker-free startup and smooth UI transitions.</em>
</p>

## Downloads

| File | Size | SHA-256 |
| :--- | ---: | :--- |
| `CrossMac-1.1.0-win-x64-Setup.exe` | 141.8 MB | `00dfe8fbe67d4027e38ccded24b12c1f766771a7d9b8206eac2343bf732e2d6c` |
| `CrossMac-1.1.0-win-x64-Portable.zip` | 177.7 MB | `50262dc1f510244183eccc1622a253a6ef02209b9ea8616d07c61a003d11838d` |
| `SHA256SUMS-1.1.0.txt` | Text checksums | Verify both downloads locally |

Note: Installers are currently unsigned, so Windows SmartScreen may show a prompt on first run.

## What's New in v1.1.0

- **Real Windows 11 Glass Theme & Zero-Flash Motion**:
  - Native Windows 11 DWM backdrop materials (`Mica`, `Mica Alt` via `tabbed`, `Acrylic`, and `Solid`) synced with Dark/Light `nativeTheme.themeSource`, transparent `titleBarOverlay`, graceful Windows 10 fallback, and a custom animated dropdown switcher in both the Sidebar and Settings.
  - Pre-paint hydration eliminates startup theme/material flash, paired with smooth modal, dropdown, and toast exit animations, sliding segmented control thumbs, full `prefers-reduced-motion` support, and 137/137 verified interactive controls.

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
