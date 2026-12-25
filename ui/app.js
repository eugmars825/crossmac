"use strict";

const api = window.crossmac;

let allBottles = [];
let currentView = "bottles";
let currentInspection = null;
let inspectorMode = "native";
let inspectorRunnerDet = null;
let currentDetailsBottle = null;
let installing = false;
let runningOptional = false;
let wsmDownloadInProgress = false;
let wsmHostProbing = false;
let settings = {
  theme: "dark",
  createDesktopShortcut: true,
  createStartMenuShortcut: true,
  sidebarCollapsed: false,
  optionalRunner: { enabled: false, provider: "auto", customCommand: "" },
};

let activeModal = null;
let activeModalTrigger = null;
let activeModalReleaseTrap = null;

const $ = (id) => document.getElementById(id);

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

function toast(message, { undoFn = null, isError = false, durationMs = 4500 } = {}) {
  const host = $("toast-host");
  // Cap active toasts so rapid actions never stack over compact viewports
  while (host.children.length >= (undoFn ? 2 : 1)) {
    const oldest = host.firstElementChild;
    if (oldest) oldest.remove();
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
      el.remove();
      try {
        await undoFn();
      } catch (err) {
        toast(`Undo failed: ${cleanErr(err)}`, { isError: true });
      }
    });
    el.appendChild(btn);
  }
  host.appendChild(el);
  setTimeout(() => el.remove(), durationMs);
}

function getFocusableIn(container) {
  return [...container.querySelectorAll(
    'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
  )].filter((el) => !el.hidden && el.offsetParent !== null);
}

function openModal(overlay, triggerEl = null) {
  if (activeModal && activeModal !== overlay) {
    closeModal(activeModal, { restoreFocus: false });
  }
  activeModal = overlay;
  activeModalTrigger = triggerEl || document.activeElement;
  overlay.hidden = false;
  overlay.setAttribute("aria-hidden", "false");
  requestAnimationFrame(() => overlay.classList.add("open"));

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
  overlay.classList.remove("open");
  overlay.setAttribute("aria-hidden", "true");
  overlay.hidden = true;
  if (activeModalReleaseTrap) {
    activeModalReleaseTrap();
    activeModalReleaseTrap = null;
  }
  const prevTrigger = activeModalTrigger;
  if (activeModal === overlay) {
    activeModal = null;
    activeModalTrigger = null;
  }
  if (restoreFocus && prevTrigger && typeof prevTrigger.focus === "function" && prevTrigger.isConnected) {
    prevTrigger.focus();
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
  const titles = { bottles: "Bottles", install: "Install App", settings: "Settings" };
  $("page-title").textContent = titles[view] || "CrossMac";
  $("search-wrap").hidden = view !== "bottles";
  if (view === "settings") {
    refreshSystemStatus();
    const cfg = getOptionalRunnerConfig();
    if (cfg.enabled && (cfg.provider === "auto" || cfg.provider === "wsm")) {
      probeWsmHostUI();
    }
  }
}

function updateSearchClearVisibility() {
  $("search-clear").hidden = $("search").value.length === 0;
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
  grid.innerHTML = filtered.map((b) => {
    const safeName = escapeHtml(b.name);
    const initial = escapeHtml((b.name || "M")[0].toUpperCase());
    const iconHtml = b.iconDataUrl
      ? `<img class="bottle-icon" src="${b.iconDataUrl}" alt="" width="48" height="48">`
      : `<div class="bottle-icon-fallback" aria-hidden="true">${initial}</div>`;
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
    return `
      <article class="bottle-card" data-id="${escapeHtml(b.id)}">
        <div class="bottle-head">
          ${iconHtml}
          <div class="bottle-title">
            <h2 title="${safeName}">${safeName}</h2>
            <div class="bottle-sub">v${escapeHtml(b.version)} · ${fmtBytes(b.diskBytes)} · ${escapeHtml(fmtRel(b.lastLaunchedAt))}</div>
          </div>
        </div>
        <div class="bottle-tags">${engineBadge}${shortcutBadge}</div>
        <div class="bottle-foot">
          <button class="btn btn-primary btn-launch" data-action="launch" type="button" aria-label="Launch ${safeName}">
            ${ICONS.play}<span>Launch</span>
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
    const bottle = allBottles.find((b) => b.id === id);
    const img = card.querySelector("img.bottle-icon");
    if (img) {
      img.addEventListener("error", () => {
        const fb = document.createElement("div");
        fb.className = "bottle-icon-fallback";
        fb.setAttribute("aria-hidden", "true");
        fb.textContent = (bottle?.name || "M")[0].toUpperCase();
        img.replaceWith(fb);
      }, { once: true });
    }

    card.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const action = btn.dataset.action;
        if (action === "launch") {
          const origHtml = btn.innerHTML;
          btn.disabled = true;
          btn.innerHTML = `<span>Launching...</span>`;
          try {
            const res = await api.launchBottle(id);
            if (res && res.ok === false) {
              toast(cleanErr(res.error || "Launch failed."), { isError: true });
            } else {
              toast(res?.mode === "external" ? `Ran ${bottle.name} via ${res.runner || "External Runner"}` : `Launched ${bottle.name}`);
            }
            setTimeout(() => refreshBottles({ silent: true }), 450);
          } catch (err) {
            toast(`Could not launch ${bottle.name}: ${cleanErr(err)}`, { isError: true });
          } finally {
            setTimeout(() => {
              if (btn.isConnected) {
                btn.disabled = false;
                btn.innerHTML = origHtml;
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
    toast(`Removed ${removed.name}`, {
      undoFn: async () => {
        await api.restoreBottle(removed.trashId, {
          desktop: removed.hadDesktop,
          startMenu: removed.hadStartMenu,
        });
        await refreshBottles({ silent: true });
        toast(`Restored ${removed.name}`);
      },
    });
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

  const note = $("det-mode-note");
  if (!supportsNative) {
    note.hidden = false;
    note.textContent = "Compiled macOS binary requires External Runner mode.";
  } else if (isExternal && !runnerEnabled) {
    note.hidden = false;
    note.textContent = "Enable Optional macOS-only runner in Settings before launching in External Runner mode.";
  } else if (!runnerEnabled) {
    note.hidden = false;
    note.textContent = "Optional VM / External Runner mode is off by default (requires heavy setup and multi-GB macOS image for WSM). Activate it in Settings only if this app needs it.";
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
  $("opt-runner-provider").value = cfg.provider;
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

function renderWsmCheckCard(label, state, detail) {
  const pillLabel = state === "ready" ? "Ready" : state === "warn" ? "Note" : state === "fail" ? "Needs setup" : "Checking...";
  const icon = state === "ready" ? ICONS.check : state === "warn" || state === "fail" ? ICONS.warn : "";
  return `
    <div class="wsm-check-item" data-state="${escapeHtml(state)}">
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
    grid.innerHTML = [
      renderWsmCheckCard("WHPX", res.whpxStatus, res.whpxDetail),
      renderWsmCheckCard("RAM", res.ramStatus, res.ramDetail),
      renderWsmCheckCard("Disk", res.diskStatus, res.diskDetail),
      renderWsmCheckCard("Vulkan / GPU", res.vulkanStatus, res.vulkanDetail),
    ].join("");

    if (res.wsm && res.wsm.available) {
      const appCount = Number(res.wsm.registeredAppCount || 0);
      const isEmbedded = res.wsm.source === "embedded";
      const srcLabel = isEmbedded ? "Built-in CrossMac Engine" : "Existing WSM Runtime";
      const doctorSummary = res.wsm.doctor
        ? `wsm doctor: WHPX ${res.wsm.doctor.whpx ? "ok" : "needs setup"}, Vulkan ${res.wsm.doctor.vulkan ? "ok" : "SVGA fallback"}.`
        : "Engine binaries detected.";

      if (!wsmDownloadInProgress) {
        dlBtn.classList.remove("btn-primary");
        dlBtn.classList.add("btn-secondary");
        dlLabel.textContent = isEmbedded ? "Update Built-in Engine" : "Install Built-in Engine Copy";
      }

      if (res.wsm.provisioned) {
        statusEl.textContent = `${srcLabel} ready. ${doctorSummary} Registered apps: ${appCount}.`;
        $("wsm-provision-panel").hidden = true;
        $("wsm-control-panel").hidden = false;
        syncBtn.disabled = false;
        syncBtn.textContent = appCount > 0 ? `Sync WSM Apps (${appCount})` : "Sync WSM Apps to Bottles";
        refreshWsmDaemonUI();
      } else {
        statusEl.textContent = `${srcLabel} installed. Provision macOS below to run native macOS-only apps without a separate WSM install.`;
        $("wsm-provision-panel").hidden = false;
        $("wsm-control-panel").hidden = true;
        syncBtn.disabled = true;
        syncBtn.textContent = "Sync WSM Apps to Bottles";
        checkExistingProvisioningUI();
      }
    } else {
      statusEl.textContent = res.overallReady
        ? "No separate WSM install needed. Install CrossMac's built-in portable engine (~122 MB), then provision macOS directly from Apple (~20 GB, ~40 to 60 min)."
        : "One or more requirements need attention above. Install CrossMac's built-in portable engine (~122 MB) after resolving them.";
      if (!wsmDownloadInProgress) {
        dlBtn.classList.remove("btn-secondary");
        dlBtn.classList.add("btn-primary");
        dlLabel.textContent = "Install Built-in macOS Engine (~122 MB)";
      }
      $("wsm-provision-panel").hidden = true;
      $("wsm-control-panel").hidden = true;
      syncBtn.disabled = true;
      syncBtn.textContent = "Sync WSM Apps to Bottles";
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
    if (det.wsm.available) {
      wsmStatus = det.wsm.source === "embedded"
        ? "ready (embedded)"
        : (det.wsm.launcherPath ? "found (wsmlaunch)" : "found");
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

  $("insp-config-runner").hidden = true;
  $("insp-config-runner").textContent = isMacOnly && !runnerCfg.enabled
    ? "Activate optional VM mode"
    : "Configure optional runner";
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

  // External Runner mode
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
  if ($("details-overlay").classList.contains("open")) {
    closeDetails();
  }
  currentInspection = null;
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
  $("insp-cancel").textContent = "Cancel";
  $("insp-config-runner").hidden = true;
  $("insp-choose-other").hidden = true;
  $("insp-run-optional").hidden = true;
  $("insp-run-optional").disabled = false;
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
      inspectorRunnerDet = await api.detectOptionalRunners().catch(() => null);
    }
    const defaultMode = info.compatibility === "macos-only" && getOptionalRunnerConfig().enabled
      ? "external"
      : "native";
    applyInspectorMode(defaultMode, { moveFocus: true });
  } catch (err) {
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

function closeInspector() {
  if (installing || runningOptional) return;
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

    updateInstallCaps(st);
  } catch (err) {
    $("settings-error-text").textContent = cleanErr(err);
    errEl.hidden = false;
    $("runtime-pill").dataset.status = "warn";
    $("runtime-label").textContent = "Status unavailable";
  }
}

// Wire navigation & shell controls
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});

$("sidebar-toggle").addEventListener("click", async () => {
  const next = !$("shell").classList.contains("collapsed");
  applySidebarCollapsed(next);
  try {
    settings = await api.saveSettings({ sidebarCollapsed: next });
  } catch (err) {
    toast(`Could not save sidebar preference: ${cleanErr(err)}`, { isError: true });
  }
});

const setTheme = async (theme) => {
  try {
    settings = await api.saveSettings({ theme });
    applyTheme(theme);
  } catch (err) {
    toast(`Could not save theme: ${cleanErr(err)}`, { isError: true });
  }
};
$("theme-dark").addEventListener("click", () => setTheme("dark"));
$("theme-light").addEventListener("click", () => setTheme("light"));
$("theme-compact-btn").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  setTheme(next);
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
$("det-launch").addEventListener("click", async () => {
  if (!currentDetailsBottle) return;
  const b = currentDetailsBottle;
  try {
    const res = await api.launchBottle(b.id);
    if (res && res.ok === false) {
      toast(cleanErr(res.error || "Launch failed."), { isError: true });
    } else {
      toast(res?.mode === "external" ? `Ran ${b.name} via ${res.runner || "External Runner"}` : `Launched ${b.name}`);
      closeDetails();
    }
    setTimeout(() => refreshBottles({ silent: true }), 450);
  } catch (err) {
    toast(`Could not launch ${b.name}: ${cleanErr(err)}`, { isError: true });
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

const updateDetShortcuts = async (changedInput) => {
  if (!currentDetailsBottle) return;
  const prevState = {
    desktop: Boolean(currentDetailsBottle.shortcuts?.desktop),
    startMenu: Boolean(currentDetailsBottle.shortcuts?.startMenu),
  };
  try {
    currentDetailsBottle = await api.toggleShortcuts(currentDetailsBottle.id, {
      desktop: $("det-desktop").checked,
      startMenu: $("det-startmenu").checked,
    });
    await refreshBottles({ silent: true });
  } catch (err) {
    $("det-desktop").checked = prevState.desktop;
    $("det-startmenu").checked = prevState.startMenu;
    toast(`Could not update shortcuts: ${cleanErr(err)}`, { isError: true });
    if (changedInput) changedInput.focus();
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

// Optional macOS-only runner settings (off by default)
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

$("opt-runner-provider").addEventListener("change", async (e) => {
  try {
    const saved = await saveOptionalRunner({ provider: e.currentTarget.value });
    if (saved.enabled) {
      await detectRunnersUI();
      if (saved.provider === "auto" || saved.provider === "wsm") {
        await probeWsmHostUI();
      }
    }
  } catch (err) {
    toast(`Could not save runner backend: ${cleanErr(err)}`, { isError: true });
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

let wsmProvPollTimer = null;

function stopWsmProvPoll() {
  if (wsmProvPollTimer) {
    clearTimeout(wsmProvPollTimer);
    wsmProvPollTimer = null;
  }
}

async function pollWsmProvisioningUI() {
  stopWsmProvPoll();
  const wrap = $("wsm-prov-progress");
  const fill = $("wsm-prov-fill");
  const meta = $("wsm-prov-meta");
  try {
    const s = await api.getWsmSetupProgress();
    if (!s || !s.state || s.state === "idle") return;
    wrap.hidden = false;
    const pct = Math.min(100, Math.max(0, Math.round(Number(s.percent || 0))));
    fill.style.width = `${Math.max(4, pct)}%`;
    meta.textContent = [s.title || s.state, s.detail || s.error || ""].filter(Boolean).join(": ");
    if (s.state === "ready") {
      toast("macOS runtime is ready");
      await probeWsmHostUI();
      return;
    }
    if (s.state === "failed") {
      toast(`macOS provisioning failed: ${s.error || "check WSM logs"}`, { isError: true });
      $("btn-wsm-provision").disabled = !$("wsm-accept-sla").checked;
      return;
    }
    wsmProvPollTimer = setTimeout(pollWsmProvisioningUI, 2000);
  } catch { /* ignore transient poll failure while service idle */ }
}

async function checkExistingProvisioningUI() {
  try {
    const snap = await api.getWsmDaemonStatus();
    if (snap && snap.serviceRunning && snap.setupProgress && snap.setupProgress.state && snap.setupProgress.state !== "idle") {
      pollWsmProvisioningUI();
    }
  } catch { /* read-only check */ }
}

window.addEventListener("beforeunload", stopWsmProvPoll);

$("wsm-accept-sla").addEventListener("change", (e) => {
  $("btn-wsm-provision").disabled = !e.currentTarget.checked;
});

$("btn-wsm-provision").addEventListener("click", async () => {
  const btn = $("btn-wsm-provision");
  if (!$("wsm-accept-sla").checked) return;
  btn.disabled = true;
  $("wsm-prov-progress").hidden = false;
  $("wsm-prov-fill").style.width = "4%";
  $("wsm-prov-meta").textContent = "Starting macOS provisioning inside CrossMac...";
  try {
    await api.beginWsmProvisioning({ licenseAccepted: true });
    toast("macOS provisioning started");
    pollWsmProvisioningUI();
  } catch (err) {
    btn.disabled = !$("wsm-accept-sla").checked;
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
  actionStatus.textContent = "Fetching portable macOS engine (powered by mxhm11cr/WSM)...";
  try {
    const res = await api.installBuiltInMacOsEngine();
    dlFill.style.width = "100%";
    dlLabel.textContent = res.verifiedSha256 ? `Engine v${res.version} Ready` : `Installed Engine v${res.version}`;
    actionStatus.textContent = `Installed built-in macOS engine v${res.version} inside CrossMac (no separate WSM install required).`;
    toast(`Installed built-in macOS engine v${res.version}`);
    await detectRunnersUI();
    await probeWsmHostUI();
  } catch (err) {
    dlFill.style.width = "0%";
    dlLabel.textContent = origLabel;
    const msg = cleanErr(err);
    actionStatus.textContent = `Install failed: ${msg}. You can retry or inspect WSM Official Releases below.`;
    toast(`Engine install failed: ${msg}`, { isError: true });
  } finally {
    wsmDownloadInProgress = false;
    dlBtn.disabled = false;
  }
});

async function refreshWsmDaemonUI() {
  const badge = $("wsm-vm-badge");
  const note = $("wsm-ctrl-note");
  const startBtn = $("btn-wsm-start");
  const sleepBtn = $("btn-wsm-sleep");
  const stopBtn = $("btn-wsm-stop");
  const applyBtn = $("btn-wsm-apply");
  const dmToggle = $("wsm-desktop-mode");
  const cpusSel = $("wsm-cpus");
  const ramSel = $("wsm-ram");
  const gfxSel = $("wsm-graphics");
  try {
    const snap = await api.getWsmDaemonStatus();
    if (!snap || !snap.serviceRunning) {
      badge.className = "badge badge-neutral";
      badge.textContent = "Service idle";
      note.textContent = "WSM service is idle (zero background RAM). Click Start VM or launch a WSM app to wake it.";
      startBtn.disabled = false;
      sleepBtn.disabled = true;
      stopBtn.disabled = true;
      applyBtn.disabled = true;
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
      ? `WSM service active (${ramMb} MB host RAM, ${winCount} open window${winCount === 1 ? "" : "s"}).`
      : "WSM service active. Resource and graphics changes apply at next VM start.";
    applyBtn.disabled = false;

    if (snap.desktopMode && typeof snap.desktopMode.enabled === "boolean") {
      dmToggle.checked = snap.desktopMode.enabled;
    }
    if (snap.resources) {
      const maxCpus = Number(snap.resources.max_cpus || 16);
      const maxMib = Number(snap.resources.max_mib || 32768);
      Array.from(cpusSel.options).forEach((opt) => { opt.disabled = Number(opt.value) > maxCpus; });
      Array.from(ramSel.options).forEach((opt) => { opt.disabled = Number(opt.value) > maxMib; });
      if (snap.resources.cpus) cpusSel.value = String(snap.resources.cpus);
      if (snap.resources.memory_mib) ramSel.value = String(snap.resources.memory_mib);
    }
    if (snap.graphics?.mode) {
      gfxSel.value = snap.graphics.mode;
    }
    return snap;
  } catch (err) {
    badge.className = "badge badge-neutral";
    badge.textContent = "Service idle";
    note.textContent = `Could not query WSM service: ${cleanErr(err)}`;
    return null;
  }
}

$("btn-wsm-start").addEventListener("click", async () => {
  const btn = $("btn-wsm-start");
  btn.disabled = true;
  try {
    await api.runWsmVmAction("start");
    toast("WSM macOS VM started");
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
    toast("WSM macOS VM paused");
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
    toast("WSM macOS VM stopped");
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
    toast("Opened Mac Desktop via WSM");
  } catch (err) {
    toast(`Could not open Mac Desktop: ${cleanErr(err)}`, { isError: true });
  } finally {
    btn.disabled = false;
    await refreshWsmDaemonUI();
  }
});

$("wsm-desktop-mode").addEventListener("change", async (e) => {
  const input = e.currentTarget;
  try {
    await api.setWsmDesktopMode({ enabled: input.checked });
    toast(input.checked ? "WSM Mac Mode enabled" : "WSM Mac Mode disabled");
  } catch (err) {
    input.checked = !input.checked;
    toast(`Could not toggle Mac Mode: ${cleanErr(err)}`, { isError: true });
  }
});

$("btn-wsm-apply").addEventListener("click", async () => {
  const btn = $("btn-wsm-apply");
  btn.disabled = true;
  try {
    const resOut = await api.saveWsmResources({
      cpus: Number($("wsm-cpus").value),
      memoryMib: Number($("wsm-ram").value),
    });
    await api.saveWsmGraphics({ mode: $("wsm-graphics").value });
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
  actionStatus.textContent = "Syncing registered WSM apps into CrossMac Bottles...";
  try {
    const res = await api.syncWsmApps();
    await refreshBottles({ silent: true });
    const skippedNote = res.skippedNative > 0 ? ` (${res.skippedNative} native kept native)` : "";
    const msg = `Synced ${res.synced} new and ${res.updated} updated WSM apps${skippedNote}.`;
    actionStatus.textContent = msg;
    toast(msg);
  } catch (err) {
    const msg = cleanErr(err);
    actionStatus.textContent = `Sync failed: ${msg}`;
    toast(`WSM sync failed: ${msg}`, { isError: true });
  } finally {
    syncBtn.disabled = false;
  }
});

api.onWsmDownloadProgress((p) => {
  if (!wsmDownloadInProgress || !p) return;
  const dlFill = $("wsm-dl-fill");
  const dlLabel = $("wsm-dl-label");
  const pct = Math.min(100, Math.max(0, Number(p.percent || 0)));
  dlFill.style.width = `${Math.max(4, pct)}%`;
  if (p.phase === "verifying") {
    dlLabel.textContent = "Verifying SHA-256...";
  } else if (p.phase === "extracting") {
    dlLabel.textContent = "Extracting engine...";
  } else if (p.phase === "ready" || p.phase === "verified") {
    dlLabel.textContent = `Engine v${p.version || ""} Ready`.trim();
  } else {
    dlLabel.textContent = `Downloading Engine v${p.version || ""} (${pct}%)...`;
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
  closeInspector();
  switchView("settings");
  const target = $("opt-runner-enabled");
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.focus();
});

$("insp-run-optional").addEventListener("click", async () => {
  if (!currentInspection || runningOptional) return;
  runningOptional = true;
  const runBtn = $("insp-run-optional");
  const origText = runBtn.textContent;
  runBtn.disabled = true;
  runBtn.textContent = "Running...";
  $("insp-cancel").disabled = true;
  $("insp-close").disabled = true;
  $("insp-error").hidden = true;
  $("insp-runner-log").hidden = false;
  $("insp-runner-log").textContent = "Starting optional runner...\n";
  try {
    if (currentInspection.compatibility === "macos-only") {
      await api.installExternalBottle(currentInspection.sourcePath, {
        desktopShortcut: $("insp-desktop").checked,
        startMenuShortcut: $("insp-startmenu").checked,
      });
      await refreshBottles({ silent: true });
    }
    const res = await api.runOptionalRunner(currentInspection.sourcePath);
    if (!res.ok) {
      $("insp-error").hidden = false;
      $("insp-error").textContent = res.error || `Optional runner exited with code ${res.code}.`;
    } else {
      toast(`Completed via ${res.runner || "optional runner"}`);
    }
  } catch (err) {
    $("insp-error").hidden = false;
    $("insp-error").textContent = cleanErr(err);
  } finally {
    runningOptional = false;
    $("insp-cancel").disabled = false;
    $("insp-close").disabled = false;
    runBtn.disabled = false;
    runBtn.textContent = origText;
  }
});

// Progress and open-file hooks
api.onInstallProgress(({ percent, message }) => {
  if (!installing) return;
  $("insp-fill").style.width = `${Math.min(100, Math.max(0, percent))}%`;
  $("insp-install-label").textContent = message || `Installing ${percent}%...`;
});

api.onOpenFile((filePath) => {
  openInspectorForPath(filePath);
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

// Keyboard shortcuts
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    if (!activeModal) {
      e.preventDefault();
      if (currentView !== "bottles") switchView("bottles");
      $("search").focus();
      $("search").select();
    }
    return;
  }
  if (e.key === "Escape") {
    if ($("details-overlay").classList.contains("open")) {
      closeDetails();
    } else if ($("inspector-overlay").classList.contains("open")) {
      closeInspector();
    } else if (document.activeElement === $("search") && $("search").value) {
      e.preventDefault();
      clearSearch();
    }
  }
});

// Init
(async function init() {
  try {
    settings = await api.getSettings();
  } catch (err) {
    toast(`Could not load saved settings: ${cleanErr(err)}`, { isError: true });
  }
  applyTheme(settings.theme || "dark");
  applySidebarCollapsed(Boolean(settings.sidebarCollapsed));
  $("opt-desktop").checked = settings.createDesktopShortcut !== false;
  $("opt-startmenu").checked = settings.createStartMenuShortcut !== false;
  renderOptionalRunnerSettings();
  await Promise.all([refreshBottles(), refreshSystemStatus()]);
})();
