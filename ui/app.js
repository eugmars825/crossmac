"use strict";

const api = window.crossmac;

const WINDOW_MATERIALS = [
  { value: "mica", label: "Mica", sub: "Soft wallpaper tint" },
  { value: "mica-alt", label: "Mica Alt", sub: "Deeper tabbed contrast" },
  { value: "acrylic", label: "Acrylic", sub: "Frosted glass translucency" },
  { value: "solid", label: "Solid", sub: "Opaque matte surface" },
];

const RUNNER_PROVIDER_OPTIONS = [
  { value: "auto", label: "Auto (first available)" },
  { value: "custom", label: "Custom command" },
  { value: "wsl-darling", label: "WSL2 / Darling" },
  { value: "wsm", label: "Built-in macOS Engine" },
];

const WSM_CPU_OPTIONS = [
  { value: "2", label: "2 cores" },
  { value: "4", label: "4 cores" },
  { value: "6", label: "6 cores" },
  { value: "8", label: "8 cores" },
  { value: "12", label: "12 cores" },
  { value: "16", label: "16 cores" },
];

const WSM_RAM_OPTIONS = [
  { value: "4096", label: "4 GB" },
  { value: "6144", label: "6 GB" },
  { value: "8192", label: "8 GB" },
  { value: "12288", label: "12 GB" },
  { value: "16384", label: "16 GB" },
  { value: "24576", label: "24 GB" },
  { value: "32768", label: "32 GB" },
];

const WSM_GRAPHICS_OPTIONS = [
  { value: "reims-vgpu", label: "GPU Acceleration (Vulkan/Metal)" },
  { value: "vmware-svga", label: "Compatible (Software SVGA)" },
];

const WSM_SCALE_OPTIONS = [
  { value: "auto", label: "Auto (match Windows)" },
  { value: "100", label: "100%" },
  { value: "125", label: "125%" },
  { value: "150", label: "150%" },
  { value: "175", label: "175%" },
  { value: "200", label: "200%" },
];

let lastWsmDaemonSnap = null;
let engineRestarting = false;
const PASSWORD_MASK = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
const PASSWORD_AUTO_MASK_MS = 30000;
let wsmPasswordStatus = { available: false, pending: false, username: "wsm" };
let revealedWsmPassword = null;
let wsmPasswordMaskTimer = null;
let wsmPasswordRevealToken = 0;
let wsmPasswordRevealing = false;
let wsmPasswordCopying = false;
let wsmPasswordSaving = false;
let lastAppUpdateInfo = null;
let appUpdateCurrentVersion = "";
let appUpdateChecking = false;
let appUpdateDownloading = false;
let appUpdateCanceling = false;
let appUpdateNotifiedVersion = "";

const initialAppearance = api?.initialAppearance || {
  theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
  windowMaterial: document.documentElement.dataset.material || "mica",
  supportsNativeGlass: document.documentElement.dataset.nativeGlass === "true",
  isSmoke: false,
};
let supportsNativeGlass = Boolean(initialAppearance.supportsNativeGlass);
let welcomeStep = 0;

let allBottles = [];
let currentView = "bottles";
let currentInspection = null;
let inspectorCompletedRun = null;
let inspectToken = 0;
let inspectorMode = "native";
let inspectorRunnerDet = null;
let currentDetailsBottle = null;
let installing = false;
let runningOptional = false;
let cancelingOptional = false;
let optionalRunToken = 0;
let wsmDownloadInProgress = false;
let wsmHostProbing = false;
let setupProbing = false;
let wsmProvisioningActive = false;
let setupProvisioningActive = false;
let wsmProvStartedAt = null;
let setupProvStartedAt = null;
let wsmProvPollFailures = 0;
let setupProvPollFailures = 0;
let wsmProvLastBaseMeta = "";
let setupProvLastBaseMeta = "";
let wsmProvElapsedTimer = null;
let setupProvElapsedTimer = null;
let setupProvPollTimer = null;
let setupCompletedAutoLaunch = false;
let setupTarget = null;
let lastWsmHostProbe = null;
let whpxPendingReboot = false;
let whpxEnabling = false;
const WHPX_REBOOT_NOTICE = "WHPX enabled! Restart Windows once, then reopen CrossMac and click Check PC.";
const PROV_DISCLOSURE_TEXT = "One-time setup: ~5 to 15 min Apple download + ~25 to 45 min auto-install (~20 GB disk). Apps launch in seconds afterward. CrossMac never redistributes macOS.";
const PROV_TYPICAL_NOTE = "Typical fresh setup: 30 to 60 min";
const MAX_PROV_POLL_FAILURES = 4;
const sysAppLaunchingIds = new Set();
const bottleLaunchingIds = new Set();
let settings = {
  theme: initialAppearance.theme || "dark",
  windowMaterial: initialAppearance.windowMaterial || "mica",
  createDesktopShortcut: true,
  createStartMenuShortcut: true,
  sidebarCollapsed: false,
  welcomeCompleted: false,
  autoCheckUpdates: true,
  optionalRunner: { enabled: false, provider: "auto", customCommand: "" },
};

const DEFAULT_SYSTEM_APPS = [
  { id: "com.apple.Safari", name: "Safari", category: "Browser", description: "Apple web browser", iconKey: "safari", iconDataUrl: null },
  { id: "com.apple.finder", name: "Finder", category: "Files", description: "macOS file manager", iconKey: "finder", iconDataUrl: null },
  { id: "com.apple.AppStore", name: "App Store", category: "Apps", description: "macOS App Store", iconKey: "appstore", iconDataUrl: null },
  { id: "com.apple.systempreferences", name: "System Settings", category: "Settings", description: "macOS system preferences", iconKey: "settings", iconDataUrl: null },
  { id: "com.apple.Console", name: "Console", category: "Diagnostics", description: "macOS system logs", iconKey: "console", iconDataUrl: null },
  { id: "com.apple.DiskUtility", name: "Disk Utility", category: "Storage", description: "macOS disk management", iconKey: "disk", iconDataUrl: null },
];

let sysAppsState = {
  engineInstalled: false,
  engineIncomplete: false,
  engineSource: null,
  provisioned: false,
  runtimeMissingVm: false,
  storagePath: null,
  apps: DEFAULT_SYSTEM_APPS.slice(),
};

let activeModal = null;
let activeModalTrigger = null;
let activeModalReleaseTrap = null;
const modalTokens = new WeakMap();
const modalHideTimers = new WeakMap();
const menuTokens = new WeakMap();
const menuHideTimers = new WeakMap();
let activeGlassSelect = null;

function closeActiveGlassSelect(opts = { restoreFocus: false }) {
  if (activeGlassSelect) {
    activeGlassSelect.close(opts);
  }
}

const $ = (id) => document.getElementById(id);
const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
const isModalOpen = (el) => Boolean(el && (activeModal === el || el.classList.contains("open")));

function normalizeMaterial(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return WINDOW_MATERIALS.some((item) => item.value === normalized) ? normalized : "mica";
}

const ICONS = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  container: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M7 6.5h.01M10 6.5h.01"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 9 0 4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m-1 0v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/></svg>',
};

const SYSAPP_ICONS = {
  safari: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
  finder: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 4v16M8 9.5v1.5M16 9.5v1.5M8.5 14.5c1.1 1.1 2.3 1.5 3.5 1.5s2.4-.4 3.5-1.5"/></svg>',
  appstore: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7.5 7.5 16.5M12 7.5l4.5 9M8.5 14h7"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
  console: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7 9 3 3-3 3M12 15h5"/></svg>',
  disk: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="22" y1="12" x2="2" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/><line x1="6" y1="16" x2="6.01" y2="16"/><line x1="10" y1="16" x2="10.01" y2="16"/></svg>',
  default: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9z"/></svg>',
};

function getSysAppIconSvg(iconKey) {
  return SYSAPP_ICONS[iconKey] || SYSAPP_ICONS.default;
}

function fmtBytes(n) {
  if (!n) return "0 MB";
  const units = ["B", "KB", "MB", "GB"];
  let val = n;
  let u = 0;
  while (val >= 1024 && u < units.length - 1) { val /= 1024; u++; }
  return `${val >= 10 || u === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[u]}`;
}

function fmtRel(ts) {
  if (!ts) return "Not launched yet";
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function badgeHtml(kind, text, icon) {
  return `<span class="badge badge-${kind}">${icon || ""}${text}</span>`;
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanErr(err) {
  const raw = err && err.message ? String(err.message) : String(err || "Unknown error");
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "").trim();
}

function dismissToast(el) {
  if (!el || !el.isConnected || el.dataset.dismissing === "true") return;
  el.dataset.dismissing = "true";
  if (prefersReducedMotion()) {
    el.remove();
    return;
  }
  el.classList.add("toast-leaving");
  setTimeout(() => {
    if (el.isConnected) el.remove();
  }, 185);
}

function toast(message, { undoFn = null, isError = false, durationMs = 4500 } = {}) {
  const host = $("toast-host");
  // Cap active toasts so rapid actions never stack over compact viewports
  const liveToasts = [...host.children].filter((c) => c.dataset.dismissing !== "true");
  while (liveToasts.length >= (undoFn ? 2 : 1)) {
    dismissToast(liveToasts.shift());
  }
  const el = document.createElement("div");
  el.className = isError ? "toast toast-error" : "toast";
  el.setAttribute("role", isError ? "alert" : "status");
  const span = document.createElement("span");
  span.textContent = String(message || "");
  el.appendChild(span);
  if (undoFn) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "undo-btn";
    btn.textContent = "Undo";
    btn.addEventListener("click", async () => {
      dismissToast(el);
      try {
        await undoFn();
      } catch (err) {
        toast(`Undo failed: ${cleanErr(err)}`, { isError: true });
      }
    });
    el.appendChild(btn);
  }
  host.appendChild(el);
  setTimeout(() => dismissToast(el), durationMs);
}

function getFocusableIn(container) {
  return [...container.querySelectorAll(
    'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
  )].filter((el) => !el.hidden && el.offsetParent !== null);
}

function bumpModalToken(overlay) {
  const next = (modalTokens.get(overlay) || 0) + 1;
  modalTokens.set(overlay, next);
  const timer = modalHideTimers.get(overlay);
  if (timer) {
    clearTimeout(timer);
    modalHideTimers.delete(overlay);
  }
  return next;
}

function syncSegmentedThumb(groupEl) {
  if (!groupEl) return;
  let thumb = groupEl.querySelector(":scope > .seg-thumb");
  if (!thumb) {
    thumb = document.createElement("span");
    thumb.className = "seg-thumb";
    thumb.setAttribute("aria-hidden", "true");
    groupEl.prepend(thumb);
  }
  const activeBtn = groupEl.querySelector(".seg-btn.active");
  if (!activeBtn || activeBtn.offsetWidth === 0) {
    thumb.style.opacity = "0";
    return;
  }
  const isFirstSync = groupEl.dataset.hasThumb !== "true";
  if (isFirstSync) thumb.style.transition = "none";
  groupEl.dataset.hasThumb = "true";
  thumb.style.width = `${activeBtn.offsetWidth}px`;
  thumb.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
  thumb.style.opacity = "1";
  if (isFirstSync) {
    void thumb.offsetWidth;
    thumb.style.transition = "";
  }
}

function syncSegmentedThumbsIn(root = document) {
  root.querySelectorAll(".segmented").forEach(syncSegmentedThumb);
}

function openModal(overlay, triggerEl = null) {
  maskWsmPassword();
  closeActiveGlassSelect({ restoreFocus: false });
  if (activeModal && activeModal !== overlay) {
    closeModal(activeModal, { restoreFocus: false });
  }
  const tok = bumpModalToken(overlay);
  if (activeModalReleaseTrap) {
    activeModalReleaseTrap();
    activeModalReleaseTrap = null;
  }
  activeModal = overlay;
  activeModalTrigger = triggerEl || document.activeElement;
  const shell = $("shell");
  if (shell) shell.inert = true;
  overlay.hidden = false;
  overlay.setAttribute("aria-hidden", "false");
  // Force layout flush so the opacity/transform transition starts from closed state.
  void overlay.offsetWidth;
  syncSegmentedThumbsIn(overlay);
  requestAnimationFrame(() => {
    if (modalTokens.get(overlay) !== tok) return;
    overlay.classList.add("open");
    syncSegmentedThumbsIn(overlay);
  });

  const sheet = overlay.querySelector(".inspector-sheet") || overlay;
  const focusables = getFocusableIn(sheet);
  if (focusables.length > 0) {
    focusables[0].focus();
  }

  const onKeyDown = (e) => {
    if (e.key !== "Tab") return;
    const items = getFocusableIn(sheet);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  overlay.addEventListener("keydown", onKeyDown);
  activeModalReleaseTrap = () => overlay.removeEventListener("keydown", onKeyDown);
}

function closeModal(overlay, { restoreFocus = true } = {}) {
  if (!overlay) return;
  const tok = bumpModalToken(overlay);
  overlay.classList.remove("open");
  overlay.setAttribute("aria-hidden", "true");
  if (activeModal === overlay) {
    if (activeModalReleaseTrap) {
      activeModalReleaseTrap();
      activeModalReleaseTrap = null;
    }
    const prevTrigger = activeModalTrigger;
    activeModal = null;
    activeModalTrigger = null;
    const shell = $("shell");
    if (shell) shell.inert = false;
    if (restoreFocus && prevTrigger && typeof prevTrigger.focus === "function" && prevTrigger.isConnected) {
      prevTrigger.focus();
    }
  }
  if (prefersReducedMotion() || overlay.hidden) {
    overlay.hidden = true;
    return;
  }
  const timer = setTimeout(() => {
    modalHideTimers.delete(overlay);
    if (modalTokens.get(overlay) === tok && !overlay.classList.contains("open")) {
      overlay.hidden = true;
    }
  }, 195);
  modalHideTimers.set(overlay, timer);
}

function updateMaterialDescription() {
  const desc = $("material-desc");
  if (!desc) return;
  desc.textContent = supportsNativeGlass
    ? "Choose how CrossMac blends with your Windows 11 desktop backdrop."
    : "Layered surface styling. Native Windows 11 glass effects require Windows 11 22H2 or newer.";
}

function applyWindowMaterial(material) {
  const m = normalizeMaterial(material);
  const meta = WINDOW_MATERIALS.find((item) => item.value === m) || WINDOW_MATERIALS[0];
  document.documentElement.dataset.material = m;
  document.documentElement.dataset.nativeGlass = supportsNativeGlass ? "true" : "false";

  materialSidebarSelect?.setValue(m, { emit: false });
  materialSettingsSelect?.setValue(m, { emit: false });

  document.querySelectorAll("[data-material-label]").forEach((el) => {
    el.textContent = meta.label;
  });
  document.querySelectorAll("[data-material-swatch]").forEach((el) => {
    el.dataset.swatch = m;
  });

  const sidebarTrigger = $("material-trigger-sidebar");
  if (sidebarTrigger) {
    sidebarTrigger.setAttribute("aria-label", `Window surface material: ${meta.label}`);
    sidebarTrigger.title = `Window surface: ${meta.label}`;
  }
  const compactBtn = $("material-compact-btn");
  if (compactBtn) {
    compactBtn.setAttribute("aria-label", `Window surface: ${meta.label}`);
    compactBtn.title = `Window surface: ${meta.label}`;
  }
  const settingsTrigger = $("material-trigger-settings");
  if (settingsTrigger) {
    settingsTrigger.setAttribute("aria-label", `Window surface material: ${meta.label}`);
  }
  syncWelcomeAppearanceUI();
}

function bumpMenuToken(menu) {
  const next = (menuTokens.get(menu) || 0) + 1;
  menuTokens.set(menu, next);
  const timer = menuHideTimers.get(menu);
  if (timer) {
    clearTimeout(timer);
    menuHideTimers.delete(menu);
  }
  return next;
}

function clampPx(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function positionGlassMenu(menu, trigger, { placement = "bottom", align = "left", minMenuWidth = 180 } = {}) {
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 8;
  const gap = 6;

  menu.style.top = "";
  menu.style.bottom = "";
  menu.style.left = "";
  menu.style.maxHeight = "";
  menu.dataset.align = align;

  const isCompactRail = trigger.id === "material-compact-btn";
  const desiredWidth = isCompactRail ? 220 : Math.max(Math.round(rect.width), minMenuWidth);
  const w = Math.min(desiredWidth, Math.max(120, vw - margin * 2));
  menu.style.width = `${w}px`;

  const naturalH = Math.min(menu.scrollHeight || 200, Math.min(280, vh - margin * 2));

  if (isCompactRail) {
    menu.dataset.placement = "right";
    const railRight = trigger.closest(".sidebar")?.getBoundingClientRect().right || rect.right;
    const left = clampPx(Math.max(rect.right, railRight) + margin, margin, Math.max(margin, vw - w - margin));
    const maxH = Math.max(96, Math.min(280, vh - margin * 2));
    menu.style.maxHeight = `${Math.round(maxH)}px`;
    const finalH = Math.min(naturalH, maxH);
    const bottom = clampPx(vh - rect.bottom, margin, Math.max(margin, vh - finalH - margin));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.bottom = `${Math.round(bottom)}px`;
    return;
  }

  const spaceBelow = Math.max(0, vh - rect.bottom - gap - margin);
  const spaceAbove = Math.max(0, rect.top - gap - margin);

  let resolvedPlacement = placement === "top" ? "top" : "bottom";
  if (resolvedPlacement === "bottom" && spaceBelow < naturalH && spaceAbove > spaceBelow) {
    resolvedPlacement = "top";
  } else if (resolvedPlacement === "top" && spaceAbove < naturalH && spaceBelow > spaceAbove) {
    resolvedPlacement = "bottom";
  }

  const availH = resolvedPlacement === "top" ? spaceAbove : spaceBelow;
  const maxH = Math.max(96, Math.min(280, availH));
  menu.dataset.placement = resolvedPlacement;
  menu.style.maxHeight = `${Math.round(maxH)}px`;

  const desiredLeft = align === "right" ? rect.right - w : rect.left;
  const left = clampPx(desiredLeft, margin, Math.max(margin, vw - w - margin));
  menu.style.left = `${Math.round(left)}px`;

  const renderedH = Math.min(naturalH, maxH);
  if (resolvedPlacement === "bottom") {
    const top = clampPx(rect.bottom + gap, margin, Math.max(margin, vh - renderedH - margin));
    menu.style.top = `${Math.round(top)}px`;
  } else {
    const bottom = clampPx(vh - rect.top + gap, margin, Math.max(margin, vh - renderedH - margin));
    menu.style.bottom = `${Math.round(bottom)}px`;
  }
}

function createGlassSelect({
  menuId,
  triggers = [],
  options = [],
  value = "",
  ariaLabel = "Options",
  placement = "bottom",
  align = "left",
  minMenuWidth = 180,
  hasSwatch = false,
  onLabelSync = null,
  onChange = null,
}) {
  const triggerEls = triggers.filter(Boolean);
  const menu = document.createElement("div");
  menu.className = "glass-menu";
  menu.id = menuId;
  menu.setAttribute("role", "listbox");
  menu.tabIndex = -1;
  menu.setAttribute("aria-label", ariaLabel);
  menu.dataset.placement = placement;
  menu.dataset.align = align;
  menu.hidden = true;
  menu.innerHTML = options.map((opt) => `
    <button class="glass-option${opt.sub ? " has-sub" : ""}" type="button" role="option" tabindex="-1" data-value="${escapeHtml(opt.value)}" aria-selected="false">
      ${hasSwatch ? `<span class="material-swatch" data-swatch="${escapeHtml(opt.value)}" aria-hidden="true"></span>` : ""}
      <span class="glass-option-copy">
        <span class="glass-option-title">${escapeHtml(opt.label)}</span>
        ${opt.sub ? `<span class="glass-option-sub">${escapeHtml(opt.sub)}</span>` : ""}
      </span>
      <svg class="glass-option-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
    </button>
  `).join("");
  document.body.appendChild(menu);

  const optionEls = [...menu.querySelectorAll(".glass-option")];
  let currentValue = String(value || options[0]?.value || "");
  let openTrigger = null;

  const getEnabledOptions = () => optionEls.filter((optEl) => optEl.getAttribute("aria-disabled") !== "true");

  function setValue(nextVal, { emit = false } = {}) {
    const matched = options.find((opt) => String(opt.value) === String(nextVal)) || options[0];
    if (!matched) return;
    currentValue = String(matched.value);
    triggerEls.forEach((trig) => {
      trig.value = currentValue;
      trig.dataset.value = currentValue;
      if (typeof onLabelSync === "function") {
        onLabelSync(matched, trig);
      } else {
        const valEl = trig.querySelector(".glass-select-value");
        if (valEl) valEl.textContent = matched.label;
      }
    });
    optionEls.forEach((optEl) => {
      optEl.setAttribute("aria-selected", String(optEl.dataset.value === currentValue));
    });
    if (emit && typeof onChange === "function") {
      onChange(currentValue, matched);
    }
  }

  function setDisabledPredicate(fn) {
    optionEls.forEach((optEl) => {
      const isDisabled = typeof fn === "function" ? Boolean(fn(optEl.dataset.value)) : false;
      if (isDisabled) {
        optEl.setAttribute("aria-disabled", "true");
      } else {
        optEl.removeAttribute("aria-disabled");
      }
    });
  }

  function open(triggerEl = triggerEls[0], { focusTarget = "selected" } = {}) {
    if (!triggerEl || triggerEl.disabled) return;
    if (activeGlassSelect && activeGlassSelect.menu !== menu) {
      activeGlassSelect.close({ restoreFocus: false });
    }
    const tok = bumpMenuToken(menu);
    openTrigger = triggerEl;
    menu.hidden = false;
    positionGlassMenu(menu, triggerEl, { placement, align, minMenuWidth });
    triggerEls.forEach((ctrl) => {
      ctrl.setAttribute("aria-expanded", String(ctrl === triggerEl));
    });
    activeGlassSelect = controller;

    void menu.offsetWidth;
    requestAnimationFrame(() => {
      if (menuTokens.get(menu) !== tok) return;
      menu.classList.add("open");
    });

    const enabled = getEnabledOptions();
    let targetOpt = enabled[0] || optionEls[0];
    if (focusTarget === "last") {
      targetOpt = enabled[enabled.length - 1] || optionEls[optionEls.length - 1];
    } else if (focusTarget === "selected") {
      targetOpt = enabled.find((opt) => opt.getAttribute("aria-selected") === "true") || enabled[0] || optionEls[0];
    }
    if (targetOpt) targetOpt.focus({ preventScroll: true });
  }

  function close({ restoreFocus = false } = {}) {
    const trigger = openTrigger;
    const tok = bumpMenuToken(menu);
    menu.classList.remove("open");
    triggerEls.forEach((ctrl) => {
      ctrl.setAttribute("aria-expanded", "false");
    });
    openTrigger = null;
    if (activeGlassSelect?.menu === menu) {
      activeGlassSelect = null;
    }
    if (restoreFocus && trigger && trigger.isConnected && trigger.offsetParent !== null && !trigger.disabled) {
      trigger.focus();
    }
    if (prefersReducedMotion() || menu.hidden) {
      menu.hidden = true;
      return;
    }
    const timer = setTimeout(() => {
      menuHideTimers.delete(menu);
      if (menuTokens.get(menu) === tok && !menu.classList.contains("open")) {
        menu.hidden = true;
      }
    }, 150);
    menuHideTimers.set(menu, timer);
  }

  function commitOption(optEl) {
    if (!optEl || optEl.getAttribute("aria-disabled") === "true") return;
    const prev = currentValue;
    const val = optEl.dataset.value;
    close({ restoreFocus: true });
    if (val !== prev) {
      setValue(val, { emit: true });
    }
  }

  triggerEls.forEach((trig) => {
    trig.addEventListener("click", () => {
      const isThisOpen = activeGlassSelect?.menu === menu && openTrigger === trig;
      if (isThisOpen) {
        close({ restoreFocus: false });
      } else {
        open(trig, { focusTarget: "selected" });
      }
    });
    trig.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        e.preventDefault();
        open(trig, { focusTarget: "selected" });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        open(trig, { focusTarget: "last" });
      }
    });
  });

  optionEls.forEach((optEl) => {
    optEl.addEventListener("click", () => commitOption(optEl));
  });

  menu.addEventListener("keydown", (e) => {
    const enabled = getEnabledOptions();
    const idx = enabled.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!enabled.length) return;
      enabled[idx < 0 ? 0 : (idx + 1) % enabled.length].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!enabled.length) return;
      enabled[idx < 0 ? enabled.length - 1 : (idx - 1 + enabled.length) % enabled.length].focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      enabled[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      enabled[enabled.length - 1]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const picked = optionEls.includes(document.activeElement) ? document.activeElement : enabled[0];
      commitOption(picked);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close({ restoreFocus: true });
    } else if (e.key === "Tab") {
      close({ restoreFocus: true });
    }
  });

  const controller = {
    menu,
    triggers: triggerEls,
    getValue: () => currentValue,
    setValue,
    setDisabledPredicate,
    open,
    close,
  };

  setValue(currentValue, { emit: false });
  return controller;
}

const materialSidebarSelect = createGlassSelect({
  menuId: "material-menu-sidebar",
  triggers: [$("material-trigger-sidebar"), $("material-compact-btn")],
  options: WINDOW_MATERIALS,
  value: initialAppearance.windowMaterial || "mica",
  ariaLabel: "Window surface material",
  placement: "top",
  align: "left",
  minMenuWidth: 212,
  hasSwatch: true,
  onLabelSync: () => {},
  onChange: (next) => setWindowMaterial(next),
});

const materialSettingsSelect = createGlassSelect({
  menuId: "material-menu-settings",
  triggers: [$("material-trigger-settings")],
  options: WINDOW_MATERIALS,
  value: initialAppearance.windowMaterial || "mica",
  ariaLabel: "Window surface material",
  placement: "bottom",
  align: "right",
  minMenuWidth: 224,
  hasSwatch: true,
  onLabelSync: () => {},
  onChange: (next) => setWindowMaterial(next),
});

const runnerProviderSelect = createGlassSelect({
  menuId: "menu-opt-runner-provider",
  triggers: [$("opt-runner-provider")],
  options: RUNNER_PROVIDER_OPTIONS,
  value: "auto",
  ariaLabel: "Runner backend",
  placement: "bottom",
  align: "left",
  minMenuWidth: 220,
  onChange: async (nextProvider) => {
    try {
      const saved = await saveOptionalRunner({ provider: nextProvider });
      if (saved.enabled) {
        await detectRunnersUI();
        if (saved.provider === "auto" || saved.provider === "wsm") {
          await probeWsmHostUI();
        }
      }
    } catch (err) {
      renderOptionalRunnerSettings();
      toast(`Could not save runner backend: ${cleanErr(err)}`, { isError: true });
    }
  },
});

const wsmCpusSelect = createGlassSelect({
  menuId: "menu-wsm-cpus",
  triggers: [$("wsm-cpus")],
  options: WSM_CPU_OPTIONS,
  value: "4",
  ariaLabel: "vCPUs",
  placement: "bottom",
  align: "left",
  minMenuWidth: 140,
});

const wsmRamSelect = createGlassSelect({
  menuId: "menu-wsm-ram",
  triggers: [$("wsm-ram")],
  options: WSM_RAM_OPTIONS,
  value: "8192",
  ariaLabel: "RAM",
  placement: "bottom",
  align: "left",
  minMenuWidth: 140,
});

const wsmGraphicsSelect = createGlassSelect({
  menuId: "menu-wsm-graphics",
  triggers: [$("wsm-graphics")],
  options: WSM_GRAPHICS_OPTIONS,
  value: "reims-vgpu",
  ariaLabel: "Graphics",
  placement: "bottom",
  align: "left",
  minMenuWidth: 220,
});

const wsmUiScaleSelect = createGlassSelect({
  menuId: "menu-wsm-ui-scale",
  triggers: [$("wsm-ui-scale")],
  options: WSM_SCALE_OPTIONS,
  value: "auto",
  ariaLabel: "UI Scale",
  placement: "bottom",
  align: "left",
  minMenuWidth: 180,
  onChange: async (val) => {
    if (!api || typeof api.setWsmUiScale !== "function") return;
    try {
      await api.setWsmUiScale({ value: val });
      toast(val === "auto" ? "UI scale set to Auto" : `UI scale set to ${val}%`);
    } catch (err) {
      toast(`Could not update UI scale: ${cleanErr(err)}`, { isError: true });
    }
  },
});

async function setWindowMaterial(material) {
  const next = normalizeMaterial(material);
  const prev = normalizeMaterial(settings.windowMaterial);
  applyWindowMaterial(next);
  settings.windowMaterial = next;
  try {
    settings = await api.saveSettings({ windowMaterial: next });
    applyWindowMaterial(settings.windowMaterial);
  } catch (err) {
    settings.windowMaterial = prev;
    applyWindowMaterial(prev);
    toast(`Could not save window surface: ${cleanErr(err)}`, { isError: true });
  }
}

function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  $("theme-dark").setAttribute("aria-pressed", String(t === "dark"));
  $("theme-light").setAttribute("aria-pressed", String(t === "light"));
  const compactIcon = $("theme-compact-icon");
  const compactBtn = $("theme-compact-btn");
  if (compactIcon) {
    compactIcon.innerHTML = t === "light"
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/>';
  }
  if (compactBtn) {
    const label = t === "light" ? "Switch to dark theme" : "Switch to light theme";
    compactBtn.setAttribute("aria-label", label);
    compactBtn.title = label;
  }
  syncWelcomeAppearanceUI();
}

function applySidebarCollapsed(collapsed) {
  const isCollapsed = Boolean(collapsed);
  $("shell").classList.toggle("collapsed", isCollapsed);
  const toggle = $("sidebar-toggle");
  toggle.setAttribute("aria-expanded", String(!isCollapsed));
  const label = isCollapsed ? "Expand sidebar" : "Collapse sidebar";
  toggle.setAttribute("aria-label", label);
  toggle.title = label;
}

function switchView(view) {
  maskWsmPassword();
  closeActiveGlassSelect({ restoreFocus: false });
  currentView = view;
  document.querySelectorAll(".nav-item").forEach((b) => {
    const isActive = b.dataset.view === view;
    b.classList.toggle("active", isActive);
    if (isActive) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  document.querySelectorAll(".view").forEach((s) => {
    s.classList.toggle("active", s.id === `view-${view}`);
  });
  const titles = { bottles: "Bottles", install: "Install App", vm: "MacOS VM", settings: "Settings" };
  $("page-title").textContent = titles[view] || "CrossMac";
  const showSearch = view === "bottles";
  const searchWrap = $("search-wrap");
  if (searchWrap) {
    searchWrap.classList.toggle("is-hidden", !showSearch);
    searchWrap.inert = !showSearch;
    searchWrap.setAttribute("aria-hidden", String(!showSearch));
  }
  if (view === "settings") {
    requestAnimationFrame(() => syncSegmentedThumbsIn($("view-settings")));
    refreshSystemStatus();
    refreshWsmPasswordStatus().catch(() => null);
    refreshAppUpdateState().catch(() => null);
    const cfg = getOptionalRunnerConfig();
    if (cfg.enabled && (cfg.provider === "auto" || cfg.provider === "wsm")) {
      probeWsmHostUI();
    }
  } else if (view === "vm") {
    renderVmQuickApps();
    refreshWsmDaemonUI().catch(() => null);
    requestAnimationFrame(() => syncSegmentedThumbsIn($("view-vm")));
  } else if (view === "bottles") {
    autoSyncWsmAppsIfRunning().catch(() => null);
  }
}

let autoSyncWsmInFlight = false;
let lastAutoSyncWsmAt = 0;

async function autoSyncWsmAppsIfRunning() {
  if (autoSyncWsmInFlight) return;
  if (!sysAppsState?.provisioned || !api?.getWsmDaemonStatus || !api?.syncWsmApps) return;
  if (Date.now() - lastAutoSyncWsmAt < 20000) return;
  autoSyncWsmInFlight = true;
  try {
    const snap = await api.getWsmDaemonStatus().catch(() => null);
    if (!snap?.serviceRunning || !snap?.vm?.guest_connected) return;
    lastAutoSyncWsmAt = Date.now();
    const syncRes = await api.syncWsmApps().catch(() => null);
    if (syncRes && (syncRes.synced > 0 || syncRes.updated > 0 || syncRes.prunedMissing > 0)) {
      await refreshBottles({ silent: true });
      await refreshSystemApps();
    }
  } finally {
    autoSyncWsmInFlight = false;
  }
}

function updateSearchClearVisibility() {
  $("search-clear").hidden = $("search").value.length === 0;
}

function buildBottleMeta(b) {
  const isExternal = b.preferredMode === "external" || b.launchMode === "external-runner";
  const engineBadge = isExternal
    ? badgeHtml("warning", "External Runner", ICONS.container)
    : b.recipeId === "freehand"
      ? badgeHtml("success", "Native Recipe", ICONS.check)
      : badgeHtml(
        "success",
        escapeHtml(b.engine === "java" ? "Java Native" : b.engine === "web" ? "Web Native" : "Native Electron"),
        ICONS.container
      );
  const shortcutBadge = b.shortcuts?.desktop || b.shortcuts?.startMenu
    ? badgeHtml("neutral", "Shortcut ready")
    : "";
  const missingBadge = isExternal && b.options?.missingInGuest
    ? badgeHtml("warning", "Not in macOS", ICONS.warn)
    : "";
  return {
    subText: `v${b.version} · ${fmtBytes(b.diskBytes)} · ${fmtRel(b.lastLaunchedAt)}`,
    tagsHtml: `${engineBadge}${missingBadge}${shortcutBadge}`,
  };
}

function renderBottles() {
  const grid = $("bottles-grid");
  const empty = $("empty-state");
  const summary = $("bottles-summary");
  const noMatch = $("bottles-no-match");
  const q = $("search").value.trim().toLowerCase();

  updateSearchClearVisibility();
  $("nav-count").textContent = String(allBottles.length);

  if (allBottles.length === 0) {
    grid.innerHTML = "";
    summary.hidden = true;
    noMatch.hidden = true;
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  const totalBytes = allBottles.reduce((sum, b) => sum + (b.diskBytes || 0), 0);
  summary.hidden = false;
  $("summary-count").textContent = `${allBottles.length} ${allBottles.length === 1 ? "bottle" : "bottles"}`;
  $("summary-size").textContent = `${fmtBytes(totalBytes)} on disk`;

  const filtered = allBottles.filter((b) =>
    !q || b.name.toLowerCase().includes(q) || (b.bundleId || "").toLowerCase().includes(q)
  );

  if (filtered.length === 0) {
    grid.innerHTML = "";
    $("no-match-text").textContent = `No bottles match "${$("search").value.trim()}".`;
    noMatch.hidden = false;
    return;
  }

  noMatch.hidden = true;
  const existingCards = [...grid.querySelectorAll(".bottle-card")];
  const canPatchInPlace = existingCards.length === filtered.length &&
    existingCards.every((card, idx) => card.dataset.id === filtered[idx].id);

  if (canPatchInPlace) {
    filtered.forEach((b, idx) => {
      const card = existingCards[idx];
      const meta = buildBottleMeta(b);
      const titleEl = card.querySelector(".bottle-title h2");
      if (titleEl && titleEl.textContent !== b.name) {
        titleEl.textContent = b.name;
        titleEl.title = b.name;
      }
      const subEl = card.querySelector(".bottle-sub");
      if (subEl && subEl.textContent !== meta.subText) {
        subEl.textContent = meta.subText;
      }
      const tagsEl = card.querySelector(".bottle-tags");
      if (tagsEl && tagsEl.innerHTML !== meta.tagsHtml) {
        tagsEl.innerHTML = meta.tagsHtml;
      }
    });
    return;
  }

  grid.innerHTML = filtered.map((b) => {
    const safeName = escapeHtml(b.name);
    const initial = escapeHtml((b.name || "M")[0].toUpperCase());
    const iconHtml = b.iconDataUrl
      ? `<img class="bottle-icon" src="${b.iconDataUrl}" alt="" width="48" height="48">`
      : `<div class="bottle-icon-fallback" aria-hidden="true">${initial}</div>`;
    const meta = buildBottleMeta(b);
    const isLaunching = bottleLaunchingIds.has(b.id);
    const launchBody = isLaunching ? "<span>Launching...</span>" : `${ICONS.play}<span>Launch</span>`;
    return `
      <article class="bottle-card" data-id="${escapeHtml(b.id)}">
        <div class="bottle-head">
          ${iconHtml}
          <div class="bottle-title">
            <h2 title="${safeName}">${safeName}</h2>
            <div class="bottle-sub">${escapeHtml(meta.subText)}</div>
          </div>
        </div>
        <div class="bottle-tags">${meta.tagsHtml}</div>
        <div class="bottle-foot">
          <button class="btn btn-primary btn-launch" data-action="launch" type="button" ${isLaunching ? "disabled" : ""} aria-label="Launch ${safeName}">
            ${launchBody}
          </button>
          <button class="icon-btn" data-action="folder" type="button" aria-label="Open ${safeName} folder" title="Open bottle folder">${ICONS.folder}</button>
          <button class="icon-btn" data-action="details" type="button" aria-label="${safeName} details and shortcuts" title="Bottle details and shortcuts">${ICONS.sliders}</button>
          <button class="icon-btn" data-action="remove" type="button" aria-label="Remove ${safeName}" title="Remove bottle">${ICONS.trash}</button>
        </div>
      </article>
    `;
  }).join("");

  grid.querySelectorAll(".bottle-card").forEach((card) => {
    const id = card.dataset.id;
    const img = card.querySelector("img.bottle-icon");
    if (img) {
      img.addEventListener("error", () => {
        const current = allBottles.find((b) => b.id === id);
        const fb = document.createElement("div");
        fb.className = "bottle-icon-fallback";
        fb.setAttribute("aria-hidden", "true");
        fb.textContent = (current?.name || "M")[0].toUpperCase();
        img.replaceWith(fb);
      }, { once: true });
    }

    const cardBottle = allBottles.find((b) => b.id === id);
    const isCardExternal = Boolean(
      cardBottle
      && cardBottle.bundleId
      && (cardBottle.launchMode === "external-runner" || cardBottle.preferredMode === "external")
    );
    if (isCardExternal) {
      let cardDragDepth = 0;
      card.addEventListener("dragenter", (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        cardDragDepth += 1;
        dragDepth = 0;
        $("drag-overlay")?.classList.remove("active");
        $("install-dropzone")?.classList.remove("drag-target");
        $("empty-drop")?.classList.remove("drag-target");
        card.classList.add("drop-open-target");
      });
      card.addEventListener("dragover", (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
      });
      card.addEventListener("dragleave", (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        cardDragDepth = Math.max(0, cardDragDepth - 1);
        if (cardDragDepth === 0) card.classList.remove("drop-open-target");
      });
      card.addEventListener("drop", async (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        cardDragDepth = 0;
        dragDepth = 0;
        card.classList.remove("drop-open-target");
        $("drag-overlay")?.classList.remove("active");
        const droppedPaths = Array.from(e.dataTransfer?.files || [])
          .map((f) => api.pathFor(f))
          .filter(Boolean);
        if (droppedPaths.length === 0) return;
        const pkgPath = droppedPaths.find((p) => isMacPackagePath(p));
        if (pkgPath) {
          await openInspectorForPath(pkgPath);
          return;
        }
        try {
          const res = await api.openFilesInBottle(id, droppedPaths);
          if (res && res.ok === false) {
            toast(cleanErr(res.error || `Could not open files in ${cardBottle.name}.`), { isError: true });
          } else {
            const label = droppedPaths.length === 1
              ? droppedPaths[0].split(/[\\/]/).pop()
              : `${droppedPaths.length} files`;
            toast(`Opened ${label} in ${cardBottle.name}`);
          }
        } catch (err) {
          toast(`Could not open files in ${cardBottle.name}: ${cleanErr(err)}`, { isError: true });
        }
      });
    }

    card.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const bottle = allBottles.find((b) => b.id === id);
        if (!bottle) return;
        const action = btn.dataset.action;
        if (action === "launch") {
          if (bottleLaunchingIds.has(id)) return;
          bottleLaunchingIds.add(id);
          const origHtml = `${ICONS.play}<span>Launch</span>`;
          btn.disabled = true;
          btn.innerHTML = "<span>Launching...</span>";
          try {
            const res = await api.launchBottle(id);
            if (res && res.ok === false) {
              handleBottleLaunchFailure(bottle, res.error || "Launch failed.", btn, res);
            } else {
              toast(res?.mode === "external" ? `Ran ${bottle.name} via ${res.runner || "External Runner"}` : `Launched ${bottle.name}`);
            }
            setTimeout(() => refreshBottles({ silent: true }), 450);
          } catch (err) {
            handleBottleLaunchFailure(bottle, err, btn, null);
          } finally {
            setTimeout(() => {
              bottleLaunchingIds.delete(id);
              const liveBtn = grid.querySelector(`.bottle-card[data-id="${CSS.escape(id)}"] .btn-launch`) || btn;
              if (liveBtn && liveBtn.isConnected) {
                liveBtn.disabled = false;
                liveBtn.innerHTML = origHtml;
              }
            }, 900);
          }
        } else if (action === "folder") {
          try {
            await api.openBottleFolder(id);
          } catch (err) {
            toast(`Could not open folder: ${cleanErr(err)}`, { isError: true });
          }
        } else if (action === "details") {
          openDetails(bottle, btn);
        } else if (action === "remove") {
          await removeBottleWithUndo(bottle);
        }
      });
    });
  });
}

async function refreshBottles({ silent = false } = {}) {
  const loadingEl = $("bottles-loading");
  const errorEl = $("bottles-error");
  if (!silent && allBottles.length === 0) {
    loadingEl.hidden = false;
  }
  errorEl.hidden = true;
  try {
    allBottles = await api.listBottles();
    loadingEl.hidden = true;
    renderBottles();
  } catch (err) {
    loadingEl.hidden = true;
    $("bottles-error-text").textContent = cleanErr(err);
    errorEl.hidden = false;
    $("empty-state").hidden = true;
  }
}

async function removeBottleWithUndo(bottle) {
  try {
    const removed = await api.uninstallBottle(bottle.id);
    await refreshBottles({ silent: true });
    await refreshSystemApps().catch(() => null);
    renderVmQuickApps();
    const vr = removed.vmRemoval;
    const undoFn = async () => {
      await api.restoreBottle(removed.trashId, {
        desktop: removed.hadDesktop,
        startMenu: removed.hadStartMenu,
      });
      await refreshBottles({ silent: true });
      await refreshSystemApps().catch(() => null);
      renderVmQuickApps();
      toast(`Restored ${removed.name}`);
    };
    if (vr?.attempted) {
      if (!vr.ok) {
        toast(`Removed ${removed.name} bottle, but could not remove it from MacOS VM: ${vr.error || "engine unavailable"}`, { isError: true });
      } else if (vr.isSystemApp) {
        toast(`Removed ${removed.name} bottle (built-in macOS app stays available in MacOS VM)`, { undoFn });
      } else if (vr.guestRemoved) {
        toast(`Removed ${removed.name} from Bottles and MacOS VM`);
      } else if (vr.pendingGuestRemoval) {
        toast(`Removed ${removed.name} (will uninstall from MacOS VM next time it starts)`);
      } else {
        toast(`Removed ${removed.name}`);
      }
    } else {
      toast(`Removed ${removed.name}`, { undoFn });
    }
  } catch (err) {
    toast(cleanErr(err), { isError: true });
  }
}

function renderDetailsGridAndMode(bottle) {
  const isExternal = bottle.preferredMode === "external" || bottle.launchMode === "external-runner";
  const supportsNative = bottle.supportsNative !== false && bottle.launchMode !== "external-runner";
  $("det-grid").innerHTML = [
    ["Recipe", bottle.recipeName || bottle.recipeId],
    ["Launch mode", isExternal ? "External Runner" : "Zero-VM Native"],
    ["Disk size", fmtBytes(bottle.diskBytes)],
    ["Install time", bottle.installElapsedMs ? `${(bottle.installElapsedMs / 1000).toFixed(1)} s` : "Not recorded"],
    ["Launches", String(bottle.launchCount || 0)],
    ["Last launched", fmtRel(bottle.lastLaunchedAt)],
  ].map(([k, v]) => `<div class="det-item"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`).join("");

  const runnerEnabled = getOptionalRunnerConfig().enabled;
  $("det-mode-native").disabled = !supportsNative;
  $("det-mode-native").classList.toggle("active", !isExternal);
  $("det-mode-native").setAttribute("aria-pressed", String(!isExternal));
  $("det-mode-external").disabled = !runnerEnabled && !isExternal;
  $("det-mode-external").classList.toggle("active", isExternal);
  $("det-mode-external").setAttribute("aria-pressed", String(isExternal));
  syncSegmentedThumb($("det-mode-native")?.closest(".segmented"));

  const note = $("det-mode-note");
  if (!supportsNative) {
    note.hidden = false;
    note.textContent = "Compiled macOS binary requires External Runner mode.";
  } else if (isExternal && !runnerEnabled) {
    note.hidden = false;
    note.textContent = "Enable Optional macOS-only runner in Settings before launching in External Runner mode.";
  } else if (!runnerEnabled) {
    note.hidden = false;
    note.textContent = "Optional VM / macOS Engine mode is off by default (requires heavy setup and a multi-GB macOS image). Activate it in Settings only if this app needs it.";
  } else {
    note.hidden = true;
    note.textContent = "";
  }
}

function openDetails(bottle, triggerEl = null) {
  currentDetailsBottle = bottle;
  const img = $("det-icon");
  const fb = $("det-icon-fallback");
  if (bottle.iconDataUrl) {
    img.src = bottle.iconDataUrl;
    img.hidden = false;
    fb.hidden = true;
  } else {
    img.hidden = true;
    fb.hidden = false;
    fb.textContent = (bottle.name || "M")[0].toUpperCase();
  }
  $("det-name").textContent = bottle.name;
  $("det-version").textContent = `v${bottle.version}`;
  $("det-meta").textContent = bottle.bundleId;
  renderDetailsGridAndMode(bottle);

  $("det-desktop").checked = Boolean(bottle.shortcuts?.desktop);
  $("det-startmenu").checked = Boolean(bottle.shortcuts?.startMenu);
  openModal($("details-overlay"), triggerEl);
}

function closeDetails() {
  closeModal($("details-overlay"));
  currentDetailsBottle = null;
}

function shouldOfferEngineSetupForBottleFailure(bottle, errMessage, res = null) {
  const msg = String(errMessage || "");
  if (res?.appMissingInGuest === true || /(no longer installed in macos|not installed inside.*macos|add it again)/i.test(msg)) {
    return false;
  }
  const isExternal = bottle && (bottle.preferredMode === "external" || bottle.launchMode === "external-runner");
  const mentionsEngine = /(optional runner|macos engine|provision|mode 2|not installed|not provisioned|not enabled|no optional runner|runtime.*ready)/i.test(msg);
  if (!isExternal && !mentionsEngine) return false;
  const cfg = getOptionalRunnerConfig();
  if (cfg.enabled && (cfg.provider === "custom" || cfg.provider === "wsl-darling")) {
    return false;
  }
  return !cfg.enabled || !sysAppsState.engineInstalled || !sysAppsState.provisioned || mentionsEngine;
}

function handleBottleLaunchFailure(bottle, errMessage, triggerEl = null, res = null) {
  const msg = cleanErr(errMessage || "Launch failed.");
  if (res?.appMissingInGuest === true) {
    toast(`${bottle.name} is not installed in the current macOS VM yet. Drop its .dmg into CrossMac to reinstall it.`, { isError: true });
    return;
  }
  if (shouldOfferEngineSetupForBottleFailure(bottle, msg, res)) {
    if (isModalOpen($("details-overlay"))) {
      closeDetails();
    }
    openSysAppSetupModal({
      kind: "bottle",
      bottle,
      id: bottle.bundleId || bottle.id,
      name: bottle.name,
      iconKey: "console",
      iconDataUrl: bottle.iconDataUrl || null,
    }, triggerEl);
    return;
  }
  toast(`Could not launch ${bottle.name}: ${msg}`, { isError: true });
}

function renderSystemApps() {
  const badge = $("sysapps-badge");
  const sub = $("sysapps-sub");
  const grid = $("sysapps-grid");
  if (!badge || !sub || !grid) return;

  const isReady = Boolean(
    sysAppsState.engineInstalled &&
    sysAppsState.provisioned &&
    !sysAppsState.engineIncomplete &&
    !sysAppsState.runtimeMissingVm
  );
  if (sysAppsState.engineIncomplete) {
    badge.className = "badge badge-warning";
    badge.innerHTML = `${ICONS.warn}Engine repair needed`;
    sub.textContent = "Click any app to repair the built-in macOS engine.";
  } else if (isReady) {
    badge.className = "badge badge-success";
    badge.innerHTML = `${ICONS.check}macOS Engine Ready`;
    sub.textContent = "Click any app to launch directly in CrossMac.";
  } else if (sysAppsState.runtimeMissingVm) {
    badge.className = "badge badge-warning";
    badge.innerHTML = `${ICONS.warn}macOS VM not found`;
    sub.textContent = "Saved config found, but no VM disk exists in storage. Click any app to attach or set up.";
  } else if (sysAppsState.engineInstalled) {
    badge.className = "badge badge-warning";
    badge.innerHTML = `${ICONS.warn}Engine installed · Setup required`;
    sub.textContent = "Click any app to finish macOS setup and launch.";
  } else {
    badge.className = "badge badge-neutral";
    badge.textContent = "Optional macOS Engine · 0 MB until clicked";
    sub.textContent = "Click any app to start guided setup (zero VM until you opt in).";
  }

  const apps = Array.isArray(sysAppsState.apps) && sysAppsState.apps.length > 0
    ? sysAppsState.apps
    : DEFAULT_SYSTEM_APPS;

  const focusedTileId = document.activeElement?.classList?.contains("sysapp-tile")
    ? document.activeElement.dataset.bundleId
    : null;

  grid.innerHTML = apps.map((app) => {
    const safeName = escapeHtml(app.name);
    const isLaunching = sysAppLaunchingIds.has(app.id);
    const subtitle = isLaunching
      ? "Launching..."
      : (app.category || (isReady ? "Click to launch" : "Set up engine"));
    const iconHtml = app.iconDataUrl
      ? `<img class="sysapp-icon-img" src="${escapeHtml(app.iconDataUrl)}" width="36" height="36" alt="">`
      : getSysAppIconSvg(app.iconKey);
    const ariaHint = isReady ? "Click to launch" : "Set up macOS Engine";
    return `
      <button type="button" class="sysapp-tile" data-bundle-id="${escapeHtml(app.id)}" ${isLaunching ? "disabled" : ""} aria-label="${safeName} (${ariaHint})" title="${escapeHtml(app.description || app.name)}">
        <span class="sysapp-icon" aria-hidden="true">${iconHtml}</span>
        <span class="sysapp-body">
          <span class="sysapp-name">${safeName}</span>
          <span class="sysapp-meta">${escapeHtml(subtitle)}</span>
        </span>
      </button>
    `;
  }).join("");

  grid.querySelectorAll(".sysapp-tile").forEach((tile) => {
    const bundleId = tile.dataset.bundleId;
    const app = apps.find((a) => a.id === bundleId);
    if (!app) return;
    const img = tile.querySelector("img.sysapp-icon-img");
    if (img) {
      img.addEventListener("error", () => {
        const iconWrap = tile.querySelector(".sysapp-icon");
        if (iconWrap) iconWrap.innerHTML = getSysAppIconSvg(app.iconKey);
      }, { once: true });
    }
    tile.addEventListener("click", () => handleSysAppTileClick(app, tile));
  });

  if (focusedTileId) {
    const restored = Array.from(grid.querySelectorAll(".sysapp-tile")).find((t) => t.dataset.bundleId === focusedTileId);
    if (restored) restored.focus();
  }
}

async function refreshSystemApps() {
  if (!api || typeof api.getSystemApps !== "function") {
    renderSystemApps();
    return sysAppsState;
  }
  try {
    const res = await api.getSystemApps();
    if (res && typeof res === "object") {
      sysAppsState = {
        engineInstalled: Boolean(res.engineInstalled),
        engineIncomplete: Boolean(res.engineIncomplete),
        engineSource: res.engineSource || null,
        provisioned: Boolean(res.provisioned),
        runtimeMissingVm: Boolean(res.runtimeMissingVm),
        storagePath: res.storagePath || null,
        apps: Array.isArray(res.apps) && res.apps.length > 0 ? res.apps : DEFAULT_SYSTEM_APPS.slice(),
      };
    }
  } catch {
    // Keep existing or default catalog when backend IPC is unavailable
  }
  renderSystemApps();
  renderVmQuickApps();
  syncCoherenceAndVmUI(lastWsmDaemonSnap);
  if (sysAppsState.provisioned) {
    refreshWsmDaemonUI().catch(() => null);
  }
  if (isModalOpen($("sysapp-setup-overlay"))) {
    renderSysAppSetupState();
  }
  return sysAppsState;
}

async function launchSystemAppWithFeedback(app, tileEl = null) {
  if (!app || sysAppLaunchingIds.has(app.id)) return false;
  sysAppLaunchingIds.add(app.id);
  const metaEl = tileEl?.querySelector(".sysapp-meta");
  const prevMeta = metaEl ? metaEl.textContent : null;
  if (tileEl && tileEl.isConnected) {
    tileEl.disabled = true;
    if (metaEl) metaEl.textContent = "Launching...";
  }
  try {
    if (!getOptionalRunnerConfig().enabled) {
      await saveOptionalRunner({ enabled: true }).catch(() => null);
    }
    if (!api || typeof api.launchSystemApp !== "function") {
      throw new Error("Built-in macOS app launcher is not available.");
    }
    const res = await api.launchSystemApp(app.id);
    if (res && res.ok === false) {
      toast(cleanErr(res.error || `Could not launch ${app.name}.`), { isError: true });
      return false;
    }
    toast(`Launched ${app.name}`);
    return true;
  } catch (err) {
    toast(`Could not launch ${app.name}: ${cleanErr(err)}`, { isError: true });
    return false;
  } finally {
    setTimeout(() => {
      sysAppLaunchingIds.delete(app.id);
      if (tileEl && tileEl.isConnected) {
        tileEl.disabled = false;
        if (metaEl && prevMeta !== null) metaEl.textContent = prevMeta;
      }
    }, 900);
  }
}

async function handleSysAppTileClick(app, tileEl) {
  if (
    sysAppsState.engineInstalled &&
    sysAppsState.provisioned &&
    !sysAppsState.engineIncomplete &&
    !sysAppsState.runtimeMissingVm
  ) {
    await launchSystemAppWithFeedback(app, tileEl);
    return;
  }
  openSysAppSetupModal({
    kind: "sysapp",
    id: app.id,
    name: app.name,
    iconKey: app.iconKey,
    iconDataUrl: app.iconDataUrl || null,
  }, tileEl);
}

function stopSetupProvPoll() {
  if (setupProvPollTimer) {
    clearTimeout(setupProvPollTimer);
    setupProvPollTimer = null;
  }
  if (setupProvElapsedTimer) {
    clearInterval(setupProvElapsedTimer);
    setupProvElapsedTimer = null;
  }
}

function formatElapsed(startedAt) {
  if (!startedAt) return "00:00";
  const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function buildProvMetaText(baseText, startedAt) {
  const base = String(baseText || "Provisioning macOS...").trim() || "Provisioning macOS...";
  return `${base} · Elapsed ${formatElapsed(startedAt)} · ${PROV_TYPICAL_NOTE}`;
}

function startWsmProvElapsedTick() {
  if (wsmProvElapsedTimer) clearInterval(wsmProvElapsedTimer);
  wsmProvElapsedTimer = setInterval(() => {
    if (!wsmProvisioningActive || !wsmProvStartedAt) {
      clearInterval(wsmProvElapsedTimer);
      wsmProvElapsedTimer = null;
      return;
    }
    const meta = $("wsm-prov-meta");
    if (meta) meta.textContent = buildProvMetaText(wsmProvLastBaseMeta, wsmProvStartedAt);
  }, 1000);
}

function startSetupProvElapsedTick() {
  if (setupProvElapsedTimer) clearInterval(setupProvElapsedTimer);
  setupProvElapsedTimer = setInterval(() => {
    if (!setupProvisioningActive || !setupProvStartedAt) {
      clearInterval(setupProvElapsedTimer);
      setupProvElapsedTimer = null;
      return;
    }
    const meta = $("setup-prov-meta");
    if (meta) meta.textContent = buildProvMetaText(setupProvLastBaseMeta, setupProvStartedAt);
  }, 1000);
}

function getProvisionBlocker(probe) {
  if (!probe || typeof probe !== "object") return null;
  if (probe.whpxStatus === "fail") {
    return "Turn on Windows Hypervisor Platform (WHPX) above and restart Windows first. Provisioning unlocks automatically once Check PC shows WHPX Ready.";
  }
  if (probe.diskStatus === "fail") {
    return "At least 20 GB of free disk space is required. Free up space or click Choose Storage Folder to pick another drive.";
  }
  if (probe.ramStatus === "fail") {
    return "At least 6 GB of RAM is required to run macOS.";
  }
  return null;
}

function getWhpxGuidance(probe) {
  if (whpxPendingReboot) {
    return {
      title: "Restart Windows to finish WHPX setup",
      desc: WHPX_REBOOT_NOTICE,
      isSuccess: true,
    };
  }
  const reason = probe?.whpxReason || "";
  if (reason === "bios-disabled") {
    return {
      title: "Turn on Windows Hypervisor Platform (required for macOS)",
      desc: "Hardware virtualization (Intel VT-x or AMD-V) is turned off in your BIOS/UEFI. Enable it in BIOS, then turn on Windows Hypervisor Platform below.",
      isSuccess: false,
    };
  }
  if (reason === "arm64") {
    return {
      title: "Turn on Windows Hypervisor Platform (required for macOS)",
      desc: "Turn on Windows Hypervisor Platform below (ARM64 Windows support depends on your build), then restart Windows once.",
      isSuccess: false,
    };
  }
  return {
    title: "Turn on Windows Hypervisor Platform (required for macOS)",
    desc: "macOS apps need Windows Hypervisor Platform turned on. Click the button below, approve the Windows prompt, and restart Windows once.",
    isSuccess: false,
  };
}

function syncWhpxHelpCard(prefix, probe, { statusText = null, statusKind = "" } = {}) {
  const card = $(`${prefix}-whpx-help`);
  const titleEl = $(`${prefix}-whpx-help-title`);
  const descEl = $(`${prefix}-whpx-help-desc`);
  const iconWrap = card?.querySelector(".whpx-help-icon");
  const enableBtn = $(`btn-${prefix}-enable-whpx`);
  const featuresBtn = $(`btn-${prefix}-open-features`);
  const statusEl = $(`${prefix}-whpx-help-status`);
  if (!card || !titleEl || !descEl) return;

  const isReady = probe && (probe.whpxStatus === "ready" || probe.whpxReason === "ready");
  if (isReady && whpxPendingReboot) {
    whpxPendingReboot = false;
  }

  const shouldShow = Boolean(whpxPendingReboot || probe?.whpxActionNeeded);
  card.hidden = !shouldShow;
  if (!shouldShow) return;

  const guidance = getWhpxGuidance(probe);
  card.classList.toggle("is-success", guidance.isSuccess);
  titleEl.textContent = guidance.title;
  descEl.textContent = guidance.desc;
  if (iconWrap) {
    iconWrap.innerHTML = guidance.isSuccess ? ICONS.check : ICONS.warn;
  }
  if (enableBtn) {
    enableBtn.disabled = whpxEnabling;
    enableBtn.textContent = whpxEnabling ? "Enabling WHPX..." : "Enable WHPX (1 click)";
  }
  if (featuresBtn) {
    featuresBtn.disabled = whpxEnabling;
  }
  if (statusEl && statusText !== null) {
    statusEl.hidden = !statusText;
    statusEl.className = "whpx-help-status";
    if (statusKind === "success") statusEl.classList.add("is-success");
    else if (statusKind === "calm") statusEl.classList.add("is-calm");
    statusEl.textContent = statusText;
  }
}

function syncAllWhpxHelpCards(probe = lastWsmHostProbe, statusOpts = undefined) {
  syncWhpxHelpCard("wsm", probe, statusOpts);
  syncWhpxHelpCard("setup", probe, statusOpts);
}

function syncWsmProvisionBlockerUI() {
  const blocker = getProvisionBlocker(lastWsmHostProbe);
  const blockerEl = $("wsm-provision-blocker");
  const blockerText = $("wsm-provision-blocker-text");
  const provBtn = $("btn-wsm-provision");
  const slaChecked = Boolean($("wsm-accept-sla")?.checked);
  if (blockerEl && blockerText) {
    blockerEl.hidden = !blocker;
    blockerText.textContent = blocker || "";
  }
  if (provBtn) {
    provBtn.disabled = wsmProvisioningActive || !slaChecked || Boolean(blocker);
  }
  const storageBtn = $("btn-wsm-storage");
  const attachBtn = $("btn-wsm-open-existing");
  if (storageBtn) storageBtn.disabled = wsmProvisioningActive;
  if (attachBtn) attachBtn.disabled = wsmProvisioningActive;
}

async function handleEnableWhpxClick(sourcePrefix) {
  if (whpxEnabling) return;
  if (!api || typeof api.enableWindowsWhpx !== "function") {
    toast("1-click WHPX setup is unavailable in this build. Use Open Windows Features instead.", { isError: true });
    return;
  }
  whpxEnabling = true;
  syncAllWhpxHelpCards(lastWsmHostProbe, { statusText: "Waiting for Windows prompt and enabling WHPX...", statusKind: "calm" });
  try {
    const res = await api.enableWindowsWhpx();
    if (res && res.canceled) {
      whpxEnabling = false;
      syncAllWhpxHelpCards(lastWsmHostProbe, {
        statusText: "Windows permission prompt was canceled. Click Enable WHPX (1 click) whenever you are ready to try again.",
        statusKind: "calm",
      });
      toast("WHPX setup canceled. You can retry anytime.");
      return;
    }
    if (res && res.ok && res.rebootRequired) {
      whpxEnabling = false;
      whpxPendingReboot = true;
      syncAllWhpxHelpCards(lastWsmHostProbe, {
        statusText: WHPX_REBOOT_NOTICE,
        statusKind: "success",
      });
      toast(WHPX_REBOOT_NOTICE);
      return;
    }
    if (res && res.ok && !res.rebootRequired) {
      whpxEnabling = false;
      whpxPendingReboot = false;
      toast("WHPX is enabled. Re-checking PC...");
      if (sourcePrefix === "setup" || isModalOpen($("sysapp-setup-overlay"))) {
        await runSetupHostProbe();
      }
      await probeWsmHostUI().catch(() => null);
      return;
    }
    whpxEnabling = false;
    const msg = cleanErr(res?.message || "Could not enable Windows Hypervisor Platform automatically.");
    syncAllWhpxHelpCards(lastWsmHostProbe, {
      statusText: `${msg} You can also click Open Windows Features to enable it manually.`,
      statusKind: "calm",
    });
    toast(msg, { isError: true });
  } catch (err) {
    whpxEnabling = false;
    const msg = cleanErr(err);
    syncAllWhpxHelpCards(lastWsmHostProbe, {
      statusText: `${msg} You can also click Open Windows Features to enable it manually.`,
      statusKind: "calm",
    });
    toast(`Could not enable WHPX: ${msg}`, { isError: true });
  }
}

async function handleOpenWindowsFeaturesClick() {
  if (!api || typeof api.openWindowsFeatures !== "function") {
    toast("Could not open Windows Features in this build.", { isError: true });
    return;
  }
  try {
    await api.openWindowsFeatures();
    syncAllWhpxHelpCards(lastWsmHostProbe, {
      statusText: "Check 'Windows Hypervisor Platform', click OK, and restart Windows.",
      statusKind: "calm",
    });
    toast("Opened Windows Features");
  } catch (err) {
    toast(`Could not open Windows Features: ${cleanErr(err)}`, { isError: true });
  }
}

function renderSetupTargetIcon(target) {
  const wrap = $("sysapp-setup-icon");
  if (!wrap) return;
  if (target && target.iconDataUrl) {
    wrap.innerHTML = `<img src="${escapeHtml(target.iconDataUrl)}" width="48" height="48" alt="">`;
    const img = wrap.querySelector("img");
    if (img) {
      img.addEventListener("error", () => {
        wrap.innerHTML = getSysAppIconSvg(target.iconKey);
      }, { once: true });
    }
  } else {
    wrap.innerHTML = getSysAppIconSvg(target?.iconKey);
  }
}

function formatEngineInstallError(rawMsg) {
  const clean = String(rawMsg || "Unknown error").trim().replace(/\.+$/, "");
  const isNonNetwork = /(still in use|antivirus|quarantin|sha-?256|7-zip|missing bin\/|access is denied|eperm|ebusy|eacces)/i.test(clean);
  const isNetwork = !isNonNetwork && /(http|network|connect|timeout|timed out|enotfound|econn|fetch|download|redirect|socket|github|release)/i.test(clean);
  return `Install failed: ${clean}.${isNetwork ? " Please check your connection and retry." : ""}`;
}

function renderSysAppSetupState() {
  const engineIncomplete = Boolean(sysAppsState.engineIncomplete);
  const engineInstalled = Boolean(sysAppsState.engineInstalled) && !engineIncomplete;
  const runtimeMissingVm = Boolean(sysAppsState.runtimeMissingVm);
  const provisioned = Boolean(sysAppsState.provisioned) && !runtimeMissingVm;
  const targetName = setupTarget?.name || "macOS Apps";

  const step2 = $("setup-step-2");
  const step2Num = $("setup-step2-num");
  const step2Badge = $("setup-step2-badge");
  const step2Desc = $("setup-step2-desc");
  const step2Actions = $("setup-step2-actions");
  const installBtn = $("btn-setup-install-engine");

  if (engineInstalled) {
    step2.dataset.stepState = "done";
    step2Num.innerHTML = ICONS.check;
    step2Badge.className = "badge badge-success";
    step2Badge.innerHTML = `${ICONS.check}Ready`;
    step2Desc.textContent = "Built-in macOS Engine installed.";
    step2Actions.hidden = true;
  } else if (engineIncomplete) {
    step2.dataset.stepState = "active";
    step2Num.textContent = "2";
    if (wsmDownloadInProgress) {
      step2Badge.className = "badge badge-neutral";
      step2Badge.textContent = "Repairing...";
    } else {
      step2Badge.className = "badge badge-warning";
      step2Badge.innerHTML = `${ICONS.warn}Repair needed`;
    }
    step2Desc.textContent = "Engine binaries will be repaired automatically when you click below (or repair only here).";
    step2Actions.hidden = false;
    installBtn.className = "btn btn-secondary btn-progress";
    installBtn.disabled = wsmDownloadInProgress || setupProvisioningActive;
    if (!wsmDownloadInProgress) {
      $("setup-dl-fill").style.width = "0%";
      $("setup-dl-label").textContent = "Repair Engine Only (~122 MB)";
    }
  } else {
    step2.dataset.stepState = "active";
    step2Num.textContent = "2";
    step2Badge.className = "badge badge-neutral";
    step2Badge.textContent = wsmDownloadInProgress ? "Installing..." : "Auto-included";
    step2Desc.textContent = "Automatically installed when you start macOS setup below (or install/repair it separately here).";
    step2Actions.hidden = false;
    installBtn.className = "btn btn-secondary btn-progress";
    installBtn.disabled = wsmDownloadInProgress || setupProvisioningActive;
    if (!wsmDownloadInProgress) {
      $("setup-dl-fill").style.width = "0%";
      $("setup-dl-label").textContent = "Install Engine Only (~122 MB)";
    }
  }

  const step3 = $("setup-step-3");
  const step3Num = $("setup-step3-num");
  const step3Badge = $("setup-step3-badge");
  const step3Desc = $("setup-step3-desc");
  const step3Controls = $("setup-step3-controls");
  const slaInput = $("setup-accept-sla");
  const provBtn = $("btn-setup-provision");
  const storageBtn = $("btn-setup-storage");
  const attachBtn = $("btn-setup-attach");
  const launchNowBtn = $("btn-setup-launch-now");
  const blocker = getProvisionBlocker(lastWsmHostProbe);
  const blockerEl = $("setup-step3-blocker");
  const blockerText = $("setup-step3-blocker-text");
  const busy = setupProvisioningActive || wsmDownloadInProgress;

  if (engineInstalled && provisioned) {
    step3.dataset.stepState = "done";
    step3Num.innerHTML = ICONS.check;
    step3Badge.className = "badge badge-success";
    step3Badge.innerHTML = `${ICONS.check}Ready`;
    step3Desc.textContent = `macOS Runtime is ready. You can launch ${targetName} now.`;
    step3Controls.hidden = true;
    if (blockerEl) blockerEl.hidden = true;
    launchNowBtn.hidden = false;
    launchNowBtn.disabled = false;
    launchNowBtn.textContent = `Launch ${targetName}`;
  } else {
    step3.dataset.stepState = "active";
    step3Num.textContent = "3";
    step3Badge.className = busy || !engineInstalled ? "badge badge-neutral" : "badge badge-warning";
    if (wsmDownloadInProgress && !setupProvisioningActive) {
      step3Badge.textContent = "Installing engine...";
    } else if (setupProvisioningActive) {
      step3Badge.className = "badge badge-warning";
      step3Badge.innerHTML = `${ICONS.warn}Provisioning...`;
    } else if (runtimeMissingVm) {
      step3Badge.className = "badge badge-warning";
      step3Badge.innerHTML = `${ICONS.warn}VM not found in storage`;
    } else if (engineInstalled) {
      step3Badge.innerHTML = `${ICONS.warn}Setup required`;
    } else {
      step3Badge.textContent = "Ready to set up";
    }
    step3Desc.textContent = runtimeMissingVm
      ? `Saved config found, but no macOS VM disk was found in ${sysAppsState.storagePath || "configured storage"}. Attach an existing runtime folder or provision macOS below.`
      : PROV_DISCLOSURE_TEXT;
    step3Controls.hidden = false;
    if (blockerEl && blockerText) {
      blockerEl.hidden = !blocker;
      blockerText.textContent = blocker || "";
    }
    slaInput.disabled = busy;
    storageBtn.disabled = busy;
    attachBtn.disabled = busy;
    provBtn.disabled = busy || !slaInput.checked || Boolean(blocker);
    if (wsmDownloadInProgress && !setupProvisioningActive) {
      provBtn.textContent = "Setting up macOS...";
    } else if (setupProvisioningActive) {
      provBtn.textContent = "Provisioning macOS...";
    } else if (engineIncomplete) {
      provBtn.textContent = `Repair & Provision ${targetName}`;
    } else if (!engineInstalled) {
      provBtn.textContent = `Set Up macOS & Launch ${targetName}`;
    } else {
      provBtn.textContent = `Provision macOS & Launch ${targetName}`;
    }
    launchNowBtn.hidden = true;
  }
}

async function checkExistingSetupProvisioning() {
  if (!api || typeof api.getWsmDaemonStatus !== "function") return;
  try {
    const snap = await api.getWsmDaemonStatus();
    const st = snap?.setupProgress?.state;
    if (snap && snap.serviceRunning && st && st !== "idle" && st !== "ready" && st !== "failed") {
      setupProvisioningActive = true;
      renderSysAppSetupState();
      pollSetupProvisioningUI();
    }
  } catch { /* read-only check */ }
}

async function runSetupHostProbe() {
  if (setupProbing) return null;
  setupProbing = true;
  const recheckBtn = $("btn-setup-recheck");
  const grid = $("setup-checks-grid");
  const noteEl = $("setup-step1-note");
  const step1 = $("setup-step-1");
  const step1Num = $("setup-step1-num");
  recheckBtn.disabled = true;
  noteEl.hidden = true;
  grid.innerHTML = [
    renderWsmCheckCard("WHPX", "loading", "Hardware virtualization"),
    renderWsmCheckCard("RAM", "loading", "6 GB min (16 GB for Xcode)"),
    renderWsmCheckCard("Disk", "loading", "~20 GB+ free space"),
    renderWsmCheckCard("Vulkan / GPU", "loading", "Virtual Metal acceleration"),
  ].join("");

  try {
    const res = await api.probeWsmHost();
    lastWsmHostProbe = res;
    grid.innerHTML = [
      renderWsmCheckCard("WHPX", res.whpxStatus, res.whpxDetail, res.whpxRawDetail || ""),
      renderWsmCheckCard("RAM", res.ramStatus, res.ramDetail),
      renderWsmCheckCard("Disk", res.diskStatus, res.diskDetail),
      renderWsmCheckCard("Vulkan / GPU", res.vulkanStatus, res.vulkanDetail),
    ].join("");

    syncAllWhpxHelpCards(res);
    syncWsmProvisionBlockerUI();

    if (res.overallReady) {
      step1.dataset.stepState = "done";
      step1Num.innerHTML = ICONS.check;
      noteEl.hidden = true;
    } else {
      step1.dataset.stepState = "active";
      step1Num.textContent = "1";
      noteEl.hidden = false;
      noteEl.textContent = res.whpxActionNeeded
        ? "Turn on Windows Hypervisor Platform above and restart Windows once before provisioning macOS."
        : "One or more PC requirements above need attention before provisioning macOS.";
    }

    if (api && typeof api.getSystemApps === "function") {
      await refreshSystemApps();
    } else if (res.wsm) {
      sysAppsState.engineInstalled = Boolean(res.wsm.available);
      sysAppsState.engineIncomplete = Boolean(res.wsm.engineIncomplete);
      sysAppsState.provisioned = Boolean(res.wsm.provisioned);
      sysAppsState.runtimeMissingVm = Boolean(res.wsm.runtimeMissingVm);
      sysAppsState.storagePath = res.wsm.storagePath || null;
      renderSystemApps();
      renderSysAppSetupState();
    }

    if (sysAppsState.engineInstalled && !sysAppsState.engineIncomplete && !sysAppsState.provisioned) {
      checkExistingSetupProvisioning();
    }
    return res;
  } catch (err) {
    step1.dataset.stepState = "active";
    step1Num.textContent = "1";
    noteEl.hidden = false;
    noteEl.textContent = `PC check failed: ${cleanErr(err)}`;
    return null;
  } finally {
    setupProbing = false;
    recheckBtn.disabled = false;
  }
}

async function finishSetupAndLaunchTarget() {
  if (setupCompletedAutoLaunch) return;
  setupCompletedAutoLaunch = true;
  setupProvisioningActive = false;

  if (!getOptionalRunnerConfig().enabled) {
    await saveOptionalRunner({ enabled: true }).catch(() => null);
  }
  if (api && typeof api.syncWsmApps === "function") {
    await api.syncWsmApps().catch(() => null);
  }
  await Promise.all([
    refreshBottles({ silent: true }),
    refreshSystemApps(),
    probeWsmHostUI().catch(() => null),
  ]);

  const statusEl = $("setup-step3-status");
  if (statusEl) {
    statusEl.hidden = false;
    statusEl.classList.remove("is-error");
    statusEl.textContent = "macOS Runtime is ready.";
  }
  renderSysAppSetupState();

  const target = setupTarget;
  if (!target) return;
  try {
    if (target.kind === "bottle" && target.bottle) {
      const res = await api.launchBottle(target.bottle.id);
      if (res && res.ok === false) {
        toast(cleanErr(res.error || `Could not launch ${target.name}.`), { isError: true });
      } else {
        toast(`Launched ${target.name}`);
      }
      setTimeout(() => refreshBottles({ silent: true }), 450);
    } else {
      await launchSystemAppWithFeedback(target);
    }
  } catch (err) {
    toast(`Could not launch ${target.name}: ${cleanErr(err)}`, { isError: true });
  }
}

async function pollSetupProvisioningUI() {
  if (setupProvPollTimer) {
    clearTimeout(setupProvPollTimer);
    setupProvPollTimer = null;
  }
  if (!isModalOpen($("sysapp-setup-overlay"))) {
    stopSetupProvPoll();
    return;
  }
  const wrap = $("setup-prov-progress");
  const fill = $("setup-prov-fill");
  const meta = $("setup-prov-meta");
  const statusEl = $("setup-step3-status");
  try {
    const s = await api.getWsmSetupProgress();
    setupProvPollFailures = 0;
    if (!s || !s.state || s.state === "idle") {
      setupProvisioningActive = false;
      setupProvStartedAt = null;
      stopSetupProvPoll();
      fill.classList.remove("is-active");
      renderSysAppSetupState();
      return;
    }
    wrap.hidden = false;
    const pct = Math.min(100, Math.max(0, Math.round(Number(s.percent || 0))));
    fill.style.width = `${Math.max(4, pct)}%`;
    const baseText = [s.title || s.state, s.detail || s.error || ""].filter(Boolean).join(": ");
    if (s.state === "ready") {
      setupProvisioningActive = false;
      setupProvStartedAt = null;
      stopSetupProvPoll();
      fill.classList.remove("is-active");
      meta.textContent = baseText || "macOS runtime is ready.";
      await refreshSystemApps();
      if (sysAppsState.provisioned) {
        toast("macOS runtime is ready");
        await finishSetupAndLaunchTarget();
      } else {
        wrap.hidden = true;
        fill.style.width = "0%";
        renderSysAppSetupState();
      }
      return;
    }
    if (s.state === "failed") {
      setupProvisioningActive = false;
      setupProvStartedAt = null;
      stopSetupProvPoll();
      fill.classList.remove("is-active");
      const msg = s.error || "check runtime logs";
      meta.textContent = `Provisioning failed: ${msg}`;
      statusEl.hidden = false;
      statusEl.classList.add("is-error");
      statusEl.textContent = `Provisioning failed: ${msg}`;
      toast(`macOS provisioning failed: ${msg}`, { isError: true });
      renderSysAppSetupState();
      return;
    }
    if (!setupProvStartedAt) setupProvStartedAt = Date.now();
    setupProvisioningActive = true;
    setupProvLastBaseMeta = baseText || "Provisioning macOS...";
    fill.classList.add("is-active");
    meta.textContent = buildProvMetaText(setupProvLastBaseMeta, setupProvStartedAt);
    startSetupProvElapsedTick();
    renderSysAppSetupState();
    setupProvPollTimer = setTimeout(pollSetupProvisioningUI, 2000);
  } catch (err) {
    setupProvPollFailures += 1;
    if (setupProvPollFailures >= MAX_PROV_POLL_FAILURES) {
      setupProvisioningActive = false;
      setupProvStartedAt = null;
      stopSetupProvPoll();
      fill.classList.remove("is-active");
      const msg = `Lost connection to macOS setup progress after ${MAX_PROV_POLL_FAILURES} attempts (${cleanErr(err)}). Check runtime status and retry.`;
      meta.textContent = msg;
      statusEl.hidden = false;
      statusEl.classList.add("is-error");
      statusEl.textContent = msg;
      toast("Could not read macOS setup progress. Check status and retry.", { isError: true });
      renderSysAppSetupState();
      return;
    }
    if (isModalOpen($("sysapp-setup-overlay"))) {
      setupProvPollTimer = setTimeout(pollSetupProvisioningUI, 2500);
    }
  }
}

function openSysAppSetupModal(target, triggerEl = null) {
  if (isModalOpen($("details-overlay"))) {
    closeDetails();
  }
  if (isModalOpen($("inspector-overlay")) && !installing && !runningOptional) {
    closeInspector();
  }
  stopSetupProvPoll();
  setupTarget = target;
  setupCompletedAutoLaunch = false;
  setupProvisioningActive = false;
  setupProvStartedAt = null;
  setupProvPollFailures = 0;
  setupProvLastBaseMeta = "";

  $("sysapp-setup-title").textContent = `Set up macOS Engine for ${target.name}`;
  $("sysapp-setup-sub").textContent = `One-time setup to run ${target.name} and other compiled macOS apps in CrossMac.`;
  renderSetupTargetIcon(target);

  $("setup-accept-sla").checked = false;
  $("setup-step1-note").hidden = true;
  $("setup-step2-status").hidden = true;
  $("setup-step2-status").classList.remove("is-error");
  $("setup-step3-status").hidden = true;
  $("setup-step3-status").classList.remove("is-error");
  $("setup-prov-progress").hidden = true;
  $("setup-prov-fill").style.width = "0%";
  $("setup-prov-fill").classList.remove("is-active");
  $("setup-prov-meta").textContent = "Starting provisioning...";
  syncAllWhpxHelpCards(lastWsmHostProbe);

  renderSysAppSetupState();
  openModal($("sysapp-setup-overlay"), triggerEl);
  runSetupHostProbe();
}

function closeSysAppSetupModal() {
  stopSetupProvPoll();
  const targetBundleId = setupTarget?.kind === "sysapp" ? setupTarget.id : null;
  const triggerEl = activeModalTrigger;
  const triggerUsable = Boolean(triggerEl && triggerEl.isConnected && !triggerEl.disabled);
  closeModal($("sysapp-setup-overlay"), { restoreFocus: triggerUsable });
  if (!triggerUsable && targetBundleId) {
    const fallbackTile = Array.from($("sysapps-grid")?.querySelectorAll(".sysapp-tile") || [])
      .find((t) => t.dataset.bundleId === targetBundleId);
    if (fallbackTile && !fallbackTile.disabled) fallbackTile.focus();
  }
  setupTarget = null;
}

function getOptionalRunnerConfig() {
  const raw = settings.optionalRunner && typeof settings.optionalRunner === "object"
    ? settings.optionalRunner
    : {};
  return {
    enabled: Boolean(raw.enabled),
    provider: raw.provider || "auto",
    customCommand: typeof raw.customCommand === "string" ? raw.customCommand : "",
  };
}

function renderOptionalRunnerSettings() {
  const cfg = getOptionalRunnerConfig();
  $("opt-runner-enabled").checked = cfg.enabled;
  $("opt-runner-config").hidden = !cfg.enabled;
  runnerProviderSelect.setValue(cfg.provider);
  if (document.activeElement !== $("opt-runner-cmd")) {
    $("opt-runner-cmd").value = cfg.customCommand;
  }
  $("opt-runner-custom-wrap").hidden = cfg.provider !== "custom" && cfg.provider !== "auto";
  const showWsmGuided = cfg.enabled && (cfg.provider === "auto" || cfg.provider === "wsm");
  $("wsm-guided-panel").hidden = !showWsmGuided;
  const badge = $("opt-runner-badge");
  if (cfg.enabled) {
    badge.className = "badge badge-success";
    badge.innerHTML = `${ICONS.check}Enabled`;
  } else {
    badge.className = "badge badge-neutral";
    badge.textContent = "Off by default";
  }
}

function renderWsmCheckCard(label, state, detail, rawTitle = "") {
  const pillLabel = state === "ready" ? "Ready" : state === "warn" ? "Note" : state === "fail" ? "Needs setup" : "Checking...";
  const icon = state === "ready" ? ICONS.check : state === "warn" || state === "fail" ? ICONS.warn : "";
  const titleAttr = rawTitle ? ` title="${escapeHtml(rawTitle)}"` : "";
  return `
    <div class="wsm-check-item" data-state="${escapeHtml(state)}"${titleAttr}>
      <div class="wsm-check-top"><span>${escapeHtml(label)}</span><span class="wsm-pill">${icon}${escapeHtml(pillLabel)}</span></div>
      <div class="wsm-check-detail">${escapeHtml(detail)}</div>
    </div>
  `;
}

async function probeWsmHostUI() {
  if (wsmHostProbing) return null;
  wsmHostProbing = true;
  const checkBtn = $("btn-wsm-check");
  const grid = $("wsm-checks-grid");
  const statusEl = $("wsm-runtime-status");
  const dlBtn = $("btn-wsm-download");
  const dlLabel = $("wsm-dl-label");
  const syncBtn = $("btn-wsm-sync");
  checkBtn.disabled = true;
  try {
    const res = await api.probeWsmHost();
    lastWsmHostProbe = res;
    grid.innerHTML = [
      renderWsmCheckCard("WHPX", res.whpxStatus, res.whpxDetail, res.whpxRawDetail || ""),
      renderWsmCheckCard("RAM", res.ramStatus, res.ramDetail),
      renderWsmCheckCard("Disk", res.diskStatus, res.diskDetail),
      renderWsmCheckCard("Vulkan / GPU", res.vulkanStatus, res.vulkanDetail),
    ].join("");

    syncAllWhpxHelpCards(res);
    if (isModalOpen($("sysapp-setup-overlay"))) {
      renderSysAppSetupState();
    }

    if (res.wsm && res.wsm.engineIncomplete) {
      statusEl.textContent = "Built-in macOS Engine binaries are incomplete. Click Repair Built-in Engine to restore them safely without touching your storage folder.";
      if (!wsmDownloadInProgress) {
        dlBtn.classList.remove("btn-secondary");
        dlBtn.classList.add("btn-primary");
        dlLabel.textContent = "Repair Built-in Engine (~122 MB)";
      }
      $("wsm-provision-panel").hidden = true;
      $("wsm-control-panel").hidden = true;
      syncBtn.disabled = true;
      syncBtn.textContent = "Sync macOS Apps to Bottles";
      syncWsmProvisionBlockerUI();
    } else if (res.wsm && res.wsm.available) {
      const appCount = Number(res.wsm.registeredAppCount || 0);
      const doctorSummary = res.wsm.doctor
        ? `Hardware check: WHPX ${res.wsm.doctor.whpx ? "ok" : "needs setup"}, Vulkan ${res.wsm.doctor.vulkan ? "ok" : "SVGA fallback"}.`
        : "Engine binaries detected.";

      if (!wsmDownloadInProgress) {
        dlBtn.classList.remove("btn-primary");
        dlBtn.classList.add("btn-secondary");
        dlLabel.textContent = "Reinstall / Update Engine";
      }

      if (res.wsm.provisioned && !res.wsm.runtimeMissingVm) {
        statusEl.textContent = `Built-in macOS Engine ready. ${doctorSummary} Registered apps: ${appCount}.`;
        $("wsm-provision-panel").hidden = true;
        $("wsm-control-panel").hidden = false;
        syncBtn.disabled = false;
        syncBtn.textContent = appCount > 0 ? `Sync macOS Apps (${appCount})` : "Sync macOS Apps to Bottles";
        refreshWsmDaemonUI();
      } else if (res.wsm.runtimeMissingVm) {
        statusEl.textContent = `Engine installed, but no macOS VM disk was found in ${res.wsm.storagePath || "configured storage"}. Attach an existing runtime folder or provision macOS below.`;
        $("wsm-provision-panel").hidden = false;
        $("wsm-control-panel").hidden = true;
        syncBtn.disabled = true;
        syncBtn.textContent = "Sync macOS Apps to Bottles";
        syncWsmProvisionBlockerUI();
        checkExistingProvisioningUI();
      } else {
        statusEl.textContent = "Step 1 complete: Built-in macOS Engine is installed. Finish the readiness check and macOS setup below (one-time, ~30 to 60 min).";
        $("wsm-provision-panel").hidden = false;
        $("wsm-control-panel").hidden = true;
        syncBtn.disabled = true;
        syncBtn.textContent = "Sync macOS Apps to Bottles";
        syncWsmProvisionBlockerUI();
        checkExistingProvisioningUI();
      }
    } else {
      statusEl.textContent = res.overallReady
        ? "Install CrossMac's built-in portable macOS engine (~122 MB), then provision macOS directly from Apple (~20 GB, ~30 to 60 min)."
        : "One or more requirements need attention above. Install CrossMac's built-in portable macOS engine (~122 MB) after resolving them.";
      if (!wsmDownloadInProgress) {
        dlBtn.classList.remove("btn-secondary");
        dlBtn.classList.add("btn-primary");
        dlLabel.textContent = "Install Built-in macOS Engine (~122 MB)";
      }
      $("wsm-provision-panel").hidden = true;
      $("wsm-control-panel").hidden = true;
      syncBtn.disabled = true;
      syncBtn.textContent = "Sync macOS Apps to Bottles";
      syncWsmProvisionBlockerUI();
    }
    return res;
  } catch (err) {
    statusEl.textContent = `PC check failed: ${cleanErr(err)}`;
    return null;
  } finally {
    wsmHostProbing = false;
    checkBtn.disabled = false;
  }
}

async function detectRunnersUI() {
  const statusEl = $("opt-runner-status");
  const btn = $("btn-detect-runners");
  btn.disabled = true;
  statusEl.textContent = "Scanning for optional runners...";
  try {
    const det = await api.detectOptionalRunners();
    let wsmStatus = "not downloaded";
    if (det.wsm.engineIncomplete) {
      wsmStatus = "repair needed";
    } else if (det.wsm.runtimeMissingVm) {
      wsmStatus = "VM not found in storage";
    } else if (det.wsm.available) {
      wsmStatus = "ready";
      if (det.wsm.doctor) {
        const checks = [];
        if (det.wsm.doctor.whpx !== null) checks.push(`WHPX ${det.wsm.doctor.whpx ? "ok" : "missing"}`);
        if (det.wsm.doctor.vulkan !== null) checks.push(`Vulkan ${det.wsm.doctor.vulkan ? "ok" : "missing"}`);
        if (checks.length) wsmStatus += ` [${checks.join(", ")}]`;
      }
    }
    const parts = [
      `Custom: ${det.custom.available ? det.custom.detail : "not set"}`,
      `WSL2 / Darling: ${det.wslDarling.available ? "ready" : "not found"}`,
      `Built-in Engine: ${wsmStatus}`,
    ];
    const active = det.resolved ? `Active: ${det.resolved.label}. ` : "No matching runner ready. ";
    statusEl.textContent = active + parts.join(" · ");
    return det;
  } catch (err) {
    statusEl.textContent = `Detection failed: ${cleanErr(err)}`;
    return null;
  } finally {
    btn.disabled = false;
  }
}

function applyInspectorMode(mode, { moveFocus = false } = {}) {
  if (!currentInspection) return;
  const info = currentInspection;
  const isMacOnly = info.compatibility === "macos-only";
  const runnerCfg = getOptionalRunnerConfig();
  inspectorMode = mode === "external" ? "external" : "native";

  // Keep Zero-VM apps clean until the user explicitly activates Mode 2.
  $("insp-mode-bar").hidden = !runnerCfg.enabled && !isMacOnly;
  $("insp-mode-native").disabled = isMacOnly;
  $("insp-mode-native").classList.toggle("active", inspectorMode === "native");
  $("insp-mode-native").setAttribute("aria-pressed", String(inspectorMode === "native"));
  $("insp-mode-external").classList.toggle("active", inspectorMode === "external");
  $("insp-mode-external").setAttribute("aria-pressed", String(inspectorMode === "external"));
  syncSegmentedThumb($("insp-mode-native")?.closest(".segmented"));

  $("insp-config-runner").hidden = true;
  $("insp-config-runner").dataset.openSetup = "";
  $("insp-config-runner").textContent = isMacOnly && !runnerCfg.enabled
    ? "Activate optional VM mode"
    : "Configure optional runner";
  inspectorCompletedRun = null;
  if ($("insp-run-optional")) $("insp-run-optional").dataset.completedAction = "";
  $("insp-run-optional").hidden = true;
  $("insp-install").hidden = true;
  $("insp-choose-other").hidden = true;
  $("insp-cancel").textContent = "Cancel";

  if (inspectorMode === "native") {
    if (isMacOnly) {
      $("insp-options").hidden = true;
      $("insp-config-runner").hidden = false;
      $("insp-choose-other").hidden = false;
      $("insp-cancel").textContent = "Close";
      if (moveFocus) $("insp-choose-other").focus();
    } else {
      $("insp-options").hidden = false;
      $("insp-install").hidden = false;
      $("insp-install").disabled = false;
      $("insp-install-label").textContent = info.estimatedInstallSec
        ? `Install & Launch (~${info.estimatedInstallSec}s)`
        : "Install & Launch";
      if (moveFocus) $("insp-install").focus();
    }
    return;
  }

  if (runnerCfg.enabled && inspectorRunnerDet && inspectorRunnerDet.resolved) {
    $("insp-options").hidden = false;
    $("insp-run-optional").hidden = false;
    $("insp-run-optional").disabled = false;
    $("insp-run-optional").textContent = `Add & Run (${inspectorRunnerDet.resolved.label})`;
    if (isMacOnly) {
      $("insp-choose-other").hidden = false;
      $("insp-cancel").textContent = "Close";
    }
    if (moveFocus) $("insp-run-optional").focus();
  } else {
    $("insp-options").hidden = true;
    $("insp-run-optional").hidden = false;
    $("insp-run-optional").disabled = true;
    $("insp-run-optional").textContent = runnerCfg.enabled ? "No optional runner ready" : "Optional runner is off";
    $("insp-config-runner").hidden = false;
    $("insp-choose-other").hidden = false;
    $("insp-cancel").textContent = "Close";
    if (moveFocus) $("insp-config-runner").focus();
  }
}

async function openInspectorForPath(filePath, triggerEl = null) {
  if (!filePath || installing || runningOptional) return;
  const tok = ++inspectToken;
  if (isModalOpen($("details-overlay"))) {
    closeDetails();
  }
  currentInspection = null;
  inspectorCompletedRun = null;
  inspectorRunnerDet = null;
  $("insp-mode-bar").hidden = true;
  $("insp-name").textContent = "Inspecting package...";
  $("insp-version").textContent = "";
  $("insp-meta").textContent = filePath;
  $("insp-badges").innerHTML = "";
  $("insp-summary").textContent = "Analyzing bundle metadata, icon, and binary architecture...";
  $("insp-details").innerHTML = "";
  $("insp-icon").hidden = true;
  $("insp-icon-fallback").hidden = false;
  $("insp-icon-fallback").textContent = "...";
  $("insp-runner-log").hidden = true;
  $("insp-runner-log").textContent = "";
  $("insp-error").hidden = true;
  $("insp-error").textContent = "";
  $("insp-options").hidden = true;
  $("insp-cancel").disabled = false;
  $("insp-cancel").textContent = "Cancel";
  $("insp-close").disabled = false;
  $("insp-config-runner").hidden = true;
  $("insp-config-runner").dataset.openSetup = "";
  $("insp-choose-other").hidden = true;
  $("insp-run-optional").hidden = true;
  $("insp-run-optional").disabled = false;
  $("insp-run-optional").dataset.completedAction = "";
  $("insp-run-optional").textContent = "Run with optional runner";
  $("insp-install").hidden = false;
  $("insp-install").disabled = true;
  $("insp-fill").style.width = "0%";
  $("insp-install-label").textContent = "Inspecting...";
  $("insp-desktop").checked = settings.createDesktopShortcut !== false;
  $("insp-startmenu").checked = settings.createStartMenuShortcut !== false;

  openModal($("inspector-overlay"), triggerEl);

  try {
    const info = await api.inspectDmg(filePath);
    if (tok !== inspectToken || !isModalOpen($("inspector-overlay"))) return;
    currentInspection = info;
    $("insp-name").textContent = info.appName;
    $("insp-version").textContent = `v${info.version}`;
    $("insp-meta").textContent = `${info.bundleId} · Inspected in ${info.elapsedMs} ms`;

    if (info.iconDataUrl) {
      $("insp-icon").src = info.iconDataUrl;
      $("insp-icon").hidden = false;
      $("insp-icon-fallback").hidden = true;
    } else {
      $("insp-icon-fallback").textContent = (info.appName || "M")[0].toUpperCase();
    }

    const badges = [];
    if (info.compatibility === "native-recipe") {
      badges.push(badgeHtml("success", "Native Recipe", ICONS.check));
    } else if (info.compatibility === "native-instant") {
      badges.push(badgeHtml("success", "Native Instant", ICONS.container));
    } else if (info.compatibility === "native-partial") {
      badges.push(badgeHtml("warning", "Partial Native", ICONS.warn));
    } else {
      badges.push(badgeHtml("warning", "macOS-Only Binary", ICONS.warn));
    }
    if (info.electronVersion) badges.push(badgeHtml("neutral", `Electron ${escapeHtml(info.electronVersion)}`));
    if (info.arch?.length) badges.push(badgeHtml("neutral", escapeHtml(info.arch.join(" / "))));
    $("insp-badges").innerHTML = badges.join("");

    $("insp-summary").textContent = info.summary;
    $("insp-details").innerHTML = (info.details || []).map((d) => `<li>${escapeHtml(d)}</li>`).join("");

    if (getOptionalRunnerConfig().enabled) {
      const det = await api.detectOptionalRunners().catch(() => null);
      if (tok !== inspectToken || !isModalOpen($("inspector-overlay"))) return;
      inspectorRunnerDet = det;
    }
    const defaultMode = info.compatibility === "macos-only" && getOptionalRunnerConfig().enabled
      ? "external"
      : "native";
    applyInspectorMode(defaultMode, { moveFocus: true });
  } catch (err) {
    if (tok !== inspectToken || !isModalOpen($("inspector-overlay"))) return;
    $("insp-mode-bar").hidden = true;
    $("insp-name").textContent = "Could not inspect package";
    $("insp-summary").textContent = "";
    $("insp-icon-fallback").textContent = "!";
    $("insp-error").hidden = false;
    $("insp-error").textContent = cleanErr(err);
    $("insp-install").hidden = true;
    $("insp-choose-other").hidden = false;
    $("insp-choose-other").focus();
  }
}

async function cancelActiveOptionalRunner() {
  if (!runningOptional || cancelingOptional) return;
  cancelingOptional = true;
  const tok = optionalRunToken;
  const cancelBtn = $("insp-cancel");
  if (cancelBtn) {
    cancelBtn.disabled = true;
    cancelBtn.textContent = "Canceling...";
  }
  const finishAsCanceled = () => {
    if (optionalRunToken !== tok || !runningOptional) return;
    optionalRunToken += 1;
    runningOptional = false;
    cancelingOptional = false;
    $("insp-error").hidden = false;
    $("insp-error").textContent = "Canceled.";
    if (cancelBtn) {
      cancelBtn.disabled = false;
      cancelBtn.textContent = "Cancel";
    }
    $("insp-close").disabled = false;
    const runBtn = $("insp-run-optional");
    if (runBtn) {
      runBtn.disabled = false;
      if (runBtn.dataset.idleLabel) runBtn.textContent = runBtn.dataset.idleLabel;
    }
  };
  try {
    const res = api && typeof api.cancelOptionalRunner === "function"
      ? await api.cancelOptionalRunner()
      : { ok: true, canceled: false };
    if (optionalRunToken !== tok || !runningOptional) return;
    if (!res || res.canceled === false) {
      finishAsCanceled();
    }
  } catch {
    finishAsCanceled();
  }
}

function closeInspector() {
  if (installing) return;
  if (runningOptional) {
    cancelActiveOptionalRunner();
    return;
  }
  inspectToken += 1;
  inspectorCompletedRun = null;
  if ($("insp-run-optional")) $("insp-run-optional").dataset.completedAction = "";
  closeModal($("inspector-overlay"));
  currentInspection = null;
}

function updateInstallCaps(st) {
  $("cap-electron").textContent = `Electron ${st.electronVersion}`;
  $("cap-7z").textContent = `7-Zip: ${st.sevenZipPath ? "Bundled" : "Missing"}`;
  $("cap-python").textContent = `Python: ${st.pythonPath ? "Detected" : "Optional"}`;
  $("cap-java").textContent = `Java: ${st.javaPath ? "Detected" : "Optional"}`;
}

async function refreshSystemStatus() {
  const errEl = $("settings-error");
  errEl.hidden = true;
  try {
    const st = await api.getSystemStatus();
    $("storage-path").textContent = `${st.home}\\bottles`;
    $("storage-size").textContent = fmtBytes(st.totalBytes);

    const pill = $("runtime-pill");
    if (st.sevenZipPath) {
      pill.dataset.status = "ready";
      $("runtime-label").textContent = `Electron ${st.electronVersion} · Ready`;
    } else {
      pill.dataset.status = "warn";
      $("runtime-label").textContent = "7-Zip engine missing";
    }

    const eBadge = $("electron-badge");
    eBadge.className = "badge badge-success";
    eBadge.innerHTML = `${ICONS.check}Electron ${escapeHtml(st.electronVersion)}`;

    $("runtime-details").textContent = [
      `7-Zip: ${st.sevenZipPath ? "Bundled" : "Missing"}`,
      `Python: ${st.pythonPath ? "Detected" : "Optional"}`,
      `Java: ${st.javaPath ? "Detected" : "Optional"}`,
    ].join(" · ");

    const isCrossMac = Boolean(st.dmgAssociation.isCrossMac);
    $("assoc-crossmac").classList.toggle("active", isCrossMac);
    $("assoc-crossmac").setAttribute("aria-pressed", String(isCrossMac));
    $("assoc-default").classList.toggle("active", !isCrossMac);
    $("assoc-default").setAttribute("aria-pressed", String(!isCrossMac));
    syncSegmentedThumb($("assoc-crossmac")?.closest(".segmented"));

    if (typeof st.supportsNativeGlass === "boolean") {
      supportsNativeGlass = st.supportsNativeGlass;
      document.documentElement.dataset.nativeGlass = supportsNativeGlass ? "true" : "false";
      updateMaterialDescription();
    }

    updateInstallCaps(st);
  } catch (err) {
    $("settings-error-text").textContent = cleanErr(err);
    errEl.hidden = false;
    $("runtime-pill").dataset.status = "warn";
    $("runtime-label").textContent = "Status unavailable";
  }
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});

$("sidebar-toggle").addEventListener("click", async () => {
  closeActiveGlassSelect({ restoreFocus: false });
  const next = !$("shell").classList.contains("collapsed");
  applySidebarCollapsed(next);
  try {
    settings = await api.saveSettings({ sidebarCollapsed: next });
  } catch (err) {
    toast(`Could not save sidebar preference: ${cleanErr(err)}`, { isError: true });
  }
});

const setTheme = async (theme) => {
  const next = theme === "light" ? "light" : "dark";
  const prev = settings.theme === "light" ? "light" : "dark";
  applyTheme(next);
  settings.theme = next;
  try {
    settings = await api.saveSettings({ theme: next });
    applyTheme(settings.theme);
  } catch (err) {
    settings.theme = prev;
    applyTheme(prev);
    toast(`Could not save theme: ${cleanErr(err)}`, { isError: true });
  }
};
$("theme-dark").addEventListener("click", () => setTheme("dark"));
$("theme-light").addEventListener("click", () => setTheme("light"));
$("theme-compact-btn").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  setTheme(next);
});

document.addEventListener("pointerdown", (e) => {
  if (!activeGlassSelect) return;
  const { menu, triggers } = activeGlassSelect;
  if (menu.contains(e.target)) return;
  if (triggers.some((ctrl) => ctrl.contains(e.target))) return;
  const lbl = e.target?.closest?.("label[for]");
  if (lbl && triggers.some((ctrl) => ctrl.id && ctrl.id === lbl.htmlFor)) return;
  closeActiveGlassSelect({ restoreFocus: false });
});

window.addEventListener("resize", () => {
  closeActiveGlassSelect({ restoreFocus: false });
  syncSegmentedThumbsIn(document);
});

document.querySelectorAll(".view").forEach((viewEl) => {
  viewEl.addEventListener("scroll", () => {
    closeActiveGlassSelect({ restoreFocus: false });
  }, { passive: true });
});

$("search").addEventListener("input", renderBottles);
const clearSearch = () => {
  $("search").value = "";
  renderBottles();
  $("search").focus();
};
$("search-clear").addEventListener("click", clearSearch);
$("btn-clear-search").addEventListener("click", clearSearch);

$("btn-bottles-retry").addEventListener("click", () => refreshBottles());
$("btn-settings-retry").addEventListener("click", () => refreshSystemStatus());

const pickAndInspect = async (triggerEl) => {
  try {
    const filePath = await api.pickDmg();
    if (filePath) await openInspectorForPath(filePath, triggerEl);
  } catch (err) {
    toast(`Could not open file picker: ${cleanErr(err)}`, { isError: true });
  }
};
$("btn-install-top").addEventListener("click", (e) => pickAndInspect(e.currentTarget));
$("btn-empty-pick").addEventListener("click", (e) => pickAndInspect(e.currentTarget));
$("btn-install-pick").addEventListener("click", (e) => pickAndInspect(e.currentTarget));
$("insp-choose-other").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  try {
    const filePath = await api.pickDmg();
    if (filePath) await openInspectorForPath(filePath, btn);
  } catch (err) {
    toast(`Could not open file picker: ${cleanErr(err)}`, { isError: true });
  }
});

$("insp-close").addEventListener("click", closeInspector);
$("insp-cancel").addEventListener("click", closeInspector);
$("inspector-overlay").addEventListener("click", (e) => {
  if (e.target === $("inspector-overlay")) closeInspector();
});

$("insp-install").addEventListener("click", async () => {
  if (!currentInspection || installing) return;
  installing = true;
  $("insp-error").hidden = true;
  $("insp-install").disabled = true;
  $("insp-cancel").disabled = true;
  $("insp-close").disabled = true;
  $("insp-fill").style.width = "6%";
  $("insp-install-label").textContent = "Installing 6%...";

  try {
    const installed = await api.installDmg(currentInspection.sourcePath, {
      desktopShortcut: $("insp-desktop").checked,
      startMenuShortcut: $("insp-startmenu").checked,
    });
    $("insp-fill").style.width = "100%";
    $("insp-install-label").textContent = "Launching...";
    await refreshBottles({ silent: true });
    switchView("bottles");
    await api.launchBottle(installed.id);
    installing = false;
    $("insp-cancel").disabled = false;
    $("insp-close").disabled = false;
    closeInspector();
    toast(`${installed.name} installed in ${(installed.installElapsedMs / 1000).toFixed(1)}s and launched`);
  } catch (err) {
    installing = false;
    $("insp-cancel").disabled = false;
    $("insp-close").disabled = false;
    $("insp-install").disabled = false;
    $("insp-fill").style.width = "0%";
    $("insp-install-label").textContent = "Retry Install";
    $("insp-error").hidden = false;
    $("insp-error").textContent = cleanErr(err);
  }
});

$("det-close").addEventListener("click", closeDetails);
$("details-overlay").addEventListener("click", (e) => {
  if (e.target === $("details-overlay")) closeDetails();
});
$("det-folder").addEventListener("click", async () => {
  if (!currentDetailsBottle) return;
  try {
    await api.openBottleFolder(currentDetailsBottle.id);
  } catch (err) {
    toast(`Could not open folder: ${cleanErr(err)}`, { isError: true });
  }
});
$("det-launch").addEventListener("click", async (e) => {
  if (!currentDetailsBottle) return;
  const b = currentDetailsBottle;
  const triggerEl = e.currentTarget;
  try {
    const res = await api.launchBottle(b.id);
    if (res && res.ok === false) {
      handleBottleLaunchFailure(b, res.error || "Launch failed.", triggerEl, res);
    } else {
      toast(res?.mode === "external" ? `Ran ${b.name} via ${res.runner || "External Runner"}` : `Launched ${b.name}`);
      closeDetails();
    }
    setTimeout(() => refreshBottles({ silent: true }), 450);
  } catch (err) {
    handleBottleLaunchFailure(b, err, triggerEl, null);
  }
});

const switchDetailsMode = async (mode) => {
  if (!currentDetailsBottle) return;
  try {
    currentDetailsBottle = await api.setBottleMode(currentDetailsBottle.id, mode);
    renderDetailsGridAndMode(currentDetailsBottle);
    await refreshBottles({ silent: true });
    toast(`Switched ${currentDetailsBottle.name} to ${mode === "external" ? "External Runner" : "Zero-VM Native"}`);
  } catch (err) {
    toast(cleanErr(err), { isError: true });
  }
};
$("det-mode-native").addEventListener("click", () => switchDetailsMode("native"));
$("det-mode-external").addEventListener("click", () => switchDetailsMode("external"));

$("insp-mode-native").addEventListener("click", () => applyInspectorMode("native"));
$("insp-mode-external").addEventListener("click", async () => {
  if (getOptionalRunnerConfig().enabled && !inspectorRunnerDet) {
    inspectorRunnerDet = await api.detectOptionalRunners().catch(() => null);
  }
  applyInspectorMode("external");
});
$("det-remove").addEventListener("click", async () => {
  if (!currentDetailsBottle) return;
  const b = currentDetailsBottle;
  closeDetails();
  await removeBottleWithUndo(b);
});

let updatingDetShortcuts = false;
const updateDetShortcuts = async (changedInput) => {
  if (!currentDetailsBottle || updatingDetShortcuts) return;
  updatingDetShortcuts = true;
  const bottleId = currentDetailsBottle.id;
  const desktopInput = $("det-desktop");
  const startMenuInput = $("det-startmenu");
  const prevState = {
    desktop: Boolean(currentDetailsBottle.shortcuts?.desktop),
    startMenu: Boolean(currentDetailsBottle.shortcuts?.startMenu),
  };
  desktopInput.disabled = true;
  startMenuInput.disabled = true;
  try {
    const updated = await api.toggleShortcuts(bottleId, {
      desktop: desktopInput.checked,
      startMenu: startMenuInput.checked,
    });
    if (currentDetailsBottle && currentDetailsBottle.id === bottleId) {
      currentDetailsBottle = updated;
    }
    await refreshBottles({ silent: true });
  } catch (err) {
    desktopInput.checked = prevState.desktop;
    startMenuInput.checked = prevState.startMenu;
    toast(`Could not update shortcuts: ${cleanErr(err)}`, { isError: true });
    if (changedInput) changedInput.focus();
  } finally {
    updatingDetShortcuts = false;
    desktopInput.disabled = false;
    startMenuInput.disabled = false;
  }
};
$("det-desktop").addEventListener("change", (e) => updateDetShortcuts(e.currentTarget));
$("det-startmenu").addEventListener("change", (e) => updateDetShortcuts(e.currentTarget));

$("btn-open-root").addEventListener("click", async () => {
  try {
    await api.openBottlesRoot();
  } catch (err) {
    toast(`Could not open bottles folder: ${cleanErr(err)}`, { isError: true });
  }
});

$("assoc-crossmac").addEventListener("click", async () => {
  try {
    await api.setDmgAssociation("crossmac");
    await refreshSystemStatus();
    toast(".dmg files now open with CrossMac");
  } catch (err) {
    toast(`Could not update file association: ${cleanErr(err)}`, { isError: true });
  }
});
$("assoc-default").addEventListener("click", async () => {
  try {
    await api.setDmgAssociation("default");
    await refreshSystemStatus();
    toast(".dmg association reset to Windows default");
  } catch (err) {
    toast(`Could not update file association: ${cleanErr(err)}`, { isError: true });
  }
});

$("opt-desktop").addEventListener("change", async (e) => {
  const input = e.currentTarget;
  try {
    settings = await api.saveSettings({ createDesktopShortcut: input.checked });
  } catch (err) {
    input.checked = !input.checked;
    toast(`Could not save setting: ${cleanErr(err)}`, { isError: true });
  }
});
$("opt-startmenu").addEventListener("change", async (e) => {
  const input = e.currentTarget;
  try {
    settings = await api.saveSettings({ createStartMenuShortcut: input.checked });
  } catch (err) {
    input.checked = !input.checked;
    toast(`Could not save setting: ${cleanErr(err)}`, { isError: true });
  }
});

const saveOptionalRunner = async (patch) => {
  const next = { ...getOptionalRunnerConfig(), ...(patch || {}) };
  settings = await api.saveSettings({ optionalRunner: next });
  renderOptionalRunnerSettings();
  return settings.optionalRunner;
};

$("opt-runner-enabled").addEventListener("change", async (e) => {
  const input = e.currentTarget;
  try {
    const saved = await saveOptionalRunner({ enabled: input.checked });
    if (saved.enabled) {
      await detectRunnersUI();
      if (saved.provider === "auto" || saved.provider === "wsm") {
        await probeWsmHostUI();
      }
    }
    toast(saved.enabled ? "Optional runner enabled" : "Optional runner disabled");
  } catch (err) {
    input.checked = !input.checked;
    toast(`Could not save optional runner setting: ${cleanErr(err)}`, { isError: true });
  }
});

let cmdSaveTimer = null;
$("opt-runner-cmd").addEventListener("input", (e) => {
  const val = e.currentTarget.value;
  clearTimeout(cmdSaveTimer);
  cmdSaveTimer = setTimeout(async () => {
    try {
      await saveOptionalRunner({ customCommand: val });
    } catch (err) {
      toast(`Could not save custom command: ${cleanErr(err)}`, { isError: true });
    }
  }, 220);
});
$("opt-runner-cmd").addEventListener("change", async (e) => {
  clearTimeout(cmdSaveTimer);
  try {
    await saveOptionalRunner({ customCommand: e.currentTarget.value });
    if (getOptionalRunnerConfig().enabled) await detectRunnersUI();
  } catch (err) {
    toast(`Could not save custom command: ${cleanErr(err)}`, { isError: true });
  }
});

$("btn-detect-runners").addEventListener("click", () => detectRunnersUI());

$("btn-wsm-check").addEventListener("click", () => probeWsmHostUI());
$("btn-wsm-enable-whpx").addEventListener("click", () => handleEnableWhpxClick("wsm"));
$("btn-wsm-open-features").addEventListener("click", () => handleOpenWindowsFeaturesClick());

let wsmProvPollTimer = null;

function stopWsmProvPoll() {
  if (wsmProvPollTimer) {
    clearTimeout(wsmProvPollTimer);
    wsmProvPollTimer = null;
  }
  if (wsmProvElapsedTimer) {
    clearInterval(wsmProvElapsedTimer);
    wsmProvElapsedTimer = null;
  }
}

async function pollWsmProvisioningUI() {
  if (wsmProvPollTimer) {
    clearTimeout(wsmProvPollTimer);
    wsmProvPollTimer = null;
  }
  const wrap = $("wsm-prov-progress");
  const fill = $("wsm-prov-fill");
  const meta = $("wsm-prov-meta");
  try {
    const s = await api.getWsmSetupProgress();
    wsmProvPollFailures = 0;
    if (!s || !s.state || s.state === "idle") {
      wsmProvisioningActive = false;
      wsmProvStartedAt = null;
      stopWsmProvPoll();
      fill.classList.remove("is-active");
      syncWsmProvisionBlockerUI();
      return;
    }
    wrap.hidden = false;
    const pct = Math.min(100, Math.max(0, Math.round(Number(s.percent || 0))));
    fill.style.width = `${Math.max(4, pct)}%`;
    const baseText = [s.title || s.state, s.detail || s.error || ""].filter(Boolean).join(": ");
    if (s.state === "ready") {
      wsmProvisioningActive = false;
      wsmProvStartedAt = null;
      stopWsmProvPoll();
      fill.classList.remove("is-active");
      meta.textContent = baseText || "macOS runtime is ready.";
      const hostRes = await probeWsmHostUI();
      await refreshSystemApps();
      if (hostRes?.wsm?.provisioned || sysAppsState.provisioned) {
        toast("macOS runtime is ready");
      } else {
        wrap.hidden = true;
        fill.style.width = "0%";
        syncWsmProvisionBlockerUI();
      }
      return;
    }
    if (s.state === "failed") {
      wsmProvisioningActive = false;
      wsmProvStartedAt = null;
      stopWsmProvPoll();
      fill.classList.remove("is-active");
      meta.textContent = `Provisioning failed: ${s.error || "check runtime logs"}`;
      toast(`macOS provisioning failed: ${s.error || "check runtime logs"}`, { isError: true });
      syncWsmProvisionBlockerUI();
      return;
    }
    if (!wsmProvStartedAt) wsmProvStartedAt = Date.now();
    wsmProvisioningActive = true;
    wsmProvLastBaseMeta = baseText || "Provisioning macOS...";
    fill.classList.add("is-active");
    meta.textContent = buildProvMetaText(wsmProvLastBaseMeta, wsmProvStartedAt);
    startWsmProvElapsedTick();
    syncWsmProvisionBlockerUI();
    wsmProvPollTimer = setTimeout(pollWsmProvisioningUI, 2000);
  } catch (err) {
    wsmProvPollFailures += 1;
    if (wsmProvPollFailures >= MAX_PROV_POLL_FAILURES) {
      wsmProvisioningActive = false;
      wsmProvStartedAt = null;
      stopWsmProvPoll();
      fill.classList.remove("is-active");
      meta.textContent = `Lost connection to macOS setup progress after ${MAX_PROV_POLL_FAILURES} attempts (${cleanErr(err)}). Check runtime status and retry.`;
      toast("Could not read macOS setup progress. Check status and retry.", { isError: true });
      syncWsmProvisionBlockerUI();
      return;
    }
    wsmProvPollTimer = setTimeout(pollWsmProvisioningUI, 2500);
  }
}

async function checkExistingProvisioningUI() {
  try {
    const snap = await api.getWsmDaemonStatus();
    const st = snap?.setupProgress?.state;
    if (snap && snap.serviceRunning && st && st !== "idle" && st !== "ready" && st !== "failed") {
      wsmProvisioningActive = true;
      if (!wsmProvStartedAt) wsmProvStartedAt = Date.now();
      pollWsmProvisioningUI();
    }
  } catch { /* read-only check */ }
}

window.addEventListener("beforeunload", () => {
  stopWsmProvPoll();
  stopSetupProvPoll();
});

$("wsm-accept-sla").addEventListener("change", () => {
  syncWsmProvisionBlockerUI();
});

$("btn-wsm-provision").addEventListener("click", async () => {
  const blocker = getProvisionBlocker(lastWsmHostProbe);
  if (!$("wsm-accept-sla").checked || blocker || wsmProvisioningActive) {
    syncWsmProvisionBlockerUI();
    return;
  }
  wsmProvisioningActive = true;
  wsmProvPollFailures = 0;
  wsmProvStartedAt = Date.now();
  wsmProvLastBaseMeta = "Starting macOS provisioning...";
  syncWsmProvisionBlockerUI();
  $("wsm-prov-progress").hidden = false;
  $("wsm-prov-fill").style.width = "4%";
  $("wsm-prov-fill").classList.add("is-active");
  $("wsm-prov-meta").textContent = buildProvMetaText(wsmProvLastBaseMeta, wsmProvStartedAt);
  startWsmProvElapsedTick();
  try {
    await api.beginWsmProvisioning({ licenseAccepted: true });
    toast("macOS provisioning started");
    pollWsmProvisioningUI();
  } catch (err) {
    wsmProvisioningActive = false;
    wsmProvStartedAt = null;
    stopWsmProvPoll();
    $("wsm-prov-fill").classList.remove("is-active");
    syncWsmProvisionBlockerUI();
    $("wsm-prov-meta").textContent = `Could not start provisioning: ${cleanErr(err)}`;
    toast(`Provisioning failed: ${cleanErr(err)}`, { isError: true });
  }
});

$("btn-wsm-storage").addEventListener("click", async () => {
  const btn = $("btn-wsm-storage");
  btn.disabled = true;
  try {
    const res = await api.chooseWsmSetupStorage();
    if (res && res.ok) {
      toast("Updated macOS runtime storage folder");
      await probeWsmHostUI();
      await refreshSystemApps();
    } else if (res && res.error) {
      toast(res.error, { isError: true });
    }
  } catch (err) {
    toast(`Could not change storage folder: ${cleanErr(err)}`, { isError: true });
  } finally {
    btn.disabled = false;
  }
});

$("btn-wsm-open-existing").addEventListener("click", async () => {
  const btn = $("btn-wsm-open-existing");
  btn.disabled = true;
  try {
    const res = await api.openExistingWsmRuntime();
    if (res && res.ok) {
      toast("Attached existing macOS runtime");
      await probeWsmHostUI();
      await refreshSystemApps();
    } else if (res && res.error) {
      toast(res.error, { isError: true });
    }
  } catch (err) {
    toast(`Could not attach runtime: ${cleanErr(err)}`, { isError: true });
  } finally {
    btn.disabled = false;
  }
});

$("btn-wsm-download").addEventListener("click", async () => {
  if (wsmDownloadInProgress) return;
  wsmDownloadInProgress = true;
  const dlBtn = $("btn-wsm-download");
  const dlFill = $("wsm-dl-fill");
  const dlLabel = $("wsm-dl-label");
  const actionStatus = $("wsm-action-status");
  const origLabel = dlLabel.textContent;
  dlBtn.disabled = true;
  dlFill.style.width = "4%";
  dlLabel.textContent = "Contacting GitHub Releases...";
  actionStatus.hidden = false;
  actionStatus.textContent = "Fetching built-in portable macOS engine...";
  try {
    const res = await api.installBuiltInMacOsEngine();
    dlFill.style.width = "100%";
    dlLabel.textContent = res.verifiedSha256 ? `Engine v${res.version} Ready` : `Installed Engine v${res.version}`;
    actionStatus.textContent = `Installed built-in macOS engine v${res.version} inside CrossMac.`;
    toast(`Installed built-in macOS engine v${res.version}`);
    await detectRunnersUI();
    await probeWsmHostUI();
    await refreshSystemApps();
  } catch (err) {
    dlFill.style.width = "0%";
    dlLabel.textContent = origLabel;
    const msg = cleanErr(err);
    actionStatus.textContent = formatEngineInstallError(msg);
    toast(`Engine install failed: ${msg}`, { isError: true });
  } finally {
    wsmDownloadInProgress = false;
    dlBtn.disabled = false;
  }
});

function formatEngineUpdateDetail(snap) {
  if (snap && snap.engineVersion && snap.expectedEngineVersion && snap.engineVersion === snap.expectedEngineVersion) {
    return "A background engine from another install folder is running (v" + snap.engineVersion + "). Restart the engine to switch to this copy.";
  }
  const base = "An older background engine is still running. Restart the engine to activate one-drag Finder copy and two-way file copy-paste.";
  if (snap && snap.engineVersion) {
    const expected = snap.expectedEngineVersion ? `, bundled v${snap.expectedEngineVersion}` : "";
    return `${base} Running v${snap.engineVersion}${expected}.`;
  }
  return base;
}

function applyWsmDaemonSnapshot(snap) {
  const showBanner = Boolean(snap?.serviceRunning && snap?.engineOutdated);
  const detailText = formatEngineUpdateDetail(snap);
  for (const [bannerId, detailId] of [
    ["vm-engine-update-banner", "vm-engine-update-detail"],
    ["wsm-engine-update-banner", "wsm-engine-update-detail"],
  ]) {
    const banner = $(bannerId);
    const detail = $(detailId);
    if (banner) banner.hidden = !showBanner;
    if (detail) detail.textContent = detailText;
  }
}

async function restartMacOsEngine() {
  if (engineRestarting) return;
  if (!api || typeof api.restartWsmEngine !== "function") {
    toast("Engine restart is unavailable in this build.", { isError: true });
    return;
  }
  engineRestarting = true;
  const btns = [$("btn-vm-restart-engine"), $("btn-wsm-restart-engine")].filter(Boolean);
  for (const btn of btns) {
    btn.disabled = true;
    btn.textContent = "Restarting engine...";
  }
  try {
    const res = await api.restartWsmEngine();
    await refreshWsmDaemonUI();
    if (res && res.ok === false) {
      toast(`Could not restart engine: ${cleanErr(res.error || "Unknown error")}`, { isError: true });
    } else {
      const ver = res?.engineVersion || res?.expectedEngineVersion || "";
      const verSuffix = ver ? ` (v${ver})` : "";
      toast(`macOS engine restarted${verSuffix}. Start macOS or launch an app to use one-drag Finder copy.`);
    }
  } catch (err) {
    toast(`Could not restart engine: ${cleanErr(err)}`, { isError: true });
    await refreshWsmDaemonUI().catch(() => null);
  } finally {
    engineRestarting = false;
    for (const btn of btns) {
      btn.disabled = false;
      btn.textContent = "Restart Engine Now";
    }
  }
}

function syncWsmPasswordUI() {
  const available = Boolean(wsmPasswordStatus?.available);
  const revealed = revealedWsmPassword !== null;
  for (const boxId of ["vm-password-box", "wsm-password-box"]) {
    const box = $(boxId);
    if (box) box.hidden = !available;
  }
  for (const valId of ["vm-password-val", "wsm-password-val"]) {
    const valEl = $(valId);
    if (!valEl) continue;
    valEl.textContent = revealed ? revealedWsmPassword : PASSWORD_MASK;
    valEl.dataset.revealed = String(revealed);
  }
  for (const btnId of ["btn-vm-password-toggle", "btn-wsm-password-toggle"]) {
    const btn = $(btnId);
    if (!btn) continue;
    btn.disabled = !available || wsmPasswordRevealing || wsmPasswordSaving;
    btn.textContent = wsmPasswordRevealing ? "Checking..." : (revealed ? "Hide" : "Show");
    btn.setAttribute("aria-pressed", String(revealed));
  }
  for (const btnId of ["btn-vm-password-copy", "btn-wsm-password-copy"]) {
    const btn = $(btnId);
    if (btn) btn.disabled = !available || wsmPasswordCopying || wsmPasswordSaving;
  }
  for (const btnId of ["btn-vm-password-change", "btn-wsm-password-change"]) {
    const btn = $(btnId);
    if (btn) btn.disabled = !available || wsmPasswordSaving;
  }
}

function maskWsmPassword() {
  wsmPasswordRevealToken += 1;
  if (wsmPasswordMaskTimer) {
    clearTimeout(wsmPasswordMaskTimer);
    wsmPasswordMaskTimer = null;
  }
  revealedWsmPassword = null;
  syncWsmPasswordUI();
}

async function refreshWsmPasswordStatus() {
  if (!api || typeof api.getWsmPasswordStatus !== "function") {
    wsmPasswordStatus = { available: false, pending: false, username: "wsm" };
    maskWsmPassword();
    return wsmPasswordStatus;
  }
  try {
    const st = await api.getWsmPasswordStatus();
    wsmPasswordStatus = {
      available: Boolean(st?.available),
      pending: Boolean(st?.pending),
      username: String(st?.username || "wsm"),
    };
    if (!wsmPasswordStatus.available) {
      maskWsmPassword();
    } else {
      syncWsmPasswordUI();
    }
    return wsmPasswordStatus;
  } catch {
    wsmPasswordStatus = { available: false, pending: false, username: "wsm" };
    maskWsmPassword();
    return wsmPasswordStatus;
  }
}

async function toggleRevealWsmPassword() {
  if (!api || typeof api.revealWsmPassword !== "function" || wsmPasswordRevealing) return;
  if (revealedWsmPassword !== null) {
    maskWsmPassword();
    return;
  }
  const tok = ++wsmPasswordRevealToken;
  wsmPasswordRevealing = true;
  syncWsmPasswordUI();
  try {
    const res = await api.revealWsmPassword();
    if (tok !== wsmPasswordRevealToken || !res || typeof res.password !== "string") return;
    revealedWsmPassword = res.password;
    if (wsmPasswordMaskTimer) clearTimeout(wsmPasswordMaskTimer);
    wsmPasswordMaskTimer = setTimeout(() => {
      wsmPasswordMaskTimer = null;
      maskWsmPassword();
    }, PASSWORD_AUTO_MASK_MS);
  } catch (err) {
    if (tok !== wsmPasswordRevealToken) return;
    toast(cleanErr(err), { isError: true });
  } finally {
    wsmPasswordRevealing = false;
    syncWsmPasswordUI();
  }
}

async function copyWsmPasswordAction() {
  if (!api || typeof api.copyWsmPassword !== "function" || wsmPasswordCopying) return;
  wsmPasswordCopying = true;
  syncWsmPasswordUI();
  try {
    await api.copyWsmPassword();
    toast("Copied macOS password for user wsm. Paste with Ctrl+V in macOS.");
  } catch (err) {
    toast(cleanErr(err), { isError: true });
  } finally {
    wsmPasswordCopying = false;
    syncWsmPasswordUI();
  }
}

function validatePasswordModalInput(newPassword, confirmPassword) {
  if (newPassword.length < 8 || newPassword.length > 128) {
    return "Use 8 to 128 characters.";
  }
  for (let i = 0; i < newPassword.length; i++) {
    const code = newPassword.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return "Use standard printable ASCII characters without line breaks.";
    }
  }
  if (newPassword !== confirmPassword) {
    return "Passwords do not match.";
  }
  return "";
}

function clearPasswordModalInputs() {
  const newInput = $("password-new-input");
  const confirmInput = $("password-confirm-input");
  const errEl = $("password-modal-error");
  if (newInput) newInput.value = "";
  if (confirmInput) confirmInput.value = "";
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = "";
  }
}

function setPasswordModalBusy(busy) {
  wsmPasswordSaving = Boolean(busy);
  const newInput = $("password-new-input");
  const confirmInput = $("password-confirm-input");
  const cancelBtn = $("btn-password-cancel");
  const closeBtn = $("btn-password-close");
  const saveBtn = $("btn-password-save");
  if (newInput) newInput.disabled = wsmPasswordSaving;
  if (confirmInput) confirmInput.disabled = wsmPasswordSaving;
  if (cancelBtn) cancelBtn.disabled = wsmPasswordSaving;
  if (closeBtn) closeBtn.disabled = wsmPasswordSaving;
  if (saveBtn) {
    saveBtn.disabled = wsmPasswordSaving;
    saveBtn.textContent = wsmPasswordSaving ? "Saving password..." : "Save Password";
  }
  syncWsmPasswordUI();
}

function openPasswordModal(triggerEl = null) {
  maskWsmPassword();
  clearPasswordModalInputs();
  setPasswordModalBusy(false);
  openModal($("password-overlay"), triggerEl);
  requestAnimationFrame(() => {
    $("password-new-input")?.focus();
  });
}

function closePasswordModal() {
  if (wsmPasswordSaving) return;
  clearPasswordModalInputs();
  closeModal($("password-overlay"));
}

async function submitPasswordChange(e) {
  e.preventDefault();
  if (wsmPasswordSaving) return;
  const newInput = $("password-new-input");
  const confirmInput = $("password-confirm-input");
  const errEl = $("password-modal-error");
  const pw = newInput ? newInput.value : "";
  const confirm = confirmInput ? confirmInput.value : "";
  const validationErr = validatePasswordModalInput(pw, confirm);
  if (validationErr) {
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = validationErr;
    }
    return;
  }
  if (!api || typeof api.changeWsmPassword !== "function") {
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = "Password update is unavailable in this build.";
    }
    return;
  }
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = "";
  }
  setPasswordModalBusy(true);
  try {
    await api.changeWsmPassword(pw);
    maskWsmPassword();
    clearPasswordModalInputs();
    setPasswordModalBusy(false);
    await refreshWsmPasswordStatus();
    closeModal($("password-overlay"));
    toast("macOS administrator password updated for user wsm.");
  } catch (err) {
    setPasswordModalBusy(false);
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = cleanErr(err);
    }
  }
}

async function refreshWsmDaemonUI() {
  const badge = $("wsm-vm-badge");
  const note = $("wsm-ctrl-note");
  const startBtn = $("btn-wsm-start");
  const sleepBtn = $("btn-wsm-sleep");
  const stopBtn = $("btn-wsm-stop");
  const applyBtn = $("btn-wsm-apply");
  const dmToggle = $("wsm-desktop-mode");
  refreshWsmPasswordStatus().catch(() => null);
  try {
    const snap = await api.getWsmDaemonStatus();
    lastWsmDaemonSnap = snap;
    applyWsmDaemonSnapshot(snap);
    if (!snap || !snap.serviceRunning) {
      badge.className = "badge badge-neutral";
      badge.textContent = "Service idle";
      note.textContent = "macOS runtime service is idle (zero background RAM). Click Start VM or launch a macOS app to wake it.";
      startBtn.disabled = false;
      sleepBtn.disabled = true;
      stopBtn.disabled = true;
      applyBtn.disabled = true;
      wsmCpusSelect.setDisabledPredicate(null);
      wsmRamSelect.setDisabledPredicate(null);
      syncCoherenceAndVmUI(snap);
      return snap;
    }

    const st = String(snap.vm?.state || "stopped").toLowerCase();
    if (st === "running" || st === "ready" || st === "waiting_for_guest") {
      badge.className = "badge badge-success";
      badge.innerHTML = `${ICONS.check}${escapeHtml(st === "waiting_for_guest" ? "Booting" : "Running")}`;
      sleepBtn.disabled = false;
      stopBtn.disabled = false;
      startBtn.disabled = true;
    } else if (st === "paused" || st === "sleeping") {
      badge.className = "badge badge-warning";
      badge.innerHTML = `${ICONS.warn}Paused`;
      startBtn.disabled = false;
      sleepBtn.disabled = true;
      stopBtn.disabled = false;
    } else {
      badge.className = "badge badge-neutral";
      badge.textContent = st === "stopped" ? "Stopped" : st;
      startBtn.disabled = false;
      sleepBtn.disabled = true;
      stopBtn.disabled = true;
    }

    const winCount = Number(snap.vm?.open_windows || 0);
    const ramMb = Number(snap.vm?.working_set_mb || 0);
    note.textContent = ramMb > 0
      ? `macOS runtime active (${ramMb} MB host RAM, ${winCount} open window${winCount === 1 ? "" : "s"}).`
      : "macOS runtime active. Resource and graphics changes apply at next VM start.";
    applyBtn.disabled = false;

    if (snap.desktopMode && typeof snap.desktopMode.enabled === "boolean") {
      dmToggle.checked = snap.desktopMode.enabled;
    }
    if (snap.resources) {
      const maxCpus = Number(snap.resources.max_cpus || 16);
      const maxMib = Number(snap.resources.max_mib || 32768);
      wsmCpusSelect.setDisabledPredicate((val) => Number(val) > maxCpus);
      wsmRamSelect.setDisabledPredicate((val) => Number(val) > maxMib);
      if (snap.resources.cpus) wsmCpusSelect.setValue(String(snap.resources.cpus));
      if (snap.resources.memory_mib) wsmRamSelect.setValue(String(snap.resources.memory_mib));
    }
    if (snap.graphics?.mode) {
      wsmGraphicsSelect.setValue(snap.graphics.mode);
    }
    if (snap.uiScale?.setting && typeof wsmUiScaleSelect.setValue === "function") {
      wsmUiScaleSelect.setValue(String(snap.uiScale.setting));
    }
    syncCoherenceAndVmUI(snap);
    return snap;
  } catch (err) {
    badge.className = "badge badge-neutral";
    badge.textContent = "Service idle";
    note.textContent = `Could not query macOS runtime service: ${cleanErr(err)}`;
    syncCoherenceAndVmUI(null);
    return null;
  }
}

function syncCoherenceAndVmUI(snap) {
  applyWsmDaemonSnapshot(snap);
  const provisioned = Boolean(sysAppsState?.provisioned && !sysAppsState?.engineIncomplete && !sysAppsState?.runtimeMissingVm);
  const serviceRunning = Boolean(snap?.serviceRunning);
  const st = String(snap?.vm?.state || "stopped").toLowerCase();
  const isRunning = serviceRunning && (st === "running" || st === "ready" || st === "waiting_for_guest");
  const isPaused = serviceRunning && (st === "paused" || st === "sleeping");
  const desktopMode = Boolean(snap?.desktopMode?.enabled);
  const shareEnabled = snap?.share ? Boolean(snap.share.enabled) : true;
  const autoStartEnabled = Boolean(snap?.autoStart?.enabled);

  const navPill = $("nav-vm-status");
  if (navPill) {
    if (!provisioned) {
      navPill.textContent = "Off";
      navPill.dataset.state = "off";
    } else if (isRunning) {
      navPill.textContent = "Live";
      navPill.dataset.state = "ready";
    } else if (isPaused) {
      navPill.textContent = "Paused";
      navPill.dataset.state = "paused";
    } else {
      navPill.textContent = "Idle";
      navPill.dataset.state = "idle";
    }
  }

  const quickbar = $("coherence-quickbar");
  if (quickbar) {
    quickbar.hidden = !provisioned;
  }

  const updateSegPair = (cohId, deskId) => {
    const coh = $(cohId);
    const desk = $(deskId);
    if (!coh || !desk) return;
    coh.classList.toggle("active", !desktopMode);
    coh.setAttribute("aria-pressed", String(!desktopMode));
    desk.classList.toggle("active", desktopMode);
    desk.setAttribute("aria-pressed", String(desktopMode));
    syncSegmentedThumb(coh.closest(".segmented"));
  };
  updateSegPair("btn-qb-coherence", "btn-qb-desktop");
  updateSegPair("btn-vm-coherence", "btn-vm-desktop");

  const qbPower = $("btn-qb-power");
  if (qbPower) {
    qbPower.textContent = isRunning ? "Pause 0% CPU" : (isPaused ? "Resume VM" : "Start VM");
    qbPower.disabled = !provisioned;
  }

  const vmBadge = $("vm-view-badge");
  const vmMeta = $("vm-view-meta");
  const vmSetupBtn = $("btn-vm-setup");
  const vmStart = $("btn-vm-start");
  const vmPause = $("btn-vm-pause");
  const vmStop = $("btn-vm-stop");
  const vmOpenDesk = $("btn-vm-open-desktop");
  const vmCoh = $("btn-vm-coherence");
  const vmDesk = $("btn-vm-desktop");
  const vmShare = $("vm-share-drives");
  const vmRevealFinder = $("btn-vm-reveal-finder");
  const vmKeepInTray = $("vm-keep-in-tray");
  const wsmShare = $("wsm-share-drives");
  const wsmAuto = $("wsm-auto-start");

  if (vmSetupBtn) vmSetupBtn.hidden = provisioned;
  if (vmStart) vmStart.disabled = !provisioned || isRunning;
  if (vmPause) vmPause.disabled = !provisioned || !isRunning;
  if (vmStop) vmStop.disabled = !provisioned || (!isRunning && !isPaused);
  if (vmOpenDesk) vmOpenDesk.disabled = !provisioned;
  if (vmCoh) vmCoh.disabled = !provisioned;
  if (vmDesk) vmDesk.disabled = !provisioned;
  if (vmShare) {
    vmShare.disabled = !provisioned;
    vmShare.checked = shareEnabled;
  }
  if (vmRevealFinder) vmRevealFinder.disabled = !provisioned || !shareEnabled;
  if (vmKeepInTray) vmKeepInTray.checked = Boolean(settings.keepInTrayOnClose);
  if (wsmShare) wsmShare.checked = shareEnabled;
  if (wsmAuto) wsmAuto.checked = autoStartEnabled;

  if (vmBadge && vmMeta) {
    if (!provisioned) {
      vmBadge.className = "badge badge-neutral";
      vmBadge.textContent = "Not set up";
      vmMeta.textContent = "Optional Mode 2 is off until you opt in. Click Set up macOS Engine to run Swift, AppKit, and Metal apps with Coherence windows and ~/Windows drive sharing.";
    } else if (isRunning) {
      vmBadge.className = "badge badge-success";
      vmBadge.innerHTML = `${ICONS.check}${desktopMode ? "Running (Mac Desktop)" : "Running (Coherence)"}`;
      const ramMb = Number(snap?.vm?.working_set_mb || 0);
      const winCount = Number(snap?.vm?.open_windows || 0);
      vmMeta.textContent = ramMb > 0
        ? `macOS ready (${ramMb} MB host RAM, ${winCount} open window${winCount === 1 ? "" : "s"}). Windows drives ${shareEnabled ? "shared at ~/Windows" : "not shared"}.`
        : "macOS ready. Switch between Coherence separate windows and Mac Desktop anytime.";
    } else if (isPaused) {
      vmBadge.className = "badge badge-warning";
      vmBadge.innerHTML = `${ICONS.warn}Paused (0% CPU)`;
      vmMeta.textContent = "macOS is frozen at 0% CPU. Click Start / Resume (or Ctrl+Shift+P) to wake it in seconds.";
    } else {
      vmBadge.className = "badge badge-neutral";
      vmBadge.textContent = "Idle";
      vmMeta.textContent = "macOS runtime is idle (0 MB background RAM). Click Start / Resume or launch any Mac app to wake it.";
    }
  }
}

function renderVmQuickApps() {
  const grid = $("vm-apps-grid");
  if (!grid) return;
  const seen = new Set();
  const items = [];

  for (const app of (Array.isArray(sysAppsState?.apps) && sysAppsState.apps.length > 0 ? sysAppsState.apps : DEFAULT_SYSTEM_APPS)) {
    const id = String(app.id || "").trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    items.push({ kind: "sysapp", id, name: app.name, subtitle: app.category || "Built-in", iconKey: app.iconKey, iconDataUrl: app.iconDataUrl || null, raw: app });
  }
  for (const b of allBottles) {
    if (b.launchMode !== "external-runner" && b.preferredMode !== "external") continue;
    if (b.options?.missingInGuest) continue;
    const id = String(b.bundleId || b.id || "").trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    items.push({ kind: "bottle", id, name: b.name, subtitle: `v${b.version || "1.0"} · Mode 2`, iconKey: "console", iconDataUrl: b.iconDataUrl || null, raw: b });
  }

  grid.innerHTML = items.map((item) => {
    const safeName = escapeHtml(item.name);
    const iconHtml = item.iconDataUrl
      ? `<img class="sysapp-icon-img" src="${escapeHtml(item.iconDataUrl)}" width="36" height="36" alt="">`
      : getSysAppIconSvg(item.iconKey);
    return `
      <button type="button" class="sysapp-tile" data-vm-kind="${item.kind}" data-vm-id="${escapeHtml(item.id)}" aria-label="Launch ${safeName}">
        <span class="sysapp-icon" aria-hidden="true">${iconHtml}</span>
        <span class="sysapp-body">
          <span class="sysapp-name">${safeName}</span>
          <span class="sysapp-meta">${escapeHtml(item.subtitle)}</span>
        </span>
      </button>
    `;
  }).join("");

  grid.querySelectorAll(".sysapp-tile").forEach((tile) => {
    tile.addEventListener("click", async () => {
      const kind = tile.dataset.vmKind;
      const id = tile.dataset.vmId;
      const item = items.find((x) => x.kind === kind && x.id === id);
      if (!item) return;
      if (item.kind === "sysapp") {
        await handleSysAppTileClick(item.raw, tile);
      } else {
        try {
          const res = await api.launchBottle(item.raw.id);
          if (res && res.ok === false) handleBottleLaunchFailure(item.raw, res.error || "Launch failed.", tile, res);
          else toast(`Ran ${item.name} via macOS Engine`);
        } catch (err) {
          handleBottleLaunchFailure(item.raw, err, tile, null);
        }
      }
    });
  });
}

async function setCoherenceDesktopMode(enabled) {
  if (!sysAppsState?.provisioned) return;
  try {
    await api.setWsmDesktopMode({ enabled: Boolean(enabled) });
    if ($("wsm-desktop-mode")) $("wsm-desktop-mode").checked = Boolean(enabled);
    toast(enabled ? "Switched to Mac Desktop Mode" : "Switched to Coherence Mode (separate windows)");
  } catch (err) {
    toast(`Could not switch window mode: ${cleanErr(err)}`, { isError: true });
  } finally {
    await refreshWsmDaemonUI();
  }
}

async function runVmPowerAction(action) {
  if (!sysAppsState?.provisioned) return;
  try {
    await api.runWsmVmAction(action);
    toast(action === "sleep" ? "macOS VM paused (0% CPU)" : action === "stop" ? "macOS VM stopped" : "macOS VM started");
  } catch (err) {
    toast(`Could not ${action} VM: ${cleanErr(err)}`, { isError: true });
  } finally {
    await refreshWsmDaemonUI();
  }
}

async function setWindowsDriveShare(enabled) {
  try {
    await api.setWsmShare({ enabled: Boolean(enabled) });
    toast(enabled ? "Windows drives shared at ~/Windows" : "Windows drive sharing paused");
  } catch (err) {
    toast(`Could not update drive sharing: ${cleanErr(err)}`, { isError: true });
  } finally {
    await refreshWsmDaemonUI();
  }
}

async function openSharedFolderAction() {
  if (!api || typeof api.openSharedFolder !== "function") return;
  try {
    const res = await api.openSharedFolder();
    if (res?.guestPath) {
      toast(`Opened shared folder (${res.guestPath} inside macOS)`);
    }
  } catch (err) {
    toast(`Could not open shared folder: ${cleanErr(err)}`, { isError: true });
  }
}

$("btn-wsm-start").addEventListener("click", async () => {
  const btn = $("btn-wsm-start");
  btn.disabled = true;
  try {
    await api.runWsmVmAction("start");
    toast("macOS VM started");
  } catch (err) {
    toast(`Could not start VM: ${cleanErr(err)}`, { isError: true });
  } finally {
    await refreshWsmDaemonUI();
  }
});

$("btn-wsm-sleep").addEventListener("click", async () => {
  const btn = $("btn-wsm-sleep");
  btn.disabled = true;
  try {
    await api.runWsmVmAction("sleep");
    toast("macOS VM paused");
  } catch (err) {
    toast(`Could not pause VM: ${cleanErr(err)}`, { isError: true });
  } finally {
    await refreshWsmDaemonUI();
  }
});

$("btn-wsm-stop").addEventListener("click", async () => {
  const btn = $("btn-wsm-stop");
  btn.disabled = true;
  try {
    await api.runWsmVmAction("stop");
    toast("macOS VM stopped");
  } catch (err) {
    toast(`Could not stop VM: ${cleanErr(err)}`, { isError: true });
  } finally {
    await refreshWsmDaemonUI();
  }
});

$("btn-wsm-desktop-open").addEventListener("click", async () => {
  const btn = $("btn-wsm-desktop-open");
  btn.disabled = true;
  try {
    await api.setWsmDesktopMode({ open: true });
    toast("Opened Mac Desktop");
  } catch (err) {
    toast(`Could not open Mac Desktop: ${cleanErr(err)}`, { isError: true });
  } finally {
    btn.disabled = false;
    await refreshWsmDaemonUI();
  }
});

$("wsm-desktop-mode").addEventListener("change", async (e) => {
  await setCoherenceDesktopMode(e.currentTarget.checked);
});

$("btn-qb-coherence")?.addEventListener("click", () => setCoherenceDesktopMode(false));
$("btn-qb-desktop")?.addEventListener("click", () => setCoherenceDesktopMode(true));
$("btn-qb-power")?.addEventListener("click", () => {
  const st = String(lastWsmDaemonSnap?.vm?.state || "stopped").toLowerCase();
  const isRunning = Boolean(lastWsmDaemonSnap?.serviceRunning) && (st === "running" || st === "ready" || st === "waiting_for_guest");
  runVmPowerAction(isRunning ? "sleep" : "start");
});
$("btn-qb-shared")?.addEventListener("click", () => openSharedFolderAction());

$("btn-vm-coherence")?.addEventListener("click", () => setCoherenceDesktopMode(false));
$("btn-vm-desktop")?.addEventListener("click", () => setCoherenceDesktopMode(true));
$("btn-vm-open-desktop")?.addEventListener("click", async () => {
  try {
    await api.setWsmDesktopMode({ open: true });
    toast("Opened Mac Desktop");
  } catch (err) {
    toast(`Could not open Mac Desktop: ${cleanErr(err)}`, { isError: true });
  } finally {
    await refreshWsmDaemonUI();
  }
});
$("btn-vm-start")?.addEventListener("click", () => runVmPowerAction("start"));
$("btn-vm-pause")?.addEventListener("click", () => runVmPowerAction("sleep"));
$("btn-vm-stop")?.addEventListener("click", () => runVmPowerAction("stop"));
$("btn-vm-restart-engine")?.addEventListener("click", () => restartMacOsEngine());
$("btn-wsm-restart-engine")?.addEventListener("click", () => restartMacOsEngine());
$("btn-vm-password-toggle")?.addEventListener("click", () => toggleRevealWsmPassword());
$("btn-wsm-password-toggle")?.addEventListener("click", () => toggleRevealWsmPassword());
$("btn-vm-password-copy")?.addEventListener("click", () => copyWsmPasswordAction());
$("btn-wsm-password-copy")?.addEventListener("click", () => copyWsmPasswordAction());
$("btn-vm-password-change")?.addEventListener("click", (e) => openPasswordModal(e.currentTarget));
$("btn-wsm-password-change")?.addEventListener("click", (e) => openPasswordModal(e.currentTarget));
$("btn-password-close")?.addEventListener("click", closePasswordModal);
$("btn-password-cancel")?.addEventListener("click", closePasswordModal);
$("password-overlay")?.addEventListener("click", (e) => {
  if (e.target === $("password-overlay")) closePasswordModal();
});
$("password-form")?.addEventListener("submit", submitPasswordChange);
window.addEventListener("blur", () => maskWsmPassword());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) maskWsmPassword();
});
$("btn-vm-setup")?.addEventListener("click", (e) => {
  const safariApp = (sysAppsState.apps || []).find((a) => a.id === "com.apple.Safari") || DEFAULT_SYSTEM_APPS[0];
  openSysAppSetupModal({
    kind: "sysapp",
    id: safariApp.id,
    name: safariApp.name,
    iconKey: safariApp.iconKey || "safari",
    iconDataUrl: safariApp.iconDataUrl || null,
  }, e.currentTarget);
});
$("vm-share-drives")?.addEventListener("change", (e) => setWindowsDriveShare(e.currentTarget.checked));
$("btn-vm-open-shared")?.addEventListener("click", () => openSharedFolderAction());
$("btn-vm-reveal-finder")?.addEventListener("click", async () => {
  const btn = $("btn-vm-reveal-finder");
  if (!btn || !api || typeof api.revealWindowsDrivesInFinder !== "function") return;
  btn.disabled = true;
  try {
    await api.revealWindowsDrivesInFinder();
    toast("Opened ~/Windows in Finder");
  } catch (err) {
    toast(`Could not open ~/Windows in Finder: ${cleanErr(err)}`, { isError: true });
  } finally {
    syncCoherenceAndVmUI(lastWsmDaemonSnap);
  }
});
$("vm-keep-in-tray")?.addEventListener("change", async (e) => {
  const input = e.currentTarget;
  const next = Boolean(input.checked);
  try {
    settings = await api.saveSettings({ keepInTrayOnClose: next });
    toast(next ? "Closing CrossMac will keep it in the System Tray" : "Closing CrossMac will exit the app");
  } catch (err) {
    input.checked = !next;
    toast(`Could not save tray preference: ${cleanErr(err)}`, { isError: true });
  }
});
$("btn-vm-open-welcome")?.addEventListener("click", (e) => openWelcomeModal(0, e.currentTarget));
$("btn-vm-open-settings")?.addEventListener("click", () => switchView("settings"));

$("wsm-share-drives")?.addEventListener("change", (e) => setWindowsDriveShare(e.currentTarget.checked));
$("btn-wsm-open-shared")?.addEventListener("click", () => openSharedFolderAction());
$("btn-wsm-compact")?.addEventListener("click", async () => {
  const btn = $("btn-wsm-compact");
  if (!btn) return;
  btn.disabled = true;
  try {
    await api.compactWsmDisk();
    toast("Disk compaction scheduled for next VM shutdown");
  } catch (err) {
    toast(`Could not schedule disk compaction: ${cleanErr(err)}`, { isError: true });
  } finally {
    btn.disabled = false;
  }
});
$("wsm-auto-start")?.addEventListener("change", async (e) => {
  const input = e.currentTarget;
  try {
    await api.setWsmAutoStart({ enabled: input.checked });
    toast(input.checked ? "macOS engine will start with Windows" : "Auto-start disabled");
  } catch (err) {
    input.checked = !input.checked;
    toast(`Could not update auto-start: ${cleanErr(err)}`, { isError: true });
  }
});

$("btn-wsm-apply").addEventListener("click", async () => {
  const btn = $("btn-wsm-apply");
  btn.disabled = true;
  try {
    const resOut = await api.saveWsmResources({
      cpus: Number(wsmCpusSelect.getValue()),
      memoryMib: Number(wsmRamSelect.getValue()),
    });
    await api.saveWsmGraphics({ mode: wsmGraphicsSelect.getValue() });
    toast(resOut?.restart_needed ? "VM settings saved (restart VM to apply)" : "VM settings saved");
  } catch (err) {
    toast(`Could not save VM settings: ${cleanErr(err)}`, { isError: true });
  } finally {
    btn.disabled = false;
    await refreshWsmDaemonUI();
  }
});

$("btn-wsm-sync").addEventListener("click", async () => {
  const syncBtn = $("btn-wsm-sync");
  const actionStatus = $("wsm-action-status");
  syncBtn.disabled = true;
  actionStatus.hidden = false;
  actionStatus.textContent = "Syncing registered macOS apps into CrossMac Bottles...";
  try {
    const res = await api.syncWsmApps();
    await refreshBottles({ silent: true });
    await refreshSystemApps();
    const skippedNote = res.skippedNative > 0 ? ` (${res.skippedNative} native kept native)` : "";
    const cleanedNote = res.prunedMissing > 0 ? `, cleaned ${res.prunedMissing} missing from macOS` : "";
    const msg = `Synced ${res.synced} new and ${res.updated} updated macOS apps${cleanedNote}${skippedNote}.`;
    actionStatus.textContent = msg;
    toast(msg);
  } catch (err) {
    const msg = cleanErr(err);
    actionStatus.textContent = `Sync failed: ${msg}`;
    toast(`Sync failed: ${msg}`, { isError: true });
  } finally {
    syncBtn.disabled = false;
  }
});

api.onWsmDownloadProgress((p) => {
  if (!wsmDownloadInProgress || !p) return;
  const pct = Math.min(100, Math.max(0, Number(p.percent || 0)));
  let label = `Downloading Engine v${p.version || ""} (${pct}%)...`;
  if (p.phase === "stopping") {
    label = "Stopping background engine...";
  } else if (p.phase === "verifying") {
    label = "Verifying SHA-256...";
  } else if (p.phase === "extracting") {
    label = "Extracting engine...";
  } else if (p.phase === "ready" || p.phase === "verified") {
    label = `Engine v${p.version || ""} Ready`.trim();
  }
  const widthStr = `${Math.max(4, pct)}%`;
  const dlFill = $("wsm-dl-fill");
  const dlLabel = $("wsm-dl-label");
  if (dlFill) dlFill.style.width = widthStr;
  if (dlLabel) dlLabel.textContent = label;
  const setupFill = $("setup-dl-fill");
  const setupLabel = $("setup-dl-label");
  if (setupFill) setupFill.style.width = widthStr;
  if (setupLabel) setupLabel.textContent = label;
});

$("sysapp-setup-close").addEventListener("click", closeSysAppSetupModal);
$("sysapp-setup-cancel").addEventListener("click", closeSysAppSetupModal);
$("sysapp-setup-overlay").addEventListener("click", (e) => {
  if (e.target === $("sysapp-setup-overlay")) closeSysAppSetupModal();
});
$("btn-setup-recheck").addEventListener("click", () => runSetupHostProbe());
$("btn-setup-enable-whpx").addEventListener("click", () => handleEnableWhpxClick("setup"));
$("btn-setup-open-features").addEventListener("click", () => handleOpenWindowsFeaturesClick());

$("btn-setup-install-engine").addEventListener("click", async () => {
  if (wsmDownloadInProgress) return;
  wsmDownloadInProgress = true;
  const dlBtn = $("btn-setup-install-engine");
  const dlFill = $("setup-dl-fill");
  const dlLabel = $("setup-dl-label");
  const origLabel = dlLabel.textContent;
  const statusEl = $("setup-step2-status");
  const badge = $("setup-step2-badge");
  dlBtn.disabled = true;
  badge.className = "badge badge-neutral";
  badge.textContent = "Installing...";
  dlFill.style.width = "4%";
  dlLabel.textContent = "Contacting GitHub Releases...";
  statusEl.hidden = false;
  statusEl.classList.remove("is-error");
  statusEl.textContent = "Fetching built-in portable macOS engine...";
  try {
    const res = await api.installBuiltInMacOsEngine();
    dlFill.style.width = "100%";
    dlLabel.textContent = res.verifiedSha256 ? `Engine v${res.version} Ready` : `Installed Engine v${res.version}`;
    statusEl.textContent = `Installed built-in macOS engine v${res.version} inside CrossMac.`;
    toast(`Installed built-in macOS engine v${res.version}`);
    await refreshSystemApps();
    await runSetupHostProbe();
    probeWsmHostUI().catch(() => null);
  } catch (err) {
    dlFill.style.width = "0%";
    dlLabel.textContent = origLabel;
    const msg = cleanErr(err);
    statusEl.classList.add("is-error");
    statusEl.textContent = formatEngineInstallError(msg);
    toast(`Engine install failed: ${msg}`, { isError: true });
  } finally {
    wsmDownloadInProgress = false;
    renderSysAppSetupState();
  }
});

$("setup-accept-sla").addEventListener("change", () => {
  if (setupProvisioningActive || wsmDownloadInProgress) return;
  renderSysAppSetupState();
});

async function ensureSetupEngineInstalled(statusEl) {
  if (sysAppsState.engineInstalled && !sysAppsState.engineIncomplete) return true;
  if (wsmDownloadInProgress) return false;
  wsmDownloadInProgress = true;
  if (statusEl) {
    statusEl.hidden = false;
    statusEl.classList.remove("is-error");
    statusEl.textContent = "Step 1/2: Installing built-in macOS engine (~122 MB)...";
  }
  renderSysAppSetupState();
  try {
    const res = await api.installBuiltInMacOsEngine();
    if (statusEl) {
      statusEl.textContent = `Engine v${res.version} installed. Continuing...`;
    }
    await refreshSystemApps();
    return true;
  } catch (err) {
    const msg = cleanErr(err);
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.classList.add("is-error");
      statusEl.textContent = formatEngineInstallError(msg);
    }
    toast(`Engine install failed: ${msg}`, { isError: true });
    return false;
  } finally {
    wsmDownloadInProgress = false;
  }
}

$("btn-setup-storage").addEventListener("click", async () => {
  const btn = $("btn-setup-storage");
  const statusEl = $("setup-step3-status");
  btn.disabled = true;
  try {
    const ready = await ensureSetupEngineInstalled(statusEl);
    if (!ready) return;
    const res = await api.chooseWsmSetupStorage();
    if (res && res.ok) {
      toast("Updated macOS runtime storage folder");
      await runSetupHostProbe();
      probeWsmHostUI().catch(() => null);
    } else if (res && res.error) {
      toast(cleanErr(res.error), { isError: true });
    }
  } catch (err) {
    toast(`Could not change storage folder: ${cleanErr(err)}`, { isError: true });
  } finally {
    renderSysAppSetupState();
  }
});

$("btn-setup-attach").addEventListener("click", async () => {
  const btn = $("btn-setup-attach");
  const statusEl = $("setup-step3-status");
  btn.disabled = true;
  statusEl.hidden = true;
  statusEl.classList.remove("is-error");
  try {
    const ready = await ensureSetupEngineInstalled(statusEl);
    if (!ready) return;
    const res = await api.openExistingWsmRuntime();
    if (res && res.ok) {
      toast("Attached existing macOS runtime");
      await refreshSystemApps();
      await runSetupHostProbe();
      if (sysAppsState.provisioned) {
        await finishSetupAndLaunchTarget();
      } else {
        probeWsmHostUI().catch(() => null);
      }
    } else if (res && res.error) {
      const msg = cleanErr(res.error);
      statusEl.hidden = false;
      statusEl.classList.add("is-error");
      statusEl.textContent = msg;
      toast(msg, { isError: true });
    }
  } catch (err) {
    const msg = cleanErr(err);
    statusEl.hidden = false;
    statusEl.classList.add("is-error");
    statusEl.textContent = `Could not attach runtime: ${msg}`;
    toast(`Could not attach runtime: ${msg}`, { isError: true });
  } finally {
    renderSysAppSetupState();
  }
});

$("btn-setup-provision").addEventListener("click", async () => {
  const blocker = getProvisionBlocker(lastWsmHostProbe);
  if (!$("setup-accept-sla").checked || setupProvisioningActive || wsmDownloadInProgress || blocker) {
    renderSysAppSetupState();
    return;
  }
  const statusEl = $("setup-step3-status");
  statusEl.hidden = true;
  statusEl.classList.remove("is-error");

  if (!sysAppsState.engineInstalled || sysAppsState.engineIncomplete) {
    setupProvStartedAt = Date.now();
    setupProvLastBaseMeta = "Step 1/2: Installing built-in macOS engine (~122 MB)...";
    $("setup-prov-progress").hidden = false;
    $("setup-prov-fill").style.width = "4%";
    $("setup-prov-fill").classList.add("is-active");
    $("setup-prov-meta").textContent = buildProvMetaText(setupProvLastBaseMeta, setupProvStartedAt);
    startSetupProvElapsedTick();
    const okEngine = await ensureSetupEngineInstalled(statusEl);
    if (!okEngine) {
      setupProvStartedAt = null;
      stopSetupProvPoll();
      $("setup-prov-fill").classList.remove("is-active");
      $("setup-prov-fill").style.width = "0%";
      renderSysAppSetupState();
      return;
    }
    statusEl.hidden = true;
    setupProvLastBaseMeta = "Step 2/2: Starting macOS provisioning...";
    $("setup-prov-meta").textContent = buildProvMetaText(setupProvLastBaseMeta, setupProvStartedAt);
  }

  setupProvisioningActive = true;
  setupProvPollFailures = 0;
  if (!setupProvStartedAt) setupProvStartedAt = Date.now();
  setupProvLastBaseMeta = "Starting macOS provisioning...";
  $("setup-prov-progress").hidden = false;
  $("setup-prov-fill").style.width = "4%";
  $("setup-prov-fill").classList.add("is-active");
  $("setup-prov-meta").textContent = buildProvMetaText(setupProvLastBaseMeta, setupProvStartedAt);
  if (!setupProvElapsedTimer) startSetupProvElapsedTick();
  renderSysAppSetupState();
  try {
    await api.beginWsmProvisioning({ licenseAccepted: true });
    toast("macOS provisioning started");
    pollSetupProvisioningUI();
  } catch (err) {
    setupProvisioningActive = false;
    setupProvStartedAt = null;
    stopSetupProvPoll();
    $("setup-prov-fill").classList.remove("is-active");
    const msg = cleanErr(err);
    $("setup-prov-meta").textContent = `Could not start provisioning: ${msg}`;
    statusEl.hidden = false;
    statusEl.classList.add("is-error");
    statusEl.textContent = `Provisioning failed: ${msg}`;
    toast(`Provisioning failed: ${msg}`, { isError: true });
    renderSysAppSetupState();
  }
});

$("btn-setup-launch-now").addEventListener("click", async () => {
  if (!setupTarget) return;
  const btn = $("btn-setup-launch-now");
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Launching...";
  try {
    if (setupTarget.kind === "bottle" && setupTarget.bottle) {
      if (!getOptionalRunnerConfig().enabled) {
        await saveOptionalRunner({ enabled: true }).catch(() => null);
      }
      const res = await api.launchBottle(setupTarget.bottle.id);
      if (res && res.ok === false) {
        toast(cleanErr(res.error || "Launch failed."), { isError: true });
      } else {
        toast(`Launched ${setupTarget.name}`);
        closeSysAppSetupModal();
      }
      setTimeout(() => refreshBottles({ silent: true }), 450);
    } else {
      const ok = await launchSystemAppWithFeedback(setupTarget);
      if (ok) closeSysAppSetupModal();
    }
  } catch (err) {
    toast(`Could not launch ${setupTarget.name}: ${cleanErr(err)}`, { isError: true });
  } finally {
    if (btn.isConnected) {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }
});

document.querySelectorAll("[data-external-url]").forEach((el) => {
  el.addEventListener("click", async (e) => {
    e.preventDefault();
    try {
      await api.openExternalUrl(el.dataset.externalUrl);
    } catch (err) {
      toast(`Could not open link: ${cleanErr(err)}`, { isError: true });
    }
  });
});

$("insp-config-runner").addEventListener("click", () => {
  const cfgBtn = $("insp-config-runner");
  const openSetup = cfgBtn.dataset.openSetup === "true";
  const insp = currentInspection;
  cfgBtn.dataset.openSetup = "";
  if (openSetup) {
    const matchingBottle = insp?.bundleId
      ? allBottles.find((b) => b.bundleId === insp.bundleId)
      : null;
    closeInspector();
    if (matchingBottle) {
      openSysAppSetupModal({
        kind: "bottle",
        bottle: matchingBottle,
        id: matchingBottle.bundleId || matchingBottle.id,
        name: matchingBottle.name,
        iconKey: "console",
        iconDataUrl: matchingBottle.iconDataUrl || null,
      });
      return;
    }
    switchView("settings");
    const target = $("wsm-guided-panel") && !$("wsm-guided-panel").hidden
      ? ($("btn-wsm-download") || $("wsm-guided-panel"))
      : $("opt-runner-enabled");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.focus();
    return;
  }
  closeInspector();
  switchView("settings");
  const target = $("opt-runner-enabled");
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.focus();
});

$("insp-run-optional").addEventListener("click", async () => {
  const runBtn = $("insp-run-optional");
  if (runBtn.dataset.completedAction === "open" && inspectorCompletedRun) {
    if (runningOptional) return;
    runningOptional = true;
    const openLabel = runBtn.textContent;
    const target = inspectorCompletedRun;
    runBtn.disabled = true;
    runBtn.textContent = "Opening...";
    $("insp-cancel").disabled = true;
    $("insp-close").disabled = true;
    $("insp-error").hidden = true;
    $("insp-error").textContent = "";
    try {
      const matched = !target.bottleId && target.bundleId
        ? allBottles.find((b) =>
          String(b.bundleId || "").trim().toLowerCase() === target.bundleId.toLowerCase()
          && (b.launchMode === "external-runner" || b.preferredMode === "external")
        )
        : null;
      const launchId = target.bottleId || matched?.id || null;
      let launchRes = null;
      if (launchId) {
        launchRes = await api.launchBottle(launchId);
      } else if (currentInspection?.sourcePath) {
        launchRes = await api.runOptionalRunner(currentInspection.sourcePath);
      } else {
        throw new Error("Could not find the installed app to open.");
      }
      if (launchRes && launchRes.ok === false) {
        throw new Error(launchRes.error || "Launch failed.");
      }
      runningOptional = false;
      $("insp-cancel").disabled = false;
      $("insp-close").disabled = false;
      switchView("bottles");
      closeInspector();
      toast(`Opening ${target.appName || "app"}...`);
    } catch (err) {
      runningOptional = false;
      $("insp-cancel").disabled = false;
      $("insp-close").disabled = false;
      runBtn.disabled = false;
      runBtn.textContent = openLabel;
      $("insp-error").hidden = false;
      $("insp-error").textContent = cleanErr(err);
    }
    return;
  }

  if (!currentInspection || runningOptional) return;
  runningOptional = true;
  cancelingOptional = false;
  inspectorCompletedRun = null;
  runBtn.dataset.completedAction = "";
  const tok = ++optionalRunToken;
  const origText = runBtn.textContent;
  let completedRun = null;
  runBtn.dataset.idleLabel = origText;
  runBtn.disabled = true;
  runBtn.textContent = "Running...";
  $("insp-cancel").disabled = false;
  $("insp-cancel").textContent = "Cancel";
  $("insp-close").disabled = true;
  $("insp-config-runner").hidden = true;
  $("insp-config-runner").dataset.openSetup = "";
  $("insp-error").hidden = true;
  $("insp-runner-log").hidden = false;
  $("insp-runner-log").textContent = "Starting optional runner...\n";
  try {
    if (currentInspection.compatibility === "macos-only") {
      await api.installExternalBottle(currentInspection.sourcePath, {
        desktopShortcut: $("insp-desktop").checked,
        startMenuShortcut: $("insp-startmenu").checked,
      });
      if (optionalRunToken !== tok || cancelingOptional) {
        if (optionalRunToken === tok) {
          $("insp-error").hidden = false;
          $("insp-error").textContent = "Canceled.";
        }
        return;
      }
      await refreshBottles({ silent: true });
      if (optionalRunToken !== tok || cancelingOptional) {
        if (optionalRunToken === tok) {
          $("insp-error").hidden = false;
          $("insp-error").textContent = "Canceled.";
        }
        return;
      }
    }
    const res = await api.runOptionalRunner(currentInspection.sourcePath);
    if (optionalRunToken !== tok) return;
    if (!res || !res.ok) {
      $("insp-error").hidden = false;
      if ((res && res.canceled) || cancelingOptional) {
        $("insp-error").textContent = "Canceled.";
      } else {
        $("insp-error").textContent = (res && res.error) || `Optional runner exited with code ${res?.code}.`;
      }
      if (res && (res.needsEngineRepair || res.needsProvisioning)) {
        const cfgBtn = $("insp-config-runner");
        cfgBtn.hidden = false;
        cfgBtn.dataset.openSetup = "true";
        cfgBtn.textContent = "Open macOS Engine Setup";
      }
    } else if (cancelingOptional) {
      $("insp-error").hidden = false;
      $("insp-error").textContent = "Canceled.";
    } else {
      if (api && typeof api.syncWsmApps === "function") {
        await api.syncWsmApps().catch(() => null);
      }
      await refreshBottles({ silent: true });
      await refreshSystemApps();
      if (optionalRunToken !== tok) return;
      const firstInstalled = Array.isArray(res.apps) && res.apps.length > 0 ? res.apps[0] : null;
      const targetBundleId = String(firstInstalled?.id || currentInspection?.bundleId || "").trim();
      const targetName = String(firstInstalled?.name || currentInspection?.appName || "").trim();
      const matchedExternal = allBottles.find((b) =>
        targetBundleId
        && String(b.bundleId || "").trim().toLowerCase() === targetBundleId.toLowerCase()
        && (b.launchMode === "external-runner" || b.preferredMode === "external")
      ) || null;
      completedRun = {
        bottleId: matchedExternal?.id || null,
        bundleId: targetBundleId || null,
        appName: targetName,
      };
      inspectorCompletedRun = completedRun;
      toast(`Completed via ${res.runner || "optional runner"}`);
    }
  } catch (err) {
    if (optionalRunToken !== tok) return;
    $("insp-error").hidden = false;
    $("insp-error").textContent = cancelingOptional ? "Canceled." : cleanErr(err);
  } finally {
    if (optionalRunToken === tok) {
      runningOptional = false;
      cancelingOptional = false;
      $("insp-cancel").disabled = false;
      $("insp-close").disabled = false;
      runBtn.disabled = false;
      if (completedRun) {
        $("insp-cancel").textContent = "Done";
        runBtn.dataset.completedAction = "open";
        runBtn.textContent = completedRun.appName && completedRun.appName.length <= 22
          ? `Open ${completedRun.appName}`
          : "Open";
        runBtn.focus();
      } else {
        $("insp-cancel").textContent = currentInspection?.compatibility === "macos-only" ? "Close" : "Cancel";
        runBtn.dataset.completedAction = "";
        runBtn.textContent = origText;
      }
    }
  }
});

api.onInstallProgress(({ percent, message }) => {
  if (!installing) return;
  $("insp-fill").style.width = `${Math.min(100, Math.max(0, percent))}%`;
  $("insp-install-label").textContent = message || `Installing ${percent}%...`;
});

api.onOpenFile((filePath) => {
  openInspectorForPath(filePath);
});

api.onWsmEngineRestarted?.((res) => {
  refreshWsmDaemonUI().catch(() => null);
  if (res && res.ok === false) {
    toast(`Could not restart engine: ${cleanErr(res.error || "Unknown error")}`, { isError: true });
  } else if (res && res.restarted) {
    const ver = res.engineVersion || res.expectedEngineVersion || "";
    const verSuffix = ver ? ` (v${ver})` : "";
    toast(`macOS engine restarted${verSuffix}. Start macOS or launch an app to use one-drag Finder copy.`);
  }
});

/* v1.2.2: In-App CrossMac Updates */
function setAppUpdateControlsState() {
  const checkBtn = $("btn-app-check-update");
  const installBtn = $("btn-app-install-update");
  const cancelBtn = $("btn-app-cancel-update");
  if (checkBtn) {
    checkBtn.disabled = appUpdateChecking || appUpdateDownloading;
    checkBtn.textContent = appUpdateChecking ? "Checking..." : "Check for Updates";
  }
  if (installBtn) {
    installBtn.disabled = appUpdateChecking || appUpdateDownloading;
  }
  if (cancelBtn) {
    cancelBtn.hidden = !appUpdateDownloading;
    cancelBtn.disabled = appUpdateCanceling;
    cancelBtn.textContent = appUpdateCanceling ? "Canceling..." : "Cancel";
  }
}

function applyAppUpdateInfo(info, { announce = false } = {}) {
  const badge = $("app-update-badge");
  const statusEl = $("app-update-status");
  const pill = $("nav-settings-update-pill");
  const installBtn = $("btn-app-install-update");
  const installFill = $("app-update-fill");
  const installLabel = $("app-update-install-label");
  const notesBtn = $("btn-app-release-notes");
  const notesEl = $("app-update-notes");
  const errEl = $("app-update-error");

  if (!info || typeof info !== "object") {
    if (badge && appUpdateCurrentVersion) {
      badge.className = "badge badge-neutral";
      badge.textContent = `v${appUpdateCurrentVersion}`;
    }
    setAppUpdateControlsState();
    return;
  }

  if (info.currentVersion) {
    appUpdateCurrentVersion = String(info.currentVersion);
  }

  if (info.ok === false) {
    const msg = cleanErr(info.error || "Could not check for updates.");
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = msg;
    }
    if (badge) {
      badge.className = "badge badge-warning";
      badge.innerHTML = `${ICONS.warn}Check failed`;
    }
    if (statusEl) {
      statusEl.textContent = "Could not reach GitHub Releases. Try again later.";
    }
    setAppUpdateControlsState();
    return;
  }

  lastAppUpdateInfo = info;
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = "";
  }

  const hasUpdate = Boolean(info.updateAvailable);
  if (pill) {
    pill.hidden = !hasUpdate;
  }

  if (notesBtn) {
    notesBtn.hidden = !info.releaseUrl;
  }

  if (hasUpdate) {
    const verLabel = info.latestVersion ? `v${info.latestVersion}` : "New version";
    if (badge) {
      badge.className = "badge badge-success";
      badge.innerHTML = `${ICONS.check}${escapeHtml(verLabel)} available`;
    }
    if (statusEl) {
      const currentTxt = info.currentVersion ? ` (you have v${info.currentVersion})` : "";
      statusEl.textContent = `CrossMac ${verLabel} is ready to download and install${currentTxt}.`;
    }
    if (installBtn) {
      installBtn.hidden = !info.setupAsset?.url;
      if (!appUpdateDownloading && installFill && installLabel) {
        installFill.style.width = "0%";
        installLabel.textContent = `Download & Install ${verLabel}`;
      }
    }
    if (notesEl) {
      if (info.notes) {
        notesEl.hidden = false;
        notesEl.textContent = info.notes;
      } else {
        notesEl.hidden = true;
        notesEl.textContent = "";
      }
    }
    if (announce && info.latestVersion && appUpdateNotifiedVersion !== info.latestVersion) {
      appUpdateNotifiedVersion = info.latestVersion;
      toast(`CrossMac v${info.latestVersion} is available in Settings.`);
    }
  } else {
    const verLabel = info.currentVersion ? `v${info.currentVersion}` : (appUpdateCurrentVersion ? `v${appUpdateCurrentVersion}` : "Current");
    if (badge) {
      badge.className = "badge badge-neutral";
      badge.textContent = `${verLabel} · Up to date`;
    }
    if (statusEl) {
      const checkedTxt = info.checkedAt ? ` Last checked ${fmtRel(info.checkedAt).toLowerCase()}.` : "";
      statusEl.textContent = `You are running the latest version of CrossMac.${checkedTxt}`;
    }
    if (installBtn) {
      installBtn.hidden = true;
    }
    if (notesEl) {
      notesEl.hidden = true;
      notesEl.textContent = "";
    }
  }

  setAppUpdateControlsState();
}

async function refreshAppUpdateState() {
  if (!api || typeof api.getAppUpdateState !== "function") return null;
  try {
    const state = await api.getAppUpdateState();
    if (!state || typeof state !== "object") return null;
    if (state.currentVersion) {
      appUpdateCurrentVersion = String(state.currentVersion);
    }
    appUpdateDownloading = Boolean(state.downloading);
    if (state.lastCheck) {
      applyAppUpdateInfo(state.lastCheck, { announce: false });
    } else {
      applyAppUpdateInfo(null, { announce: false });
    }
    return state;
  } catch {
    return null;
  }
}

$("opt-auto-update")?.addEventListener("change", async (e) => {
  const input = e.currentTarget;
  const next = Boolean(input.checked);
  try {
    settings = await api.saveSettings({ autoCheckUpdates: next });
    toast(next ? "CrossMac will check for updates on startup" : "Startup update checks disabled");
  } catch (err) {
    input.checked = !next;
    toast(`Could not save update preference: ${cleanErr(err)}`, { isError: true });
  }
});

$("btn-app-check-update")?.addEventListener("click", async () => {
  if (appUpdateChecking || appUpdateDownloading || !api?.checkAppUpdate) return;
  appUpdateChecking = true;
  const errEl = $("app-update-error");
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = "";
  }
  setAppUpdateControlsState();
  try {
    const info = await api.checkAppUpdate();
    applyAppUpdateInfo(info, { announce: false });
    if (info?.ok && info.updateAvailable) {
      toast(`CrossMac v${info.latestVersion} is available.`);
    } else if (info?.ok) {
      toast("CrossMac is up to date.");
    } else if (info?.error) {
      toast(`Update check failed: ${cleanErr(info.error)}`, { isError: true });
    }
  } catch (err) {
    applyAppUpdateInfo({ ok: false, error: cleanErr(err) }, { announce: false });
    toast(`Update check failed: ${cleanErr(err)}`, { isError: true });
  } finally {
    appUpdateChecking = false;
    setAppUpdateControlsState();
  }
});

$("btn-app-install-update")?.addEventListener("click", async () => {
  if (appUpdateDownloading || !api?.downloadAndInstallAppUpdate) return;
  appUpdateDownloading = true;
  appUpdateCanceling = false;
  const installFill = $("app-update-fill");
  const installLabel = $("app-update-install-label");
  const errEl = $("app-update-error");
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = "";
  }
  if (installFill) installFill.style.width = "2%";
  if (installLabel) installLabel.textContent = "Preparing download...";
  setAppUpdateControlsState();
  try {
    const res = await api.downloadAndInstallAppUpdate();
    if (installFill) installFill.style.width = "100%";
    if (res?.launched) {
      if (installLabel) installLabel.textContent = "Launching installer...";
      toast(`CrossMac v${res.version || ""} downloaded. Launching installer...`);
    } else {
      if (installLabel) installLabel.textContent = `Ready (v${res?.version || ""})`;
      toast(`CrossMac v${res?.version || ""} downloaded and verified.`);
    }
  } catch (err) {
    const msg = cleanErr(err);
    if (installFill) installFill.style.width = "0%";
    const verLabel = lastAppUpdateInfo?.latestVersion ? ` v${lastAppUpdateInfo.latestVersion}` : "";
    if (installLabel) installLabel.textContent = `Download & Install${verLabel}`;
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = msg;
    }
    toast(appUpdateCanceling || /canceled/i.test(msg) ? "Update download canceled." : `Update failed: ${msg}`, {
      isError: !(appUpdateCanceling || /canceled/i.test(msg)),
    });
  } finally {
    appUpdateDownloading = false;
    appUpdateCanceling = false;
    setAppUpdateControlsState();
  }
});

$("btn-app-cancel-update")?.addEventListener("click", async () => {
  if (!appUpdateDownloading || appUpdateCanceling || !api?.cancelAppUpdateDownload) return;
  appUpdateCanceling = true;
  setAppUpdateControlsState();
  try {
    await api.cancelAppUpdateDownload();
  } catch { /* ignore cancel errors */ }
});

$("btn-app-release-notes")?.addEventListener("click", async () => {
  const url = lastAppUpdateInfo?.releaseUrl;
  if (!url || !api?.openExternalUrl) return;
  try {
    await api.openExternalUrl(url);
  } catch (err) {
    toast(`Could not open release notes: ${cleanErr(err)}`, { isError: true });
  }
});

api.onAppUpdateProgress?.((p) => {
  if (!p || typeof p !== "object") return;
  const installBtn = $("btn-app-install-update");
  const installFill = $("app-update-fill");
  const installLabel = $("app-update-install-label");
  if (installBtn && installBtn.hidden) installBtn.hidden = false;
  const pct = Math.min(100, Math.max(0, Number(p.percent || 0)));
  if (installFill) installFill.style.width = `${pct}%`;
  if (installLabel) {
    if (p.phase === "verifying") {
      installLabel.textContent = "Verifying SHA-256...";
    } else if (p.phase === "ready") {
      installLabel.textContent = `Installer ready (v${p.version || ""})`;
    } else {
      installLabel.textContent = `Downloading ${pct}%...`;
    }
  }
});

api.onAppUpdateAvailable?.((info) => {
  if (info && info.ok) {
    applyAppUpdateInfo(info, { announce: true });
  }
});

api.onRunnerLog((chunk) => {
  const el = $("insp-runner-log");
  el.hidden = false;
  el.textContent += chunk;
  el.scrollTop = el.scrollHeight;
});

// Global drag-and-drop (Files only, never triggers on text selection drags)
let dragDepth = 0;
const isFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
const isMacPackagePath = (p) => /\.(dmg|zip|app)$/i.test(String(p || "").trim());

const vmShareBox = $("vm-share-box");
if (vmShareBox) {
  let shareDragDepth = 0;
  vmShareBox.addEventListener("dragenter", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    shareDragDepth += 1;
    dragDepth = 0;
    $("drag-overlay")?.classList.remove("active");
    $("install-dropzone")?.classList.remove("drag-target");
    $("empty-drop")?.classList.remove("drag-target");
    vmShareBox.classList.add("drop-open-target");
  });
  vmShareBox.addEventListener("dragover", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
  });
  vmShareBox.addEventListener("dragleave", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    shareDragDepth = Math.max(0, shareDragDepth - 1);
    if (shareDragDepth === 0) vmShareBox.classList.remove("drop-open-target");
  });
  vmShareBox.addEventListener("drop", async (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    shareDragDepth = 0;
    dragDepth = 0;
    vmShareBox.classList.remove("drop-open-target");
    $("drag-overlay")?.classList.remove("active");
    const droppedPaths = Array.from(e.dataTransfer?.files || [])
      .map((f) => api.pathFor(f))
      .filter(Boolean);
    if (droppedPaths.length === 0) return;
    const pkgPath = droppedPaths.find((p) => isMacPackagePath(p));
    if (pkgPath) {
      await openInspectorForPath(pkgPath);
      return;
    }
    try {
      const res = await api.copyFilesToShared(droppedPaths);
      const count = Number(res?.copied || 0);
      if (count > 0) {
        const dest = res?.guestPath || "~/Windows";
        toast(`Copied ${count} file${count === 1 ? "" : "s"} to Shared Folder (${dest})`);
      } else {
        toast("No regular files were copied (folders can be accessed via ~/Windows directly).");
      }
    } catch (err) {
      toast(`Could not copy files to Shared Folder: ${cleanErr(err)}`, { isError: true });
    }
  });
}

window.addEventListener("dragenter", (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth++;
  $("drag-overlay").classList.add("active");
  $("install-dropzone")?.classList.add("drag-target");
  $("empty-drop")?.classList.add("drag-target");
});
window.addEventListener("dragover", (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
});
window.addEventListener("dragleave", (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    $("drag-overlay").classList.remove("active");
    $("install-dropzone")?.classList.remove("drag-target");
    $("empty-drop")?.classList.remove("drag-target");
  }
});
window.addEventListener("drop", async (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $("drag-overlay").classList.remove("active");
  $("install-dropzone")?.classList.remove("drag-target");
  $("empty-drop")?.classList.remove("drag-target");
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  const fullPath = api.pathFor(file);
  if (fullPath) await openInspectorForPath(fullPath);
});

window.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(document.activeElement?.isContentEditable);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    if (!activeModal) {
      e.preventDefault();
      if (currentView !== "bottles") switchView("bottles");
      $("search").focus();
      $("search").select();
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && !activeModal && !isTyping) {
    const viewMap = { "1": "bottles", "2": "install", "3": "vm", "4": "settings" };
    if (viewMap[e.key]) {
      e.preventDefault();
      switchView(viewMap[e.key]);
      return;
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && !activeModal && !isTyping) {
    const k = e.key.toLowerCase();
    if (k === "m") {
      e.preventDefault();
      setCoherenceDesktopMode(!Boolean(lastWsmDaemonSnap?.desktopMode?.enabled));
      return;
    }
    if (k === "p") {
      e.preventDefault();
      const st = String(lastWsmDaemonSnap?.vm?.state || "stopped").toLowerCase();
      const isRunning = Boolean(lastWsmDaemonSnap?.serviceRunning) && (st === "running" || st === "ready" || st === "waiting_for_guest");
      runVmPowerAction(isRunning ? "sleep" : "start");
      return;
    }
    if (k === "o") {
      e.preventDefault();
      openSharedFolderAction();
      return;
    }
  }
  if (e.key === "Escape") {
    if (activeGlassSelect) {
      e.preventDefault();
      closeActiveGlassSelect({ restoreFocus: true });
    } else if (isModalOpen($("password-overlay"))) {
      closePasswordModal();
    } else if (isModalOpen($("welcome-overlay"))) {
      closeWelcomeModal({ markComplete: true });
    } else if (isModalOpen($("sysapp-setup-overlay"))) {
      closeSysAppSetupModal();
    } else if (isModalOpen($("details-overlay"))) {
      closeDetails();
    } else if (isModalOpen($("inspector-overlay"))) {
      closeInspector();
    } else if (document.activeElement === $("search") && $("search").value) {
      e.preventDefault();
      clearSearch();
    }
    return;
  }
  if (isModalOpen($("welcome-overlay")) && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    const tag = document.activeElement?.tagName;
    if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !document.activeElement?.isContentEditable) {
      if (e.key === "ArrowRight" && welcomeStep < 3) {
        e.preventDefault();
        setWelcomeStep(welcomeStep + 1);
      } else if (e.key === "ArrowLeft" && welcomeStep > 0) {
        e.preventDefault();
        setWelcomeStep(welcomeStep - 1);
      }
    }
  }
});

/* 4-Step Welcome Tutorial Modal */
function markWelcomeCompleted() {
  settings.welcomeCompleted = true;
  if (api && typeof api.saveSettings === "function") {
    api.saveSettings({ welcomeCompleted: true }).then((saved) => {
      if (saved && typeof saved === "object") {
        settings = { ...settings, ...saved, welcomeCompleted: true };
      }
    }).catch(() => {});
  }
}

function syncWelcomeAppearanceUI() {
  const isLight = document.documentElement.dataset.theme === "light";
  const darkBtn = $("welcome-theme-dark");
  const lightBtn = $("welcome-theme-light");
  if (darkBtn && lightBtn) {
    darkBtn.classList.toggle("active", !isLight);
    darkBtn.setAttribute("aria-pressed", String(!isLight));
    lightBtn.classList.toggle("active", isLight);
    lightBtn.setAttribute("aria-pressed", String(isLight));
    syncSegmentedThumb(darkBtn.closest(".segmented"));
  }
  const mat = normalizeMaterial(document.documentElement.dataset.material);
  document.querySelectorAll("[data-welcome-material]").forEach((btn) => {
    const active = btn.dataset.welcomeMaterial === mat;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  const summary = $("welcome-appearance-summary");
  if (summary) {
    const meta = WINDOW_MATERIALS.find((item) => item.value === mat) || WINDOW_MATERIALS[0];
    summary.textContent = `${isLight ? "Light" : "Dark"} · ${meta.label}`;
  }
}

function setWelcomeStep(index) {
  const clamped = Math.max(0, Math.min(3, Number(index) || 0));
  welcomeStep = clamped;
  const sheet = $("welcome-overlay")?.querySelector(".welcome-sheet");
  if (sheet) {
    sheet.setAttribute("aria-labelledby", `welcome-title-${clamped}`);
  }
  const indicator = $("welcome-step-indicator");
  if (indicator) {
    indicator.textContent = `Step ${clamped + 1} of 4`;
  }
  document.querySelectorAll("[data-welcome-dot]").forEach((dot) => {
    const isCurrent = Number(dot.dataset.welcomeDot) === clamped;
    dot.classList.toggle("active", isCurrent);
    if (isCurrent) dot.setAttribute("aria-current", "step");
    else dot.removeAttribute("aria-current");
  });
  document.querySelectorAll("[data-welcome-step]").forEach((slide) => {
    const isActive = Number(slide.dataset.welcomeStep) === clamped;
    slide.hidden = !isActive;
    slide.classList.toggle("active", isActive);
  });
  const isLast = clamped === 3;
  const isFirst = clamped === 0;
  const skipBtn = $("btn-welcome-skip");
  const backBtn = $("btn-welcome-back");
  const nextBtn = $("btn-welcome-next");
  const mode2Btn = $("btn-welcome-mode2");
  const finishBtn = $("btn-welcome-finish");
  if (skipBtn) skipBtn.hidden = isLast;
  if (backBtn) backBtn.hidden = isFirst;
  if (nextBtn) nextBtn.hidden = isLast;
  if (mode2Btn) mode2Btn.hidden = !isLast;
  if (finishBtn) finishBtn.hidden = !isLast;
  if (isLast) {
    syncWelcomeAppearanceUI();
    requestAnimationFrame(() => syncSegmentedThumb($("welcome-theme-dark")?.closest(".segmented")));
  }
}

function openWelcomeModal(startStep = 0, triggerEl = null) {
  const overlay = $("welcome-overlay");
  if (!overlay) return;
  setWelcomeStep(startStep);
  syncWelcomeAppearanceUI();
  openModal(overlay, triggerEl);
  if (welcomeStep === 3) {
    requestAnimationFrame(() => syncSegmentedThumb($("welcome-theme-dark")?.closest(".segmented")));
  }
}

function closeWelcomeModal({ markComplete = true, restoreFocus = true } = {}) {
  if (markComplete) markWelcomeCompleted();
  closeModal($("welcome-overlay"), { restoreFocus });
}

$("welcome-close")?.addEventListener("click", () => closeWelcomeModal({ markComplete: true }));
$("btn-welcome-skip")?.addEventListener("click", () => closeWelcomeModal({ markComplete: true }));
$("btn-welcome-finish")?.addEventListener("click", () => closeWelcomeModal({ markComplete: true }));
$("welcome-overlay")?.addEventListener("click", (e) => {
  if (e.target === $("welcome-overlay")) closeWelcomeModal({ markComplete: true });
});
$("btn-welcome-back")?.addEventListener("click", () => {
  if (welcomeStep > 0) setWelcomeStep(welcomeStep - 1);
});
$("btn-welcome-next")?.addEventListener("click", () => {
  if (welcomeStep < 3) setWelcomeStep(welcomeStep + 1);
});
$("btn-welcome-mode2")?.addEventListener("click", () => {
  markWelcomeCompleted();
  closeModal($("welcome-overlay"), { restoreFocus: false });
  if (currentView !== "bottles") switchView("bottles");
  const safariApp = (sysAppsState.apps || []).find((a) => a.id === "com.apple.Safari") || DEFAULT_SYSTEM_APPS[0];
  openSysAppSetupModal({
    kind: "sysapp",
    id: safariApp.id,
    name: safariApp.name,
    iconKey: safariApp.iconKey || "safari",
    iconDataUrl: safariApp.iconDataUrl || null,
  }, $("btn-open-welcome"));
});
document.querySelectorAll("[data-welcome-dot]").forEach((dot) => {
  dot.addEventListener("click", () => setWelcomeStep(Number(dot.dataset.welcomeDot)));
});
$("welcome-theme-dark")?.addEventListener("click", () => setTheme("dark"));
$("welcome-theme-light")?.addEventListener("click", () => setTheme("light"));
document.querySelectorAll("[data-welcome-material]").forEach((btn) => {
  btn.addEventListener("click", () => setWindowMaterial(btn.dataset.welcomeMaterial));
});
$("btn-open-welcome")?.addEventListener("click", (e) => openWelcomeModal(0, e.currentTarget));
$("btn-empty-welcome")?.addEventListener("click", (e) => openWelcomeModal(0, e.currentTarget));

(async function init() {
  applyTheme(initialAppearance.theme || "dark");
  applyWindowMaterial(initialAppearance.windowMaterial || "mica");
  updateMaterialDescription();

  try {
    settings = await api.getSettings();
  } catch (err) {
    toast(`Could not load saved settings: ${cleanErr(err)}`, { isError: true });
  }
  applyTheme(settings.theme || "dark");
  applyWindowMaterial(settings.windowMaterial || "mica");
  applySidebarCollapsed(Boolean(settings.sidebarCollapsed));
  $("opt-desktop").checked = settings.createDesktopShortcut !== false;
  $("opt-startmenu").checked = settings.createStartMenuShortcut !== false;
  if ($("opt-auto-update")) $("opt-auto-update").checked = settings.autoCheckUpdates !== false;
  if ($("vm-keep-in-tray")) $("vm-keep-in-tray").checked = Boolean(settings.keepInTrayOnClose);
  renderOptionalRunnerSettings();
  renderSystemApps();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.documentElement.dataset.motionReady = "true";
      syncSegmentedThumbsIn(document);
    });
  });
  await Promise.all([refreshBottles(), refreshSystemStatus(), refreshSystemApps(), refreshWsmPasswordStatus(), refreshAppUpdateState()]);
  autoSyncWsmAppsIfRunning().catch(() => null);
  if (
    !initialAppearance.isSmoke &&
    !settings.welcomeCompleted &&
    allBottles.length === 0 &&
    !sysAppsState.provisioned &&
    !activeModal
  ) {
    openWelcomeModal(0);
  }
})();
