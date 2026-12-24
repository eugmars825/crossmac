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
  <img src="docs/screenshots/optional-runner.png" alt="CrossMac Settings showing the opt-in Optional macOS-only runner panel with backend selector, custom command, and upstream links to WSM and Darling" width="840"><br>
  <em>Optional macOS-only runner (off by default): connect a custom command, WSL2 / Darling, or a user-installed WSM binary with direct links to upstream GitHub projects.</em>
</p>

## Downloads

| File | Size | SHA-256 |
| :--- | ---: | :--- |
| `CrossMac-1.1.0-win-x64-Setup.exe` | 141.8 MB | `44d128981ac80a6291c3827ec09b3b2c48243274c80a5f8f9fb8d718043eaba9` |
| `CrossMac-1.1.0-win-x64-Portable.zip` | 177.7 MB | `5de3c9fc976ebac7ff8937400e2decf1fac86bf8ce355c8831c18e12294b74b4` |
| `SHA256SUMS-1.1.0.txt` | Text checksums | Verify both downloads locally |

Note: Installers are currently unsigned, so Windows SmartScreen may show a prompt on first run.

## What's New in v1.1.0

- **Opt-in Optional macOS-Only Runner (off by default)**: Keeps CrossMac 100% zero-VM out of the box. When enabled in **Settings**, compiled Swift, Objective-C, AppKit, and Metal Mach-O binaries can be handed off to an external runner you install yourself:
  - **Custom command** template with safe argument tokenization (no shell injection) and `{path}` placeholder substitution.
  - **WSL2 / Darling** detection (`wsl.exe -- which darling`) with automatic Windows-to-Linux path translation.
  - **WSM** detection (if you install it yourself) without bundling or requiring it.
- **Direct upstream project links** inside Settings (only when opted in) using an allowlisted external-URL opener:
  - **WSM (Windows Subsystem for macOS)**: [mxhm11cr/WSM](https://github.com/mxhm11cr/WSM)
  - **Darling (macOS translation layer for Linux)**: [darlinghq/darling](https://github.com/darlinghq/darling)
- **Live runner log streaming**: Stream stdout/stderr directly inside the Inspector sheet when launching through an optional runner.
- **Inspector shortcut**: `macOS-Only Binary` packages now include a **Configure optional runner** button that jumps straight to the toggle in Settings.

## License and Third-Party Notices

- CrossMac is released under the [MIT License](LICENSE).
- Bundled release builds include **7-Zip** (`7z.exe`, `7z.dll`) under GNU LGPL-2.1 (see `resources/tools/7z-LICENSE.txt`).

<!-- When publishing to GitHub Releases, rewrite relative docs/... image URLs to https://raw.githubusercontent.com/<owner>/<repo>/main/docs/... so images render inline on the Releases page. -->
