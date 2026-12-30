# Security & Binary Verification

CrossMac is an open-source desktop application released under the MIT License (with the optional Mode 2 native engine vendored under Apache-2.0; see [NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

## Verifying Downloaded Releases

Because CrossMac is an independent open-source project without a paid EV code-signing certificate, Windows SmartScreen may show an "Unknown publisher" prompt when running the installer. Every release ships a `SHA256SUMS-<version>.txt` file alongside the installers so you can verify integrity:

```powershell
Get-FileHash -Algorithm SHA256 .\CrossMac-1.2.0-win-x64-Setup.exe
Get-FileHash -Algorithm SHA256 .\CrossMac-1.2.0-win-x64-Portable.zip
```

Compare the lowercase output against the matching entry in `SHA256SUMS-1.2.0.txt` on the [GitHub Release page](https://github.com/eugmars825/crossmac/releases).

## Verifiable Builds from Public Source
- **Continuous Integration**: [.github/workflows/ci.yml](.github/workflows/ci.yml) compiles the native C++ engine (`wsmd.exe`, `wsm.exe`, `wsmlaunch.exe`) from `native/wsm-engine/` and runs all C++ and JS unit tests on every push to `main` using GitHub-hosted `windows-2022` runners.
- **Reproducible Release Workflow**: [.github/workflows/release-build.yml](.github/workflows/release-build.yml) lets anyone inspect or trigger a clean Windows build directly on GitHub Actions and download the resulting `Setup.exe`, `Portable.zip`, and `SHA256SUMS.txt` artifacts.
- **Loopback-Only Runtime Daemon**: Optional Mode 2 communicates with `wsmd.exe` exclusively over `127.0.0.1:17421` (strictly rejecting non-loopback hosts in `engine/wsm-daemon.js`).

## Antivirus False Positives
Some heuristic antivirus scanners occasionally flag freshly compiled unsigned executables or QEMU-based runtime binaries. CrossMac compiles its Mode 2 binaries directly from the public `native/wsm-engine/` source tree on GitHub Actions and locally via `npm run build:native`.

## Reporting a Vulnerability
Please report security issues privately through GitHub Security Advisories at `https://github.com/eugmars825/crossmac/security/advisories/new` (or open a minimal issue without sharing credentials, tokens, or sensitive paths).
