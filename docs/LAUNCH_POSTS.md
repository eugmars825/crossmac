# CrossMac Launch Posts & Demo Checklist

Keep posts honest, concise, and backed by a real 15-second screen capture showing a Mac `.dmg` opening on Windows 11.

## 15-Second Demo Recording Checklist
1. Start on Windows 11 desktop with CrossMac open in Dark or Light Acrylic.
2. Drop a `.dmg` onto CrossMac and show the sub-1s Instant Inspector reading icon + architecture.
3. Show a Mode 1 Zero-VM bottle launching in ~2 seconds with a Desktop shortcut.
4. Click the `macOS VM` sidebar tab (or System Tray icon), switch `Coherence` vs `Mac Desktop`, open `Shared Folder (~/Windows)`, and show Safari or Vela Browser running alongside Windows File Explorer.
5. Export as a crisp 1080p MP4 (plus a <=10 MB looping GIF for `README.md`).

---

## Hacker News (`Show HN`)
**Title**: `Show HN: CrossMac - Run Mac .dmg apps on Windows 11 (Zero-VM bottles + 1-click macOS engine)`

**Body**:
I built CrossMac (MIT) because running a Mac `.dmg` on Windows usually forces you into a heavy multi-GB VM even for JS/Electron/web apps.

CrossMac uses two modes:
- Mode 1 (default, Zero-VM): Pure-Node `.dmg`, binary plist, `.icns` -> `.ico`, and `ASAR` extraction into isolated Windows bottles with Desktop/Start Menu shortcuts in ~2 to 3 seconds.
- Mode 2 (opt-in): If the binary is compiled Swift/AppKit/Metal, CrossMac detects it in under a second and offers a built-in 1-click macOS runtime engine (vendored Apache-2.0 source from `mxhm11cr/WSM`, running WHPX + Vulkan) with Coherence/Mac Desktop switching, a Windows System Tray menu, `~/Windows` shared drive access, and live app sync.

Source & CI-verified Windows builds: https://github.com/eugmars825/crossmac
Site: https://eugmars825.github.io/crossmac/

Happy to answer questions about the `.dmg`/Mach-O inspector or the Mode 2 runtime bridge.

---

## Reddit (`r/windows11` / `r/opensource`)
**Title**: `I built an open-source app that opens Mac .dmg apps on Windows 11 (2s Zero-VM bottles + optional 1-click macOS engine)`

**Body**:
Attach the 15-second demo video directly (native video gets far higher engagement than bare links), then add a short comment:

> Repo + downloads: https://github.com/eugmars825/crossmac
>
> Compatible Mac apps (Electron, web, Java, Python, recipes like Freehand) install into native Windows bottles in ~2 seconds with zero VM. Compiled Swift/AppKit apps (Safari, Finder, Vela Browser, CamUP, Zigzag) can run through the opt-in built-in macOS engine with Coherence separate windows, Windows drive sharing (`~/Windows`), and a System Tray Pause (0% CPU) control.
>
> Feedback and tested app reports are welcome via the compatibility template.

---

## X / Threads
> Built CrossMac: drop a Mac `.dmg` on Windows 11 and run it in two ways.
>
> - Mode 1 (default): 2s Zero-VM native Windows bottles
> - Mode 2 (opt-in): built-in 1-click macOS engine for Swift/AppKit apps (Coherence windows, Tray Pause 0% CPU, `~/Windows` file sharing)
>
> Open source (MIT): https://github.com/eugmars825/crossmac
