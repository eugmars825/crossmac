# CrossMac Compatibility Matrix

CrossMac supports two modes on Windows 10/11 (x64):

- **Mode 1 (Zero-VM Native)**: Extracts compatible Electron, web, Java, Python, or recipe-backed apps into isolated native Windows bottles in seconds. No VM, no WSL, no multi-GB disk image.
- **Mode 2 (Built-in macOS Engine, Opt-In)**: Runs compiled native Swift, Objective-C, AppKit, and Metal macOS apps through CrossMac's built-in Apache-2.0 macOS runtime (`wsmd.exe`, WHPX + Vulkan).

## Tested Apps

| App | Version | Bundle ID | Mode | Status | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Freehand** | `0.1.5` | `com.microsoft.freehand` | Mode 1 & Mode 2 | Verified | Native Windows recipe with ConPTY sidecar in Mode 1; also verified running in Mode 2 macOS Tahoe |
| **Safari** | `26.6.2` | `com.apple.Safari` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **Finder** | `26.4` | `com.apple.finder` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **App Store** | `3.0` | `com.apple.AppStore` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **System Settings** | `15.0` | `com.apple.systempreferences` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **Console** | `1.1` | `com.apple.Console` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **Disk Utility** | `22.7` | `com.apple.DiskUtility` | Mode 2 | Verified | Built-in macOS System Apps shelf |
| **Vela Browser** | `0.3.0` | `app.vela.browser` | Mode 2 | Verified | Installed from universal `.dmg`; live tested on macOS Tahoe 26.7.5 |
| **Zigzag** | `1.0.1` | `wang.zigao.zigzag` | Mode 2 | Verified | Installed from `.dmg`; live tested on macOS Tahoe 26.7.5 |
| **CamUP** | `0.3.0` | `com.eugmars825.camup` | Mode 2 | Verified | Installed from x86_64 `.dmg`; live tested on macOS Tahoe 26.7.5 |

## Test Environment
- **Host OS**: Windows 11 / Windows 10 x64 (build 26300)
- **Mode 2 Requirements**: WHPX (Windows Hypervisor Platform) enabled, Vulkan 1.3+ GPU recommended, 6 GB RAM minimum (16 GB+ recommended), ~20 GB+ free SSD space
- **Guest OS (Mode 2)**: macOS Tahoe 26.7.5 (provisioned directly from Apple by the user)

## Submit a Tested Mac App
Tested another `.dmg` or `.zip` app? Open the **[Submit a Tested Mac App](https://github.com/eugmars825/crossmac/issues/new?template=tested-app.yml)** issue form (or submit a PR updating this table) with the app name, version, bundle ID, mode, and status.
