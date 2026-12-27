# Upstream Engine Sync Notice

This directory contains a pinned copy of the Apache-2.0 native runtime engine source code from WSM (Windows Subsystem for macOS), integrated into CrossMac so CrossMac builds and tests its own patched engine binaries directly.

## Upstream Source

- Repository: https://github.com/mxhm11cr/WSM
- Branch: `main`
- Commit SHA: `869e370b91bfc2ffb1f3ead8d0b87a8e47b6b0c8`
- Commit Date: `2026-12-26T23:10:25+01:00`
- Commit Message: `Merge pull request #330 from fayaz12g/feature/native-display-resolution`
- Upstream License: Apache License 2.0 (see [LICENSE](LICENSE), [NOTICE](NOTICE), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md))

## Copied Scope

- Included: `CMakeLists.txt`, `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `LICENSES/third-party/`, `packaging/patches/`, `src/wsm-proto/`, `src/wsm-core/`, `src/wsm-compositor/`, `src/wsm-services/`, `src/wsm-runtime/`, `src/wsm-guest/`, `src/wsm-guest-agent/`, `src/wsm-arm64/`, and `tests/`.
- Excluded: `assets/videos/`, `assets/screenshots/`, `docs/media/`, `src/wsm-manager/` (replaced by CrossMac's Sheer Glass Electron UI), and `packaging/i18n/`.

## CrossMac Modifications (Apache-2.0 Section 4(b))

1. `src/wsm-runtime/include/wsm/reims_registry.hpp`: Updated `registration_is_stale()` so an out-of-root `vms.toml` entry for the target VM (such as an uninstalled standalone `Programs\WSM` directory) is recognized as stale when its drive root is mounted and the directory and `vm.toml` no longer exist. Unmounted external drives and existing directories are never marked stale.
2. `src/wsm-runtime/src/provisioner.cpp`: Updated `runtime-ready.json` checks in `Provisioner::Provisioner`, `apply_install_io_profile`, `wait_for_first_sign_in`, `step_first_boot_setup`, and `run()` to also require `vm.toml`, preventing stale readiness markers from reporting macOS ready or skipping setup checks when the VM disk definition is missing. Clears stale `runtime-ready.json` automatically in `begin()` when `vm.toml` is missing.
3. `CMakeLists.txt` and `src/wsm-runtime/CMakeLists.txt`: Gated standalone `WsmManager` behind `CROSSMAC_BUILD_WEBVIEW_MANAGER` (default `OFF`) so `wsmd`, `wsm`, `wsmlaunch`, and headless C++ tests build without requiring the WebView2 NuGet package.
4. `src/wsm-runtime/wsm.rc`: Updated icon path to CrossMac's `../../../build/icon.ico`.
5. `tests/wsm_runtime_storage_tests.cpp`: Added assertions covering stale out-of-root `vms.toml` detection on mounted drives, existing directories, and unmounted drive roots.
