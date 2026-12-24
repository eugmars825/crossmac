<p align="center">
  <img src="docs/assets/icon-rounded.png" alt="CrossMac rounded-corner app icon" width="84" height="84">
</p>

<h1 align="center">CrossMac v1.0.0</h1>

<p align="center">
  <strong>Run compatible macOS <code>.dmg</code> and <code>.zip</code> apps natively on Windows 10/11 like CrossOver, in seconds.</strong><br>
  No macOS VM. No Linux VM. No WSL. No Docker.
</p>

<p align="center">
  <img src="docs/screenshots/bottles-dark.png" alt="CrossMac Bottles library in Dark mode showing Freehand installed with converted icon and one-click Launch" width="840"><br>
  <em>Bottles library (Dark mode): one-click launch for installed Mac apps with converted Windows icons, shortcuts, and zero VM wait.</em>
</p>

<p align="center">
  <img src="docs/screenshots/inspector-recipe.png" alt="CrossMac Instant Inspector showing Freehand Native Recipe details and Install and Launch action" width="840"><br>
  <em>Instant Inspector: inspects <code>.dmg</code> metadata, <code>.icns</code> icon, and binary architecture in under 1 second before creating a bottle.</em>
</p>

## Downloads

| File | Size | SHA-256 |
| :--- | ---: | :--- |
| `CrossMac-1.0.0-win-x64-Setup.exe` | 141.8 MB | `1ed448ab5b27d5c2c1c9f98507262128e58a1ee10283794e87860853af70b7f3` |
| `CrossMac-1.0.0-win-x64-Portable.zip` | 177.6 MB | `0534c88554acf1e79944e156fbb02157947856b900ab1b08e7781335897dae8f` |
| `SHA256SUMS.txt` | Text checksums | Verify both downloads locally |

Note: Installers are currently unsigned, so Windows SmartScreen may show a prompt on first run.

## Highlights

- **Zero macOS VM, Linux VM, or WSL**: Reads `.dmg`, `.zip`, and `.app` bundles directly on Windows using bundled `7z.exe`.
- **Fast native installs**: Converts compatible Electron, Web, Java, Python, and recipe-backed apps into isolated Windows bottles in seconds.
- **Included Freehand recipe**: Extracts `app.asar` from the Freehand macOS `.dmg`, applies Windows desktop patches, and attaches the native Windows ConPTY sidecar.
- **Native Windows integration**: Converts `.icns` icons to multi-size `.ico`, creates Desktop and Start Menu `.lnk` shortcuts, and offers optional `.dmg` double-click handling.
- **Instant compatibility checks**: Flags compiled native Swift, Objective-C, AppKit, and Metal Mach-O apps as `macOS-Only Binary` in under 1 second before extraction.
- **Accessible Dark and Light UI**: WCAG AA verified contrast (`56/56` pairs passing), keyboard navigation with modal focus traps, `Ctrl+K` filtering, `prefers-reduced-motion` support, and Undo restore on bottle removal.

## License and Third-Party Notices

- CrossMac is released under the [MIT License](LICENSE).
- Bundled release builds include **7-Zip** (`7z.exe`, `7z.dll`) under GNU LGPL-2.1 (see `resources/tools/7z-LICENSE.txt`).

<!-- When publishing to GitHub Releases via gh release create, rewrite relative docs/... image URLs to https://raw.githubusercontent.com/<owner>/<repo>/v1.0.0/docs/... so images render inline on the Releases page. -->
