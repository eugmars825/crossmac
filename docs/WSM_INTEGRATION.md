# WSM Integration & REA Analysis Notes

CrossMac keeps **Zero-VM Native (Mode 1)** as the default for compatible macOS `.dmg` and `.zip` apps. For compiled native macOS binaries (Swift, AppKit, Metal) that require a real macOS kernel, **Mode 2** downloads and SHA-256 verifies the open-source portable **WSM (Windows Subsystem for macOS)** engine (`WSM-*-win64.zip`, ~122 MB) directly into CrossMac's isolated `<CROSSMAC_HOME>\macos-runtime\` folder (`WSM_ROOT`), with **no separate WSM app installation required**. It communicates over WSM's local loopback HTTP daemon (`wsmd.exe` on `http://127.0.0.1:17421`) and CLI (`wsm.exe` / `wsmlaunch.exe`). If a standalone WSM install already exists on the PC, CrossMac reuses it cleanly.

CrossMac **does not bundle or redistribute** QEMU, `reims-vgpu`, `metal2vulkan`, OpenCore, or macOS inside its installer or repository.

## REA Static Analysis Summary

Analysis was performed locally using **REA (`rea-agents@7.2.0`)** (`rea analyze-javascript-application <WSM>/ui --json`):

- **Subject**: WSM installed `ui/` directory (`app.js`, `setup.js`, `i18n.js`, `index.html`, `setup.html`)
- **Directory SHA-256**: `4c94b672b23643584dfcff94bc6f57c6746a108f78f42efd68a4dcd0b17705f5`
- **REA Evidence ID**: `ev_4ff2d37f57433dc9530cc1d9e24f674e312f08a4da9376ce170f87819d2333b4`
- **Parent Evidence ID**: `ev_2e67d2d2c736c6dd689e456788c7a667171bf0d7b787b447c3b0c1cbcc5a4718`
- **Discovered endpoints**: 42 routes in `app.js` and 8 setup routes in `setup.js`, cross-verified against `src/wsm-runtime/src/wsmd.cpp` in `mxhm11cr/WSM`.

## Endpoints Wired Into CrossMac Mode 2 (`engine/wsm-daemon.js`)

All requests are strictly locked to `http://127.0.0.1` or `http://localhost`.

| Method | Endpoint | Body Format | CrossMac Usage |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/setup/plan` | none | Query macOS provisioning plan (disk, WHPX, drive speed) |
| `POST` | `/api/setup/storage` | empty | Open folder picker to choose VM storage location |
| `POST` | `/api/setup/open-existing` | empty | Attach an existing WSM macOS runtime directory |
| `POST` | `/api/setup/begin` | `{"runtime":"full","license_accepted":true}` | Start first-time macOS provisioning from Apple (gated on explicit SLA checkbox) |
| `GET` | `/api/setup/progress` | none | Poll provisioning phase, percentage, and detail |
| `GET` | `/api/health` | none | Non-waking health check (`isWsmdHealthy`) |
| `GET` | `/api/vm/status` | none | VM state, host RAM working set, open window count |
| `POST` | `/api/vm/start` | empty | Start or resume macOS VM (`Start VM`) |
| `POST` | `/api/vm/sleep` | empty | Pause macOS VM (`Pause`) |
| `POST` | `/api/vm/stop` | empty | Graceful shutdown of macOS VM (`Stop`) |
| `GET` | `/api/settings/desktop-mode` | none | Read Mac Mode full-desktop flag |
| `POST` | `/api/settings/desktop-mode` | `"on"` or `"off"` | Toggle Mac Mode full-desktop window |
| `POST` | `/api/desktop/open` | empty | Open the full macOS desktop window |
| `GET` | `/api/settings/resources` | none | Read allocated and max vCPUs / RAM MiB |
| `POST` | `/api/settings/resources` | `"<cpus> <memoryMib>"` | Save vCPU & RAM allocation (applied next start) |
| `GET` | `/api/settings/graphics` | none | Read graphics backend (`reims-vgpu` / `vmware-svga`) |
| `POST` | `/api/settings/graphics` | `"reims-vgpu"` or `"vmware-svga"` | Switch GPU acceleration / software SVGA fallback |
| `GET` | `/api/apps` | none | Read registered macOS app list |
| `POST` | `/api/apps/launch` | raw `<bundleId>` | Fast launch when `wsmd.exe` is already healthy (returns hints such as Xcode RAM warning) |
| `POST` | `/api/apps/install` | raw `<filePath>` | Queue `.dmg`/`.pkg`/`.zip`/`.app` install job |
| `GET` | `/api/apps/install/status` | none | Poll install stage & message updates |

When `wsmd.exe` is idle, CrossMac **never** spawns it during passive UI status refreshes (zero background RAM). For launching registered apps when `wsmd.exe` is offline or unreachable, CrossMac falls back to `wsmlaunch.exe <bundleId>` (and `wsmlaunch.exe --install <path>` or `wsm.exe open <path>` for new packages).

## CLI Entrypoints Used (`engine/optional-runner.js`)

- `wsm.exe doctor`: JSON host report (`whpx.partition_create_verified`, `gpu.vulkan_supported`, `storage_free_gb`, `wsm_root`).
- `wsm.exe apps`: JSON array of registered apps synced into CrossMac Bottles without overwriting existing Zero-VM Native bottles.
- `wsmlaunch.exe <bundleId>` / `wsmlaunch.exe --install <file>`: GUI-subsystem shortcut launcher and installer helper.

## Upstream Credits & Licenses

- **WSM (Windows Subsystem for macOS)** by `mxhm11cr` and contributors: [github.com/mxhm11cr/WSM](https://github.com/mxhm11cr/WSM) (Apache-2.0 for original WSM code; third-party bundled components such as QEMU, `reims-vgpu`, and `metal2vulkan` remain under their own upstream licenses and are not redistributed by CrossMac).
- **REA (Reverse Engineer Anything)** by `morluto` and contributors: [github.com/morluto/rea](https://github.com/morluto/rea) (MIT License), used locally for static analysis of WSM's UI API surface.
- **Darling** (optional WSL2 backend): [github.com/darlinghq/darling](https://github.com/darlinghq/darling) (GPL-3.0, user-installed only).
