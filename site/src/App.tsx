import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { HeroCanvas } from "./components/HeroCanvas";
import { ExtractionDiagram } from "./components/ExtractionDiagram";
import {
  BottleWindowIcon,
  CheckMarkIcon,
  CloseIcon,
  CopyIcon,
  DownloadTrayIcon,
  ExpandIcon,
  MenuIcon,
  MoonIcon,
  ShieldFlagIcon,
  SunIcon,
} from "./components/Icons";

type Theme = "dark" | "light";

const crispSpring = { type: "spring" as const, stiffness: 450, damping: 36, mass: 0.8 };

const SCREENSHOTS = [
  {
    id: "bottles-dark",
    label: "Bottles (Dark)",
    src: "./media/bottles-dark.png",
    alt: "CrossMac Bottles library in Dark Acrylic mode showing Freehand installed with converted icon, translucent blue-glass Launch button, and Built-in macOS System Apps shelf",
    caption: "Dark Acrylic Bottles library: installed Mac apps launch natively on Windows with live frosted glass compositing, converted .ico icons, translucent blue-glass actions, a full 56px continuous drag titlebar, and zero VM overhead.",
  },
  {
    id: "glass-mica-dark",
    label: "Acrylic Glass (Dark)",
    src: "./media/glass-mica-dark.png",
    alt: "CrossMac Bottles view in Dark Acrylic mode with live Windows 11 DWM Acrylic backdrop and the Sidebar Surface glass menu open showing Acrylic selected among Mica, Mica Alt, Acrylic, and Solid",
    caption: "Real Windows 11 DWM Glass (v1.1.0): shown in Dark Acrylic with the custom animated Surface glass menu open to switch live between Mica, Mica Alt, Acrylic, and Solid with zero native select popups.",
  },
  {
    id: "glass-acrylic-light",
    label: "Acrylic Glass (Light)",
    src: "./media/glass-acrylic-light.png",
    alt: "CrossMac Settings in Light Acrylic mode with live Windows 11 DWM Acrylic backdrop, translucent blue-glass toggles and buttons, and the custom animated Runner backend glass dropdown open",
    caption: "Light Acrylic glass compositing (v1.1.0): transparent root surfaces adapt to your Windows 11 desktop backdrop with translucent blue-glass toggles, buttons, and unified custom dropdown menus.",
  },
  {
    id: "glass-settings-dark",
    label: "Settings Glass (Dark)",
    src: "./media/glass-settings-dark.png",
    alt: "CrossMac Settings in Dark Acrylic mode showing Built-in macOS Engine readiness checks, VM runtime controls, and the custom animated glass RAM dropdown open",
    caption: "Dark Acrylic Settings (v1.1.0): live host readiness cards, built-in VM lifecycle controls, and keyboard-navigable custom animated glass menus across every selector.",
  },
  {
    id: "bottles-light",
    label: "Bottles (Light)",
    src: "./media/bottles-light.png",
    alt: "CrossMac Bottles library in Light Acrylic mode showing Freehand installed with converted icon, translucent blue-glass Launch button, and Built-in macOS System Apps shelf",
    caption: "Light Acrylic Bottles library: preserves WCAG AA verified contrast across sheer frosted glass cards, search controls, translucent blue-glass actions, and the System Apps shelf.",
  },
  {
    id: "inspector-recipe",
    label: "Inspector",
    src: "./media/inspector-recipe.png",
    alt: "CrossMac Instant Inspector frosted glass modal in Dark Acrylic mode open on Freehand showing Native Recipe details, shortcut switches, and translucent blue-glass Install and Launch button",
    caption: "Instant Inspector (Dark Acrylic): reads .dmg metadata, .icns icons, and binary architecture in under 1 second inside a frosted glass modal before creating a bottle.",
  },
  {
    id: "install-routing",
    label: "Routing Matrix",
    src: "./media/install-routing.png",
    alt: "CrossMac Install App view in Dark Acrylic mode showing sheer glass dropzone, 3-row package routing matrix, and live host engine checks",
    caption: "Zero-VM package routing matrix (Dark Acrylic): sheer glass dropzone, live host engine detection, and instant macOS-Only Binary flagging.",
  },
  {
    id: "two-mode-switch",
    label: "Two-Mode Switch",
    src: "./media/two-mode-switch.png",
    alt: "CrossMac Bottle Details frosted glass modal in Dark Acrylic mode showing the sliding Zero-VM Native and External Runner segmented switch for Freehand",
    caption: "Two-mode per-app switching (Dark Acrylic, v1.1.0): toggle compatible bottles between Zero-VM Native and External Runner with sliding controls while preserving userData.",
  },
  {
    id: "system-apps-shelf",
    label: "System Apps Shelf",
    src: "./media/system-apps-shelf.png",
    alt: "CrossMac empty Bottles view in Dark Acrylic mode showing the sheer glass dropzone and Built-in macOS System Apps shelf with Safari, Finder, App Store, System Settings, Console, and Disk Utility",
    caption: "Built-in macOS System Apps shelf (Dark Acrylic, v1.1.0): compact shelf for Safari, Finder, App Store, System Settings, Console, and Disk Utility rendered with original vector icons and 0 MB overhead until clicked.",
  },
  {
    id: "system-apps-guide",
    label: "System Apps Guide",
    src: "./media/system-apps-guide.png",
    alt: "CrossMac 3-step Guided macOS Engine Setup modal in Dark Acrylic mode opened by clicking Safari, showing PC readiness checks, 122 MB engine install button, and Apple SLA provisioning consent",
    caption: "3-step Guided macOS Engine Setup (Dark Acrylic, v1.1.0): clicking any built-in macOS system app walks through PC checks, SHA-256-verified ~122 MB portable engine install, and Apple-direct provisioning.",
  },
  {
    id: "optional-runner",
    label: "Built-in macOS Engine (Mode 2)",
    src: "./media/optional-runner.png",
    alt: "CrossMac Settings in Dark Acrylic mode showing Built-in macOS Engine (Mode 2) with live WHPX, RAM, Disk, and Vulkan readiness checks, VM runtime controls, Mac Mode switch, and vCPUs, RAM, and Graphics selectors",
    caption: "Built-in macOS Engine (Dark Acrylic, Mode 2, v1.1.0, off by default): runs directly inside CrossMac with live WHPX, RAM, Disk, and Vulkan checks, VM controls, and hardware tuning with no separate companion app required.",
  },
];

const HIGHLIGHTS_V11 = [
  {
    title: "Real Windows 11 DWM Glass",
    desc: "Switch live between Mica, Mica Alt, Acrylic, and Solid backdrops with transparent root surfaces and graceful matte fallback on Windows 10.",
  },
  {
    title: "Blue-Glass Controls & 56px Drag Titlebar",
    desc: "Translucent blue-glass buttons, toggles, and checkboxes, zero native <select> popups (one custom animated glass menu), and a full 56px continuous drag titlebar.",
  },
  {
    title: "Built-in macOS System Apps Shelf",
    desc: "Compact launcher for Safari, Finder, App Store, System Settings, Console, and Disk Utility with original vector icons, 0 MB idle overhead, and a 3-step setup guide.",
  },
  {
    title: "Built-in macOS Engine (Mode 2, Opt-In)",
    desc: "Optional ~122 MB SHA-256-verified portable engine and Apple-direct provisioning inside CrossMac with no separate companion app install, while keeping Zero-VM Native as the default.",
  },
];

interface RouteSpec {
  id: string;
  name: string;
  badge: string;
  kind: "native" | "flagged";
  summary: string;
  runtime: string;
  overhead: string;
  dataPath: string;
  limits: string;
}

const ROUTES: RouteSpec[] = [
  {
    id: "recipe",
    name: "Dedicated Windows Recipe",
    badge: "Native Recipe",
    kind: "native",
    summary: "Pre-tuned installs such as Microsoft Research Freehand extract app.asar from the Mac .dmg, apply Windows desktop patches, and attach a native Windows ConPTY sidecar.",
    runtime: "Shared CrossMac Electron runtime + native sidecar",
    overhead: "App bottle only (zero VM)",
    dataPath: "Isolated bottle folder with preserved userData",
    limits: "Prebuilt native sidecars are excluded from Git and included in GitHub Releases.",
  },
  {
    id: "electron",
    name: "Pure Electron Apps",
    badge: "Native Instant",
    kind: "native",
    summary: "Runs macOS .dmg and .zip Electron packages using JavaScript, HTML, and CSS through CrossMac's --launch-bottle pivot without downloading a second Electron copy.",
    runtime: "Shared CrossMac Electron shell",
    overhead: "No duplicate Electron runtime per app",
    dataPath: "Per-bottle storage + .icns converted to .ico",
    limits: "Requires apps without macOS-only native .node or .dylib addons.",
  },
  {
    id: "web",
    name: "Web / HTML Bundles",
    badge: "Native Instant",
    kind: "native",
    summary: "Packages static HTML, CSS, and JavaScript web bundles into an isolated native CrossMac desktop window with Desktop and Start Menu shortcuts.",
    runtime: "Isolated CrossMac window",
    overhead: "Bundle assets only",
    dataPath: "Per-bottle profile directory",
    limits: "Standard browser APIs apply; no macOS system daemons.",
  },
  {
    id: "java",
    name: "Java (.jar) Archives",
    badge: "Native Instant",
    kind: "native",
    summary: "Detects .jar payloads inside macOS app bundles and launches them directly against your installed Windows Java runtime.",
    runtime: "Host Windows Java runtime",
    overhead: "Archive only (uses host JDK/JRE)",
    dataPath: "Bottle folder + .lnk shortcut",
    limits: "Requires Java installed on Windows; flagged if missing.",
  },
  {
    id: "python",
    name: "Pure Python Bundles",
    badge: "Native Instant",
    kind: "native",
    summary: "Extracts pure Python bundles into an isolated per-bottle virtual environment when Python is available on the Windows host.",
    runtime: "Per-bottle Python virtual environment",
    overhead: "No system-wide package pollution",
    dataPath: "Isolated bottle venv",
    limits: "macOS-only compiled extensions cannot run natively on Windows.",
  },
  {
    id: "macho",
    name: "Swift / AppKit / Metal Mach-O",
    badge: "macOS-Only Binary",
    kind: "flagged",
    summary: "Apple's closed-source AppKit and Metal frameworks have no native Windows translation layer. CrossMac inspects the binary header in under 1 second, stops before extraction, and offers the upcoming v1.1.0 Built-in macOS Engine (~122 MB SHA-256-verified portable engine + Apple-direct provisioning, no separate WSM app install required) plus the Built-in macOS System Apps 3-step guide when you opt into Mode 2.",
    runtime: "Blocked in Zero-VM mode (opt-in v1.1.0 Built-in macOS Engine available)",
    overhead: "Zero wasted disk space; ~122 MB portable engine only if opted in",
    dataPath: "Isolated macos-runtime folder inside CrossMac (no separate WSM app install required; custom command or Darling WSL2 alternatives remain available)",
    limits: "Mode 2 is off by default and downloads ~20 GB of macOS directly from Apple under Apple's macOS Software License Agreement, which restricts macOS to Apple-branded hardware.",
  },
];

const DOWNLOADS = [
  {
    name: "CrossMac-1.0.0-win-x64-Setup.exe",
    meta: "Windows 10/11 x64 per-user installer | 141.8 MB | Optional .dmg handler",
    url: "https://github.com/eugmars825/crossmac/releases/download/v1.0.0/CrossMac-1.0.0-win-x64-Setup.exe",
  },
  {
    name: "CrossMac-1.0.0-win-x64-Portable.zip",
    meta: "Standalone portable archive | 177.6 MB | Zero installation",
    url: "https://github.com/eugmars825/crossmac/releases/download/v1.0.0/CrossMac-1.0.0-win-x64-Portable.zip",
  },
  {
    name: "SHA256SUMS.txt",
    meta: "SHA-256 checksums for verifying v1.0.0 release packages",
    url: "https://github.com/eugmars825/crossmac/releases/download/v1.0.0/SHA256SUMS.txt",
  },
];

const BUILD_COMMANDS = `git clone https://github.com/eugmars825/crossmac.git
cd crossmac
npm install
npm start
npm run dist:win`;

export function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeShotId, setActiveShotId] = useState(SCREENSHOTS[0].id);
  const [activeRouteId, setActiveRouteId] = useState(ROUTES[0].id);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const activeShot = SCREENSHOTS.find((s) => s.id === activeShotId) ?? SCREENSHOTS[0];
  const activeRoute = ROUTES.find((r) => r.id === activeRouteId) ?? ROUTES[0];

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("crossmac-site-theme", theme);
    } catch {
      // ignore storage quota failures
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxOpen) setLightboxOpen(false);
        if (mobileOpen) {
          setMobileOpen(false);
          menuBtnRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen, mobileOpen]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(BUILD_COMMANDS);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="f2-container header-inner">
          <a href="#top" className="brand-link">
            <img src="./media/icon-rounded.png" alt="CrossMac app icon" width="32" height="32" className="brand-mark" />
            <span>CrossMac</span>
          </a>

          <nav className="desktop-nav" aria-label="Primary navigation">
            <a className="nav-link" href="#screenshots">Screenshots</a>
            <a className="nav-link" href="#routing">Routing</a>
            <a className="nav-link" href="#comparison">Why CrossMac</a>
            <a className="nav-link" href="#downloads">Downloads</a>
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              data-theme-toggle
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            >
              {theme === "dark" ? <SunIcon size={18} /> : <MoonIcon size={18} />}
              <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
            </button>

            <button
              ref={menuBtnRef}
              type="button"
              className="icon-btn mobile-menu-btn"
              data-mobile-menu
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((o) => !o)}
            >
              {mobileOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.nav
              className="mobile-drawer"
              aria-label="Mobile navigation"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              <a href="#screenshots" onClick={() => setMobileOpen(false)}>Screenshots</a>
              <a href="#routing" onClick={() => setMobileOpen(false)}>Routing Matrix</a>
              <a href="#comparison" onClick={() => setMobileOpen(false)}>Why CrossMac</a>
              <a href="#downloads" onClick={() => setMobileOpen(false)}>Downloads</a>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="main-content">
        <section id="top" className="hero-section">
          <div className="f2-container f2-grid-12">
            <div className="hero-copy">
              <h1 className="hero-title">Run compatible macOS apps natively on Windows</h1>
              <p className="hero-lede">
                CrossMac inspects .dmg, .zip, and .app packages directly on Windows 10/11, stages compatible apps into isolated bottles, converts .icns icons to Windows .ico, and launches with zero macOS VM, Linux VM, or WSL. Upcoming v1.1.0 adds real Windows 11 DWM Glass (Mica, Mica Alt, Acrylic, Solid), translucent blue-glass buttons and toggles, zero native &lt;select&gt; popups, a Built-in macOS System Apps shelf, and a full 56px continuous drag titlebar.
              </p>
              <div className="hero-cta-row">
                <a className="btn-primary" href="https://github.com/eugmars825/crossmac/releases/tag/v1.0.0">
                  <DownloadTrayIcon size={18} />
                  <span>Download CrossMac v1.0.0</span>
                </a>
                <a className="btn-secondary" href="https://github.com/eugmars825/crossmac">
                  <span>View Source on GitHub</span>
                </a>
              </div>
              <div className="hero-meta-line tabular-nums">
                <span>Windows 10/11 x64</span>
                <span>Current: v1.0.0 (v1.1.0 upcoming)</span>
                <span>MIT License</span>
              </div>
            </div>

            <div className="hero-stage-col">
              <HeroCanvas theme={theme} activeRouteKind={activeRoute.kind} />
            </div>
          </div>
        </section>

        <section id="screenshots" className="band band-alt">
          <div className="f2-container">
            <div className="section-header">
              <h2 className="section-title">Desktop App Showcase</h2>
              <p className="section-desc">
                All 11 live screenshots captured from the CrossMac Windows 11 desktop client in real Dark and Light Acrylic glass (switchable live across Mica, Mica Alt, Acrylic, and Solid), featuring translucent blue-glass buttons and toggles, zero native &lt;select&gt; popups, Built-in macOS System Apps shelf and 3-step setup guide, full 56px continuous drag titlebar, Instant Inspector, Routing Matrix, and opt-in Mode 2 controls.
              </p>
            </div>

            <div className="tab-track" role="tablist" aria-label="CrossMac screenshots">
              {SCREENSHOTS.map((shot) => {
                const selected = shot.id === activeShot.id;
                return (
                  <button
                    key={shot.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className="tab-btn"
                    onClick={() => setActiveShotId(shot.id)}
                  >
                    {selected && (
                      <motion.span
                        layoutId="crossmac-shot-pill"
                        className="tab-pill"
                        transition={crispSpring}
                      />
                    )}
                    <span className="tab-label">{shot.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="showcase-frame">
              <button
                type="button"
                className="showcase-img-btn"
                data-open-lightbox
                aria-label={`Open full-size preview: ${activeShot.label}`}
                onClick={() => setLightboxOpen(true)}
              >
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activeShot.id}
                    src={activeShot.src}
                    alt={activeShot.alt}
                    width={1120}
                    height={740}
                    fetchPriority={activeShot.id === "bottles-dark" ? "high" : "auto"}
                    className="showcase-img"
                    initial={{ opacity: 0.25, filter: "blur(4px)" }}
                    animate={{ opacity: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0.25 }}
                    transition={{ duration: 0.2 }}
                  />
                </AnimatePresence>
              </button>
              <div className="showcase-caption-bar">
                <p className="showcase-caption">{activeShot.caption}</p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setLightboxOpen(true)}
                >
                  <ExpandIcon size={16} />
                  <span>Inspect Full Size</span>
                </button>
              </div>
            </div>

            <div className="highlights-grid" aria-label="Upcoming v1.1.0 highlights">
              {HIGHLIGHTS_V11.map((item) => (
                <div key={item.title} className="highlight-card">
                  <h3 className="highlight-title">{item.title}</h3>
                  <p className="highlight-desc">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="routing" className="band">
          <div className="f2-container">
            <div className="section-header">
              <h2 className="section-title">Zero-VM Routing Matrix & Honest Limits</h2>
              <p className="section-desc">
                Select a package type to inspect how CrossMac routes it on Windows and update the 3D conduit preview above. Compiled Apple binaries are flagged immediately instead of wasting disk space.
              </p>
            </div>

            <div className="f2-grid-12">
              <div className="routing-list-col" role="tablist" aria-label="Package routing types">
                {ROUTES.map((route) => {
                  const selected = route.id === activeRoute.id;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className="routing-item"
                      onClick={() => setActiveRouteId(route.id)}
                    >
                      <span className="routing-item-name">{route.name}</span>
                      <span className={`status-tag ${route.kind === "native" ? "status-native" : "status-flagged"}`}>
                        {route.kind === "native" ? <BottleWindowIcon size={14} /> : <ShieldFlagIcon size={14} />}
                        {route.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="routing-detail-col">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeRoute.id}
                    className="detail-panel"
                    initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div>
                      <span className={`status-tag ${activeRoute.kind === "native" ? "status-native" : "status-flagged"}`}>
                        {activeRoute.kind === "native" ? <BottleWindowIcon size={14} /> : <ShieldFlagIcon size={14} />}
                        {activeRoute.badge}
                      </span>
                    </div>
                    <h3 className="detail-title">{activeRoute.name}</h3>
                    <p className="detail-summary">{activeRoute.summary}</p>
                    <dl className="spec-rows">
                      <div className="spec-cell">
                        <dt>Execution Runtime</dt>
                        <dd>{activeRoute.runtime}</dd>
                      </div>
                      <div className="spec-cell">
                        <dt>Footprint</dt>
                        <dd>{activeRoute.overhead}</dd>
                      </div>
                      <div className="spec-cell">
                        <dt>Isolation & Storage</dt>
                        <dd>{activeRoute.dataPath}</dd>
                      </div>
                      <div className="spec-cell">
                        <dt>Boundary / Limit</dt>
                        <dd>{activeRoute.limits}</dd>
                      </div>
                    </dl>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            <ExtractionDiagram />
          </div>
        </section>

        <section id="comparison" className="band band-alt">
          <div className="f2-container">
            <div className="section-header">
              <h2 className="section-title">Why CrossMac vs. VM-Based Runners</h2>
              <p className="section-desc">
                CrossMac avoids guest OS images and background virtualization layers whenever a package can run natively on Windows.
              </p>
            </div>
            <div className="compare-wrap">
              <table className="compare-table">
                <thead>
                  <tr>
                    <th scope="col">Aspect</th>
                    <th scope="col">CrossMac</th>
                    <th scope="col">VM-Based Mac Runners</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Install time</td>
                    <td>About 2 to 3 seconds for compatible apps</td>
                    <td>Minutes to hours for guest OS setup</td>
                  </tr>
                  <tr>
                    <td>Disk footprint</td>
                    <td>App bottle only</td>
                    <td>Multi-GB guest OS image</td>
                  </tr>
                  <tr>
                    <td>Background VM / WSL</td>
                    <td>None (runs directly on Windows)</td>
                    <td>Full VM or WSL layer</td>
                  </tr>
                  <tr>
                    <td>Windows integration</td>
                    <td>Native .lnk shortcuts, converted .ico icons, optional .dmg handler</td>
                    <td>Separate desktop environment</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section id="downloads" className="band">
          <div className="f2-container">
            <div className="section-header">
              <h2 className="section-title">Download v1.0.0 & Build From Source</h2>
              <p className="section-desc">
                Download the current stable v1.0.0 Windows packages below and verify against SHA256SUMS.txt. Upcoming v1.1.0 (real Windows 11 DWM Glass, Built-in macOS System Apps shelf, and opt-in Built-in macOS Engine) is preparing for release on{" "}
                <a className="inline-link" href="https://github.com/eugmars825/crossmac/releases">
                  GitHub Releases
                </a>
                . Source builds require Windows 10/11 x64, Node.js 22.12+, and 7-Zip.
              </p>
            </div>

            <div className="f2-grid-12">
              <div className="dl-col">
                {DOWNLOADS.map((dl) => (
                  <div key={dl.name} className="dl-row">
                    <div>
                      <div className="dl-name">{dl.name}</div>
                      <div className="dl-meta tabular-nums">{dl.meta}</div>
                    </div>
                    <a className="btn-secondary" href={dl.url}>
                      <DownloadTrayIcon size={16} />
                      <span>Download</span>
                    </a>
                  </div>
                ))}
              </div>

              <div className="src-col">
                <div className="code-panel">
                  <div className="code-head">
                    <span>Build Commands (Windows x64)</span>
                    <button type="button" className="icon-btn" data-copy-btn onClick={handleCopy}>
                      {copied ? <CheckMarkIcon size={16} /> : <CopyIcon size={16} />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="code-body">
                    <code>{BUILD_COMMANDS}</code>
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="f2-container footer-inner">
          <div className="footer-notices">
            <p className="footer-line">
              <strong>CrossMac</strong> is released under the{" "}
              <a className="inline-link" href="https://github.com/eugmars825/crossmac/blob/main/LICENSE">
                MIT License
              </a>
              . Bundled release builds include 7-Zip (7z.exe, 7z.dll) under GNU LGPL-2.1.
            </p>
            <p className="footer-line">
              Upstream credits:{" "}
              <a className="inline-link" href="https://github.com/mxhm11cr/WSM">
                WSM (Apache-2.0)
              </a>{" "}
              for the optional Mode 2 macOS VM daemon API,{" "}
              <a className="inline-link" href="https://github.com/morluto/rea">
                REA (MIT)
              </a>{" "}
              for local API static analysis, and{" "}
              <a className="inline-link" href="https://github.com/darlinghq/darling">
                Darling (GPL-3.0)
              </a>{" "}
              as an optional WSL2 runner link.
            </p>
            <p className="footer-line">
              Apple macOS Software License Agreement notice: optional Mode 2 downloads macOS directly from Apple subject to Apple's macOS Software License Agreement, which restricts macOS to Apple-branded hardware. CrossMac does not redistribute WSM, QEMU, OpenCore, macOS, or Apple system assets.
            </p>
          </div>
          <div className="footer-links">
            <a className="inline-link" href="https://eugmars825.github.io/">All Projects</a>
            <a className="inline-link" href="https://github.com/eugmars825/crossmac">GitHub Repository</a>
            <a className="inline-link" href="https://github.com/eugmars825/crossmac/releases">Releases</a>
            <a className="inline-link" href="https://github.com/eugmars825/crossmac/blob/main/DESIGN.md">DESIGN.md</a>
            <a className="inline-link" href="https://github.com/eugmars825/crossmac/blob/main/docs/WSM_INTEGRATION.md">WSM Architecture</a>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {lightboxOpen && (
          <motion.div
            className="lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={activeShot.label}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxOpen(false)}
          >
            <motion.div
              className="lightbox-dialog"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={crispSpring}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="lightbox-bar">
                <strong>{activeShot.label}</strong>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close full-size screenshot"
                  onClick={() => setLightboxOpen(false)}
                >
                  <CloseIcon size={18} />
                </button>
              </div>
              <div className="lightbox-img-wrap">
                <img src={activeShot.src} alt={activeShot.alt} width={1120} height={740} />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
