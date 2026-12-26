import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import {
  BottleWindowIcon,
  CheckMarkIcon,
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  DownloadTrayIcon,
  ExpandIcon,
  LayersIcon,
  MenuIcon,
  MoonIcon,
  PlusIcon,
  ShieldFlagIcon,
  SunIcon,
} from "./components/Icons";

type Theme = "dark" | "light";
type Material = "acrylic" | "mica" | "mica-alt" | "solid";

interface MaterialOption {
  value: Material;
  label: string;
  sub: string;
}

const MATERIALS: MaterialOption[] = [
  { value: "acrylic", label: "Acrylic", sub: "Frosted live backdrop" },
  { value: "mica", label: "Mica", sub: "Soft wallpaper tint" },
  { value: "mica-alt", label: "Mica Alt", sub: "Deeper chrome tint" },
  { value: "solid", label: "Solid", sub: "Opaque matte surface" },
];

const crispSpring = { type: "spring" as const, stiffness: 450, damping: 36, mass: 0.8 };
const glassEase = [0.22, 1, 0.36, 1] as const;

interface ShotItem {
  id: string;
  label: string;
  src: string;
  alt: string;
  caption: string;
}

const SCREENSHOTS: ShotItem[] = [
  {
    id: "bottles-dark",
    label: "Bottles (Dark)",
    src: "./media/bottles-dark.png",
    alt: "CrossMac Bottles library in Dark Acrylic mode showing Freehand installed with converted icon, translucent blue-glass Launch button, and Built-in macOS System Apps shelf",
    caption: "Dark Acrylic Bottles library: installed Mac apps launch natively on Windows with live frosted glass compositing, converted .ico icons, translucent blue-glass actions, and zero VM overhead.",
  },
  {
    id: "glass-mica-dark",
    label: "Surface Menu",
    src: "./media/glass-mica-dark.png",
    alt: "CrossMac Bottles view in Dark Acrylic mode with live Windows 11 DWM Acrylic backdrop and the Sidebar Surface glass menu open showing Acrylic selected among Mica, Mica Alt, Acrylic, and Solid",
    caption: "Real Windows 11 DWM Glass (v1.1.0): switch live between Acrylic, Mica, Mica Alt, and Solid through one custom animated glass menu with zero native select popups.",
  },
  {
    id: "glass-acrylic-light",
    label: "Light Acrylic",
    src: "./media/glass-acrylic-light.png",
    alt: "CrossMac Settings in Light Acrylic mode with live Windows 11 DWM Acrylic backdrop, translucent blue-glass toggles and buttons, and the custom animated Runner backend glass dropdown open",
    caption: "Light Acrylic glass compositing (v1.1.0): transparent root surfaces adapt to your Windows 11 desktop backdrop with crystal sky-sapphire blue-glass buttons and switches.",
  },
  {
    id: "glass-settings-dark",
    label: "Settings (Dark)",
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
    label: "Routing",
    src: "./media/install-routing.png",
    alt: "CrossMac Install App view in Dark Acrylic mode showing sheer glass dropzone, 3-row package routing matrix, and live host engine checks",
    caption: "Zero-VM package routing matrix (Dark Acrylic): sheer glass dropzone, live host engine detection, and instant macOS-Only Binary flagging.",
  },
  {
    id: "two-mode-switch",
    label: "Two-Mode",
    src: "./media/two-mode-switch.png",
    alt: "CrossMac Bottle Details frosted glass modal in Dark Acrylic mode showing the sliding Zero-VM Native and External Runner segmented switch for Freehand",
    caption: "Two-mode per-app switching (Dark Acrylic, v1.1.0): toggle compatible bottles between Zero-VM Native and External Runner with sliding controls while preserving userData.",
  },
  {
    id: "system-apps-shelf",
    label: "System Apps",
    src: "./media/system-apps-shelf.png",
    alt: "CrossMac empty Bottles view in Dark Acrylic mode showing the sheer glass dropzone and Built-in macOS System Apps shelf with Safari, Finder, App Store, System Settings, Console, and Disk Utility",
    caption: "Built-in macOS System Apps shelf (Dark Acrylic, v1.1.0): compact shelf for Safari, Finder, App Store, System Settings, Console, and Disk Utility with 0 MB overhead until clicked.",
  },
  {
    id: "system-apps-guide",
    label: "3-Step Guide",
    src: "./media/system-apps-guide.png",
    alt: "CrossMac 3-step Guided macOS Engine Setup modal in Dark Acrylic mode opened by clicking Safari, showing PC readiness checks, 122 MB engine install button, and Apple SLA provisioning consent",
    caption: "3-step Guided macOS Engine Setup (Dark Acrylic, v1.1.0): clicking any built-in macOS system app walks through PC checks, SHA-256-verified ~122 MB engine install, and Apple-direct provisioning.",
  },
  {
    id: "optional-runner",
    label: "Mode 2 VM",
    src: "./media/optional-runner.png",
    alt: "CrossMac Settings in Dark Acrylic mode showing Built-in macOS Engine (Mode 2) with live WHPX, RAM, Disk, and Vulkan readiness checks, VM runtime controls, Mac Mode switch, and vCPUs, RAM, and Graphics selectors",
    caption: "Built-in macOS Engine (Dark Acrylic, Mode 2, v1.1.0, off by default): runs directly inside CrossMac with live WHPX, RAM, Disk, and Vulkan checks and no separate companion app required.",
  },
];

const SHOWCASE_TRIO = [
  {
    shotId: "inspector-recipe",
    title: "Instant Inspector",
    desc: "Reads .dmg metadata, .icns icons, and Mach-O headers in under 1 second.",
  },
  {
    shotId: "glass-mica-dark",
    title: "Real Windows 11 glass",
    desc: "Live Acrylic, Mica, Mica Alt, and Solid surfaces that react to your desktop.",
  },
  {
    shotId: "system-apps-guide",
    title: "Click any system app",
    desc: "Guided 3-step engine setup for Safari, Finder, App Store, and more.",
  },
];

const BENTO_STRIP = [
  {
    title: "Shared Electron pivot",
    desc: "Runs Electron bottles through one shared runtime, no duplicate copies.",
  },
  {
    title: "Native .icns to .ico",
    desc: "Converts Mac icons and creates Desktop and Start Menu shortcuts.",
  },
  {
    title: "One-click upgrade prompt",
    desc: "OK/Cancel setup dialog upgrades older installs while keeping bottles.",
  },
  {
    title: "Zero idle background RAM",
    desc: "Optional Mode 2 daemon stays dormant until you launch a macOS app.",
  },
];

const FOOTPRINT_BARS = [
  {
    label: "Zero-VM Bottle (Freehand)",
    value: "~65 MB · ~3s",
    width: "10%",
    highlight: true,
  },
  {
    label: "CrossMac Setup Installer",
    value: "141.8 MB",
    width: "20%",
    highlight: false,
  },
  {
    label: "Built-in macOS Engine (opt-in)",
    value: "~122 MB",
    width: "18%",
    highlight: false,
  },
  {
    label: "Full macOS Guest Runtime (opt-in)",
    value: "~20 GB · ~45m",
    width: "100%",
    highlight: false,
  },
];

interface RouteSpec {
  id: string;
  shortLabel: string;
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
    shortLabel: "Recipe",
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
    shortLabel: "Electron",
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
    shortLabel: "Web",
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
    shortLabel: "Java",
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
    shortLabel: "Python",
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
    shortLabel: "Swift / Metal",
    name: "Swift / AppKit / Metal Mach-O",
    badge: "macOS-Only Binary",
    kind: "flagged",
    summary: "Apple's closed-source AppKit and Metal frameworks have no native Windows translation layer. CrossMac inspects the binary header in under 1 second, stops before extraction, and offers the opt-in v1.1.0 Built-in macOS Engine (~122 MB SHA-256-verified portable engine + Apple-direct provisioning).",
    runtime: "Blocked in Zero-VM mode (opt-in Built-in macOS Engine available)",
    overhead: "Zero wasted disk space; ~122 MB portable engine only if opted in",
    dataPath: "Isolated macos-runtime folder inside CrossMac (no separate WSM app install required)",
    limits: "Mode 2 is off by default and downloads ~20 GB of macOS directly from Apple under Apple's macOS Software License Agreement, which restricts macOS to Apple-branded hardware.",
  },
];

interface FaqItem {
  id: string;
  q: string;
  a: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "vm-required",
    q: "Does CrossMac require a macOS VM, Linux VM, or WSL?",
    a: "No. Zero-VM Native mode is the default and runs compatible Electron, Web, Java, Python, and recipe bottles directly on Windows with zero VM, Linux VM, WSL, or Docker overhead. Optional Mode 2 stays off until you explicitly opt in.",
  },
  {
    id: "native-apps",
    q: "Which Mac apps run natively in Zero-VM mode?",
    a: "Dedicated Windows recipes such as Microsoft Research Freehand, pure Electron apps without macOS-only native addons, static Web/HTML bundles, Java (.jar) archives on your Windows JDK, and pure Python bundles inside isolated per-bottle virtual environments.",
  },
  {
    id: "swift-metal",
    q: "What happens when I drop a compiled Swift or Metal app?",
    a: "CrossMac inspects the Mach-O header in under 1 second and flags it as a macOS-Only Binary before extracting anything, avoiding wasted disk space. From there you can optionally opt into the Built-in macOS Engine (Mode 2) or connect a custom runner.",
  },
  {
    id: "wsm-separate",
    q: "Do I need to install WSM separately for Mode 2?",
    a: "No. Release v1.1.0 guides you through downloading and SHA-256 verifying the ~122 MB portable macOS engine directly into an isolated macos-runtime folder inside CrossMac, with live WHPX, RAM, Disk, and Vulkan readiness checks.",
  },
  {
    id: "upgrade-preserve",
    q: "Does upgrading keep my installed bottles and macOS runtime?",
    a: "Yes. Running the v1.1.0 Setup installer detects an existing CrossMac installation and shows a clean OK/Cancel upgrade prompt that updates app binaries while keeping all bottles, userData profiles, and any optional macOS runtime.",
  },
  {
    id: "windows-glass",
    q: "Which Windows versions support live Acrylic and Mica glass?",
    a: "Live Windows 11 DWM Acrylic, Mica, and Mica Alt backdrops require Windows 11 22H2 or newer (OS build 22621+). On Windows 10 or older builds, CrossMac falls back smoothly to the calibrated Solid matte palette with full WCAG AA contrast.",
  },
];

const BUILD_COMMANDS = `git clone https://github.com/eugmars825/crossmac.git
cd crossmac
npm install
npm start
npm run dist:win`;

function readInitialMaterial(): Material {
  if (typeof document === "undefined") return "acrylic";
  const attr = document.documentElement.getAttribute("data-material");
  if (attr === "acrylic" || attr === "mica" || attr === "mica-alt" || attr === "solid") {
    return attr;
  }
  return "acrylic";
}

function getShot(id: string): ShotItem {
  return SCREENSHOTS.find((s) => s.id === id) ?? SCREENSHOTS[0];
}

export function App() {
  const prefersReducedMotion = useReducedMotion();
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  });
  const [material, setMaterial] = useState<Material>(readInitialMaterial);
  const [materialMenuOpen, setMaterialMenuOpen] = useState(false);
  const [activeMaterialIdx, setActiveMaterialIdx] = useState(() =>
    Math.max(0, MATERIALS.findIndex((m) => m.value === readInitialMaterial()))
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeShotId, setActiveShotId] = useState(SCREENSHOTS[0].id);
  const [activeRouteId, setActiveRouteId] = useState(ROUTES[0].id);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);
  const [lightboxShotId, setLightboxShotId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const materialPickerRef = useRef<HTMLDivElement>(null);
  const materialTriggerRef = useRef<HTMLButtonElement>(null);
  const materialOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lightboxCloseRef = useRef<HTMLButtonElement>(null);
  const lightboxReturnRef = useRef<HTMLElement | null>(null);
  const editorialRef = useRef<HTMLElement>(null);

  const { scrollYProgress } = useScroll({
    target: editorialRef,
    offset: ["start 0.85", "center 0.45"],
  });
  const trailingOpacity = useTransform(scrollYProgress, [0, 1], [0.78, 1]);

  const activeMaterial = MATERIALS.find((m) => m.value === material) ?? MATERIALS[0];
  const activeShot = getShot(activeShotId);
  const activeRoute = ROUTES.find((r) => r.id === activeRouteId) ?? ROUTES[0];
  const heroShot = getShot(theme === "light" ? "bottles-light" : "bottles-dark");
  const lightboxShot = lightboxShotId ? getShot(lightboxShotId) : null;

  // Unlock post-paint surface transitions so initial hydrated load has zero flash
  useEffect(() => {
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        document.documentElement.setAttribute("data-motion-ready", "true");
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("crossmac-site-theme", theme);
    } catch {
      // ignore storage quota failures
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute("data-material", material);
    try {
      localStorage.setItem("crossmac-site-material", material);
    } catch {
      // ignore storage quota failures
    }
  }, [material]);

  // Focus active material option synchronously after menu mounts
  useEffect(() => {
    if (!materialMenuOpen) return;
    materialOptionRefs.current[activeMaterialIdx]?.focus();
  }, [materialMenuOpen]);

  // Close material menu on outside click
  useEffect(() => {
    if (!materialMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && materialPickerRef.current?.contains(target)) return;
      setMaterialMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [materialMenuOpen]);

  // Global Escape handler for overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxShotId) {
          setLightboxShotId(null);
          lightboxReturnRef.current?.focus();
          return;
        }
        if (materialMenuOpen) {
          setMaterialMenuOpen(false);
          materialTriggerRef.current?.focus();
          return;
        }
        if (mobileOpen) {
          setMobileOpen(false);
          menuBtnRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxShotId, materialMenuOpen, mobileOpen]);

  // Focus lightbox close button on open
  useEffect(() => {
    if (!lightboxShotId) return;
    const raf = window.requestAnimationFrame(() => {
      lightboxCloseRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [lightboxShotId]);

  const openMaterialMenu = (focusIdx?: number) => {
    const currentIdx = Math.max(0, MATERIALS.findIndex((m) => m.value === material));
    setActiveMaterialIdx(focusIdx ?? currentIdx);
    setMaterialMenuOpen(true);
  };

  const selectMaterial = (next: Material) => {
    setMaterial(next);
    setMaterialMenuOpen(false);
    materialTriggerRef.current?.focus();
  };

  const moveActiveMaterial = (nextIdx: number) => {
    setActiveMaterialIdx(nextIdx);
    materialOptionRefs.current[nextIdx]?.focus();
  };

  const handleMaterialTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (materialMenuOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        moveActiveMaterial((activeMaterialIdx + 1) % MATERIALS.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        moveActiveMaterial((activeMaterialIdx - 1 + MATERIALS.length) % MATERIALS.length);
      } else if (e.key === "Home") {
        e.preventDefault();
        moveActiveMaterial(0);
      } else if (e.key === "End") {
        e.preventDefault();
        moveActiveMaterial(MATERIALS.length - 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setMaterialMenuOpen(false);
      }
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openMaterialMenu();
    } else if (e.key === "Home") {
      e.preventDefault();
      openMaterialMenu(0);
    } else if (e.key === "End") {
      e.preventDefault();
      openMaterialMenu(MATERIALS.length - 1);
    }
  };

  const handleMaterialListKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveActiveMaterial((activeMaterialIdx + 1) % MATERIALS.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveActiveMaterial((activeMaterialIdx - 1 + MATERIALS.length) % MATERIALS.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      moveActiveMaterial(0);
    } else if (e.key === "End") {
      e.preventDefault();
      moveActiveMaterial(MATERIALS.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const chosen = MATERIALS[activeMaterialIdx];
      if (chosen) selectMaterial(chosen.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setMaterialMenuOpen(false);
      materialTriggerRef.current?.focus();
    } else if (e.key === "Tab") {
      setMaterialMenuOpen(false);
    }
  };

  const openLightbox = (shotId: string, triggerEl: HTMLElement | null) => {
    lightboxReturnRef.current = triggerEl;
    setLightboxShotId(shotId);
  };

  const closeLightbox = () => {
    setLightboxShotId(null);
    lightboxReturnRef.current?.focus();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(BUILD_COMMANDS);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const menuTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : { duration: 0.18, ease: glassEase };

  return (
    <div className="page-wrap">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {/* 1. Inset Rounded Glass Hero Banner */}
      <div id="top" className="hero-shell">
        <div className="hero-banner">
          <div className="glass-atmosphere" aria-hidden="true" />

          <header className="hero-nav">
            <a href="#top" className="brand-link">
              <img src="./media/icon-rounded.png" alt="CrossMac app icon" width="30" height="30" className="brand-mark" />
              <span>CrossMac</span>
            </a>

            <nav className="desktop-nav" aria-label="Primary navigation">
              <a className="nav-link" href="#features">Features</a>
              <a className="nav-link" href="#gallery">Gallery</a>
              <a className="nav-link" href="#questions">Questions</a>
              <a className="nav-link" href="#downloads">Downloads</a>
            </nav>

            <div className="header-actions">
              <div className="material-picker" ref={materialPickerRef}>
                <button
                  ref={materialTriggerRef}
                  type="button"
                  className="glass-select-trigger"
                  data-material-trigger
                  aria-haspopup="listbox"
                  aria-expanded={materialMenuOpen}
                  aria-controls="site-material-listbox"
                  aria-label={`Surface material: ${activeMaterial.label}`}
                  onClick={() => {
                    if (materialMenuOpen) {
                      setMaterialMenuOpen(false);
                    } else {
                      openMaterialMenu();
                    }
                  }}
                  onKeyDown={handleMaterialTriggerKeyDown}
                >
                  <LayersIcon size={15} className="material-trigger-icon" />
                  <span className="material-trigger-k">Surface</span>
                  <span className="material-trigger-v">{activeMaterial.label}</span>
                  <ChevronDownIcon size={14} className="glass-select-chevron" />
                </button>

                <AnimatePresence>
                  {materialMenuOpen && (
                    <motion.div
                      id="site-material-listbox"
                      className="glass-menu"
                      role="listbox"
                      aria-label="Surface material"
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97, filter: "blur(4px)" }}
                      animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97, filter: "blur(4px)" }}
                      transition={menuTransition}
                      onKeyDown={handleMaterialListKeyDown}
                    >
                      {MATERIALS.map((opt, idx) => {
                        const selected = opt.value === material;
                        return (
                          <button
                            key={opt.value}
                            ref={(el) => {
                              materialOptionRefs.current[idx] = el;
                            }}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            data-material-option={opt.value}
                            className="glass-option"
                            tabIndex={idx === activeMaterialIdx ? 0 : -1}
                            onMouseEnter={() => setActiveMaterialIdx(idx)}
                            onClick={() => selectMaterial(opt.value)}
                          >
                            <span className="material-swatch" data-swatch={opt.value} aria-hidden="true" />
                            <span className="glass-option-copy">
                              <span className="glass-option-title">{opt.label}</span>
                              <span className="glass-option-sub">{opt.sub}</span>
                            </span>
                            <CheckMarkIcon size={14} className="glass-option-check" />
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                className="icon-btn"
                data-theme-toggle
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              >
                {theme === "dark" ? <SunIcon size={17} /> : <MoonIcon size={17} />}
                <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
              </button>

              <a className="btn-primary btn-nav-pill" href="#downloads">
                <span>Download</span>
              </a>

              <button
                ref={menuBtnRef}
                type="button"
                className="icon-btn mobile-menu-btn"
                data-mobile-menu
                aria-label="Toggle navigation menu"
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen((o) => !o)}
              >
                {mobileOpen ? <CloseIcon size={19} /> : <MenuIcon size={19} />}
              </button>
            </div>
          </header>

          <AnimatePresence>
            {mobileOpen && (
              <motion.nav
                className="mobile-drawer"
                aria-label="Mobile navigation"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: glassEase }}
              >
                <a href="#features" onClick={() => setMobileOpen(false)}>Features</a>
                <a href="#gallery" onClick={() => setMobileOpen(false)}>Gallery</a>
                <a href="#questions" onClick={() => setMobileOpen(false)}>Questions</a>
                <a href="#downloads" onClick={() => setMobileOpen(false)}>Downloads</a>
                <a className="btn-primary" href="https://github.com/eugmars825/crossmac/releases/tag/v1.1.0" onClick={() => setMobileOpen(false)}>
                  <DownloadTrayIcon size={16} />
                  <span>Download CrossMac v1.1.0</span>
                </a>
              </motion.nav>
            )}
          </AnimatePresence>

          <div className="hero-stack">
            <h1 className="hero-title">Run compatible Mac apps natively on Windows.</h1>
            <p className="hero-lede">
              Drop a .dmg or .zip. Isolated Windows bottles in seconds, zero VM by default.
            </p>
            <div className="hero-cta-row">
              <a className="btn-primary" href="https://github.com/eugmars825/crossmac/releases/tag/v1.1.0">
                <DownloadTrayIcon size={18} />
                <span>Download CrossMac v1.1.0</span>
              </a>
              <a className="hero-quiet-link" href="https://github.com/eugmars825/crossmac">
                View on GitHub
              </a>
            </div>
          </div>

          <div className="hero-window-stage">
            <button
              type="button"
              className="hero-shot-btn"
              data-hero-lightbox
              aria-label={`Inspect full-size CrossMac window: ${heroShot.label}`}
              onClick={(e) => openLightbox(heroShot.id, e.currentTarget)}
            >
              <img
                src={heroShot.src}
                alt={heroShot.alt}
                width={1120}
                height={740}
                fetchPriority="high"
                className="hero-shot-img"
              />
            </button>
          </div>
        </div>
      </div>

      <main id="main-content">
        {/* 2. Editorial Intro Statement */}
        <section ref={editorialRef} className="editorial-band" aria-label="CrossMac overview">
          <div className="editorial-inner">
            <p className="editorial-eyebrow">CrossMac v1.1.0</p>
            <p className="editorial-statement">
              Your Mac .dmg apps in native Windows bottles, with converted .ico icons and Desktop shortcuts.{" "}
              <motion.span
                className="editorial-trailing"
                style={prefersReducedMotion ? undefined : { opacity: trailingOpacity }}
              >
                Free and open source, zero VM by default, with an opt-in built-in macOS engine only when a compiled binary needs it.
              </motion.span>
            </p>
          </div>
        </section>

        {/* 3. Primary Showcase Section (#gallery) */}
        <section id="gallery" className="showcase-section">
          <div className="section-container">
            <div className="centered-head">
              <h2 className="editorial-h2">Two modes. Zero VM by default.</h2>
              <p className="editorial-sub">
                Explore all 11 live Windows 11 Acrylic captures across native bottles, custom glass menus, and optional Mode 2.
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
                onClick={(e) => openLightbox(activeShot.id, e.currentTarget)}
              >
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activeShot.id}
                    src={activeShot.src}
                    alt={activeShot.alt}
                    width={1120}
                    height={740}
                    className="showcase-img"
                    initial={prefersReducedMotion ? { opacity: 0.4 } : { opacity: 0.25, filter: "blur(4px)" }}
                    animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, filter: "blur(0px)" }}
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
                  onClick={(e) => openLightbox(activeShot.id, e.currentTarget)}
                >
                  <ExpandIcon size={16} />
                  <span>Inspect Full Size</span>
                </button>
              </div>
            </div>

            <div className="trio-grid">
              {SHOWCASE_TRIO.map((item) => {
                const shot = getShot(item.shotId);
                return (
                  <figure key={item.shotId} className="trio-figure">
                    <button
                      type="button"
                      className="trio-img-btn"
                      aria-label={`Inspect full size: ${item.title}`}
                      onClick={(e) => openLightbox(shot.id, e.currentTarget)}
                    >
                      <img src={shot.src} alt={shot.alt} width={1120} height={740} className="trio-img" />
                    </button>
                    <figcaption className="trio-copy">
                      <h3 className="trio-title">{item.title}</h3>
                      <p className="trio-desc">{item.desc}</p>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Core Features Bento (#features) */}
        <section id="features" className="bento-section">
          <div className="section-container">
            <div className="centered-head">
              <h2 className="editorial-h2">Built for Windows, done properly.</h2>
            </div>

            <div className="bento-row-1">
              <article className="bento-card">
                <button
                  type="button"
                  className="bento-media-btn"
                  aria-label="Inspect full size: Per-app mode switching"
                  onClick={(e) => openLightbox("two-mode-switch", e.currentTarget)}
                >
                  <img
                    src={getShot("two-mode-switch").src}
                    alt={getShot("two-mode-switch").alt}
                    width={1120}
                    height={740}
                    className="bento-img"
                  />
                </button>
                <div className="bento-caption">
                  <h3 className="bento-title">Per-app mode switching</h3>
                  <p className="bento-desc">
                    Switch compatible bottles between Zero-VM Native and External Runner while keeping userData intact.
                  </p>
                </div>
              </article>

              <article className="bento-card">
                <button
                  type="button"
                  className="bento-media-btn"
                  aria-label="Inspect full size: Unified glass controls"
                  onClick={(e) => openLightbox("glass-settings-dark", e.currentTarget)}
                >
                  <img
                    src={getShot("glass-settings-dark").src}
                    alt={getShot("glass-settings-dark").alt}
                    width={1120}
                    height={740}
                    className="bento-img"
                  />
                </button>
                <div className="bento-caption">
                  <h3 className="bento-title">Unified glass controls</h3>
                  <p className="bento-desc">
                    Zero native select popups, translucent blue-glass switches, and full 56px titlebar drag.
                  </p>
                </div>
              </article>
            </div>

            <div className="bento-row-2">
              <article className="bento-card">
                <button
                  type="button"
                  className="bento-media-btn"
                  aria-label="Inspect full size: Built-in macOS Engine (Mode 2)"
                  onClick={(e) => openLightbox("optional-runner", e.currentTarget)}
                >
                  <img
                    src={getShot("optional-runner").src}
                    alt={getShot("optional-runner").alt}
                    width={1120}
                    height={740}
                    className="bento-img"
                  />
                </button>
                <div className="bento-caption">
                  <h3 className="bento-title">Built-in macOS Engine (Mode 2)</h3>
                  <p className="bento-desc">
                    SHA-256 verified portable engine (~122 MB) with live WHPX, RAM, Disk, and Vulkan checks.
                  </p>
                </div>
              </article>

              <article className="bento-card">
                <button
                  type="button"
                  className="bento-media-btn"
                  aria-label="Inspect full size: Dark and Light glass parity"
                  onClick={(e) => openLightbox("glass-acrylic-light", e.currentTarget)}
                >
                  <img
                    src={getShot("glass-acrylic-light").src}
                    alt={getShot("glass-acrylic-light").alt}
                    width={1120}
                    height={740}
                    className="bento-img"
                  />
                </button>
                <div className="bento-caption">
                  <h3 className="bento-title">Dark and Light glass parity</h3>
                  <p className="bento-desc">
                    All 8 theme and glass material modes verified WCAG AA with zero startup flash.
                  </p>
                </div>
              </article>
            </div>

            <div className="strip-4-grid">
              {BENTO_STRIP.map((item) => (
                <div key={item.title}>
                  <h3 className="strip-item-title">{item.title}</h3>
                  <p className="strip-item-desc">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Footprint & Routing Split */}
        <section id="routing" className="ruled-section">
          <div className="section-container footprint-split">
            <div className="footprint-left">
              <h2 className="split-h2">Lightweight by design.</h2>
              <p className="split-body">
                Compatible Electron, Web, Java, Python, and recipe bottles launch natively in seconds without booting a guest OS.
              </p>
              <p className="footprint-note tabular-nums">
                Measured on Windows 11 x64 with CrossMac v1.1.0.
              </p>
            </div>

            <div className="footprint-right">
              <div className="bars-list" aria-label="CrossMac storage and setup footprint measurements">
                {FOOTPRINT_BARS.map((bar) => (
                  <div key={bar.label} className="bar-row">
                    <div className="bar-meta">
                      <span className={bar.highlight ? "bar-label" : "bar-label-muted"}>{bar.label}</span>
                      <span className={`bar-value tabular-nums ${bar.highlight ? "bar-value-accent" : ""}`}>
                        {bar.value}
                      </span>
                    </div>
                    <div className="bar-track" aria-hidden="true">
                      <div
                        className={`bar-fill ${bar.highlight ? "bar-fill-primary" : ""}`}
                        style={{ width: bar.width }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="routing-block">
                <div className="routing-block-head">
                  <p className="routing-block-label">6-Package Routing Matrix</p>
                </div>

                <div className="route-tab-track" role="tablist" aria-label="Package routing types">
                  {ROUTES.map((route) => {
                    const selected = route.id === activeRoute.id;
                    return (
                      <button
                        key={route.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        className="route-tab-btn"
                        onClick={() => setActiveRouteId(route.id)}
                      >
                        {selected && (
                          <motion.span
                            layoutId="crossmac-route-pill"
                            className="tab-pill"
                            transition={crispSpring}
                          />
                        )}
                        <span className="tab-label">{route.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeRoute.id}
                    className="route-detail-card"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 5, filter: "blur(4px)" }}
                    animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
                    transition={{ duration: 0.18, ease: glassEase }}
                  >
                    <div className="route-detail-top">
                      <h3 className="route-detail-title">{activeRoute.name}</h3>
                      <span className={`status-tag ${activeRoute.kind === "native" ? "status-native" : "status-flagged"}`}>
                        {activeRoute.kind === "native" ? <BottleWindowIcon size={14} /> : <ShieldFlagIcon size={14} />}
                        {activeRoute.badge}
                      </span>
                    </div>
                    <p className="route-detail-summary">{activeRoute.summary}</p>
                    <dl className="spec-rows">
                      <div className="spec-cell">
                        <dt>Runtime</dt>
                        <dd>{activeRoute.runtime}</dd>
                      </div>
                      <div className="spec-cell">
                        <dt>Footprint</dt>
                        <dd>{activeRoute.overhead}</dd>
                      </div>
                      <div className="spec-cell">
                        <dt>Isolation</dt>
                        <dd>{activeRoute.dataPath}</dd>
                      </div>
                      <div className="spec-cell">
                        <dt>Boundary</dt>
                        <dd>{activeRoute.limits}</dd>
                      </div>
                    </dl>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Two-Column Honest Architecture Split */}
        <section className="ruled-section" aria-label="Architecture principles">
          <div className="section-container equal-split">
            <div className="arch-col">
              <h2 className="split-h2">Zero-VM first</h2>
              <p className="split-body">
                Compatible Mac packages run directly on Windows with no macOS VM, Linux VM, WSL, or Docker required. CrossMac inspects every .dmg, .zip, and .app header in under a second and flags compiled Apple-only binaries up front so no disk space is wasted.
              </p>
            </div>
            <div className="arch-col">
              <h2 className="split-h2">Open & transparent</h2>
              <p className="split-body">
                CrossMac is MIT-licensed, ships with SHA-256 checksums for every release binary, and never redistributes macOS or Apple system assets. Optional Mode 2 requires explicit Apple macOS SLA consent before downloading directly from Apple. Read{" "}
                <a className="inline-link" href="https://github.com/eugmars825/crossmac/blob/main/DESIGN.md">
                  DESIGN.md
                </a>{" "}
                and{" "}
                <a className="inline-link" href="https://github.com/eugmars825/crossmac/blob/main/docs/WSM_INTEGRATION.md">
                  docs/WSM_INTEGRATION.md
                </a>
                .
              </p>
            </div>
          </div>
        </section>

        {/* 7. Story & Interactive FAQ Accordion Split (#questions) */}
        <section id="questions" className="ruled-section">
          <div className="section-container equal-split">
            <div className="story-col">
              <h2 className="split-h2">Why CrossMac</h2>
              <p className="split-body">
                Many Mac tools people want on Windows are Electron, Web, Java, or Python bundles that only ship inside a .dmg. Booting a 20 GB macOS virtual machine just to open one lightweight app wastes gigabytes of RAM and an hour of setup.
              </p>
              <p className="split-body">
                CrossMac stages compatible packages into isolated Windows bottles in about 3 seconds with converted .ico icons and native shortcuts. When a compiled Swift or Metal app truly needs macOS, optional Mode 2 lives directly inside CrossMac with zero separate companion install.
              </p>
              <hr className="story-divider" />
              <p className="story-issue-line">
                Found a bug?{" "}
                <a className="inline-link" href="https://github.com/eugmars825/crossmac/issues">
                  Open an issue on GitHub
                </a>
              </p>

              <div className="code-panel">
                <div className="code-head">
                  <span>Build from source (Windows x64, Node 22.12+, 7-Zip)</span>
                  <button
                    type="button"
                    className={copied ? "icon-btn is-copied" : "icon-btn"}
                    data-copy-btn
                    onClick={handleCopy}
                  >
                    {copied ? <CheckMarkIcon size={15} /> : <CopyIcon size={15} />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <pre className="code-body">
                  <code>{BUILD_COMMANDS}</code>
                </pre>
              </div>
            </div>

            <div className="faq-col">
              <h2 className="split-h2">Questions</h2>
              <div className="faq-list">
                {FAQ_ITEMS.map((item) => {
                  const isOpen = openFaqId === item.id;
                  const panelId = `faq-panel-${item.id}`;
                  const triggerId = `faq-trigger-${item.id}`;
                  return (
                    <div key={item.id} className="faq-item">
                      <button
                        id={triggerId}
                        type="button"
                        className="faq-trigger"
                        data-faq-trigger={item.id}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaqId((cur) => (cur === item.id ? null : item.id))}
                      >
                        <span>{item.q}</span>
                        <span className="faq-icon" aria-hidden="true">
                          <PlusIcon size={15} />
                        </span>
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            id={panelId}
                            role="region"
                            aria-labelledby={triggerId}
                            className="faq-panel-wrap"
                            initial={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            animate={prefersReducedMotion ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                            exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            transition={prefersReducedMotion ? { duration: 0.01 } : { duration: 0.2, ease: glassEase }}
                          >
                            <p className="faq-answer">{item.a}</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 8. Final Download CTA Banner (#downloads) */}
        <section id="downloads" className="cta-section">
          <div className="section-container">
            <div className="cta-banner">
              <div className="glass-atmosphere" aria-hidden="true" />
              <div className="cta-inner">
                <img src="./media/icon-rounded.png" alt="CrossMac app icon" width="48" height="48" className="cta-icon" />
                <h2 className="cta-title">Get CrossMac v1.1.0 for Windows</h2>
                <p className="cta-sub">Free and open source. Verify every build with SHA-256.</p>
                <div className="cta-actions tabular-nums">
                  <a
                    className="btn-primary"
                    href="https://github.com/eugmars825/crossmac/releases/download/v1.1.0/CrossMac-1.1.0-win-x64-Setup.exe"
                  >
                    <DownloadTrayIcon size={17} />
                    <span>Download Setup (141.8 MB)</span>
                  </a>
                  <a
                    className="btn-secondary"
                    href="https://github.com/eugmars825/crossmac/releases/download/v1.1.0/CrossMac-1.1.0-win-x64-Portable.zip"
                  >
                    <span>Portable ZIP (177.7 MB)</span>
                  </a>
                  <a
                    className="btn-secondary"
                    href="https://github.com/eugmars825/crossmac/releases/download/v1.1.0/SHA256SUMS-1.1.0.txt"
                  >
                    <span>SHA256SUMS</span>
                  </a>
                  <a
                    className="hero-quiet-link"
                    href="https://github.com/eugmars825/crossmac/releases/tag/v1.1.0"
                  >
                    GitHub Release
                  </a>
                </div>
                <p className="cta-caption tabular-nums">
                  Windows 10/11 x64 · MIT License · Unsigned builds may trigger SmartScreen on first run.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 9. Minimal 2-Tier Footer */}
      <footer className="site-footer">
        <div className="section-container">
          <div className="footer-top">
            <div className="footer-brand">
              <a href="#top" className="footer-brand-row">
                <img src="./media/icon-rounded.png" alt="CrossMac app icon" width="28" height="28" className="footer-brand-icon" />
                <span>CrossMac</span>
              </a>
              <p className="footer-tagline">
                Run compatible macOS apps natively on Windows with sheer glass and zero VM by default.
              </p>
            </div>

            <div className="footer-cols">
              <div>
                <h3 className="footer-col-title">CrossMac</h3>
                <ul className="footer-col-list">
                  <li><a className="footer-col-link" href="#features">Features</a></li>
                  <li><a className="footer-col-link" href="#gallery">Gallery</a></li>
                  <li><a className="footer-col-link" href="#questions">Questions</a></li>
                  <li><a className="footer-col-link" href="#downloads">Downloads</a></li>
                </ul>
              </div>

              <div>
                <h3 className="footer-col-title">Source</h3>
                <ul className="footer-col-list">
                  <li><a className="footer-col-link" href="https://github.com/eugmars825/crossmac">GitHub Repository</a></li>
                  <li><a className="footer-col-link" href="https://github.com/eugmars825/crossmac/releases">Releases</a></li>
                  <li><a className="footer-col-link" href="https://github.com/eugmars825/crossmac/blob/main/DESIGN.md">DESIGN.md</a></li>
                  <li><a className="footer-col-link" href="https://github.com/eugmars825/crossmac/blob/main/docs/WSM_INTEGRATION.md">WSM Architecture</a></li>
                  <li><a className="footer-col-link" href="https://eugmars825.github.io/">All Projects</a></li>
                </ul>
              </div>

              <div>
                <h3 className="footer-col-title">Credits</h3>
                <ul className="footer-col-list">
                  <li><a className="footer-col-link" href="https://github.com/mxhm11cr/WSM">WSM (Apache-2.0)</a></li>
                  <li><a className="footer-col-link" href="https://github.com/morluto/rea">REA (MIT)</a></li>
                  <li><a className="footer-col-link" href="https://github.com/darlinghq/darling">Darling (GPL-3.0)</a></li>
                  <li><a className="footer-col-link" href="https://github.com/eugmars825/crossmac/blob/main/LICENSE">MIT License</a></li>
                </ul>
              </div>
            </div>
          </div>

          <div className="footer-bottom">
            <p className="footer-line">
              <strong>CrossMac</strong> is released under the{" "}
              <a className="inline-link" href="https://github.com/eugmars825/crossmac/blob/main/LICENSE">
                MIT License
              </a>
              . Bundled Windows release builds include 7-Zip (7z.exe, 7z.dll) under GNU LGPL-2.1.
            </p>
            <p className="footer-line">
              Apple macOS Software License Agreement notice: optional Mode 2 downloads macOS directly from Apple subject to Apple's macOS Software License Agreement, which restricts macOS to Apple-branded hardware. CrossMac does not redistribute WSM, QEMU, OpenCore, macOS, or Apple system assets.
            </p>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {lightboxShot && (
          <motion.div
            className="lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={lightboxShot.label}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: glassEase }}
            onClick={closeLightbox}
          >
            <motion.div
              className="lightbox-dialog"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, filter: "blur(4px)" }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
              transition={crispSpring}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="lightbox-bar">
                <strong>{lightboxShot.label}</strong>
                <button
                  ref={lightboxCloseRef}
                  type="button"
                  className="icon-btn"
                  aria-label="Close full-size screenshot"
                  onClick={closeLightbox}
                >
                  <CloseIcon size={18} />
                </button>
              </div>
              <div className="lightbox-img-wrap">
                <img src={lightboxShot.src} alt={lightboxShot.alt} width={1120} height={740} />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
