"use strict";

// Pure Electron Tray menu template builder for Parallels Coherence-style controls.

const DEFAULT_PINNED_FALLBACK = [
  { id: "com.apple.Safari", name: "Safari" },
  { id: "com.apple.finder", name: "Finder" },
  { id: "com.apple.AppStore", name: "App Store" },
  { id: "com.apple.systempreferences", name: "System Settings" },
];

function formatTrayStatusLabel({ snapshot, provisioned }) {
  if (!provisioned) {
    return "CrossMac · Zero-VM Mode";
  }
  if (!snapshot || !snapshot.serviceRunning) {
    return "CrossMac · macOS Idle";
  }
  const st = String(snapshot.vm?.state || "stopped").toLowerCase();
  if (st === "paused" || st === "sleeping") {
    return "CrossMac · macOS Paused (0% CPU)";
  }
  if (st === "running" || st === "ready" || st === "waiting_for_guest") {
    const modeLabel = snapshot.desktopMode?.enabled ? "Mac Desktop" : "Coherence";
    return st === "waiting_for_guest"
      ? "CrossMac · macOS Booting"
      : `CrossMac · macOS Ready (${modeLabel})`;
  }
  return "CrossMac · macOS Stopped";
}

function buildTrayTemplate({
  snapshot = null,
  provisioned = false,
  passwordAvailable = false,
  pinnedApps = null,
  sharedFolderPath = "",
  handlers = {},
} = {}) {
  const noop = () => {};
  const onShow = handlers.showWindow || noop;
  const onQuit = handlers.quit || noop;
  const onSetDesktopMode = handlers.setDesktopMode || noop;
  const onOpenDesktop = handlers.openDesktop || noop;
  const onVmAction = handlers.vmAction || noop;
  const onSetShare = handlers.setShare || noop;
  const onOpenSharedFolder = handlers.openSharedFolder || noop;
  const onRevealInFinder = handlers.revealInFinder || noop;
  const onCopyPassword = handlers.copyPassword || noop;
  const onLaunchApp = handlers.launchApp || noop;
  const onRestartEngine = handlers.restartEngine || noop;

  const template = [
    {
      label: formatTrayStatusLabel({ snapshot, provisioned }),
      enabled: false,
    },
  ];

  if (provisioned && snapshot?.serviceRunning && snapshot?.engineOutdated) {
    template.push(
      { type: "separator" },
      {
        label: "Restart Engine (Update Available)",
        click: () => onRestartEngine(),
      }
    );
  }

  if (provisioned) {
    const running = Boolean(snapshot?.serviceRunning);
    const vmState = String(snapshot?.vm?.state || "stopped").toLowerCase();
    const isRunning = running && (vmState === "running" || vmState === "ready" || vmState === "waiting_for_guest");
    const isPaused = running && (vmState === "paused" || vmState === "sleeping");
    const desktopMode = Boolean(snapshot?.desktopMode?.enabled);
    const shareEnabled = snapshot?.share ? Boolean(snapshot.share.enabled) : true;

    template.push(
      { type: "separator" },
      {
        label: "Coherence Mode (Separate Windows)",
        type: "radio",
        checked: !desktopMode,
        click: () => onSetDesktopMode(false),
      },
      {
        label: "Mac Desktop Mode (Full Window)",
        type: "radio",
        checked: desktopMode,
        click: () => onSetDesktopMode(true),
      },
      {
        label: "Open Mac Desktop",
        click: () => onOpenDesktop(),
      },
      { type: "separator" },
      {
        label: "Pause VM (0% CPU)",
        enabled: isRunning,
        click: () => onVmAction("sleep"),
      },
      {
        label: "Resume / Start VM",
        enabled: !isRunning,
        click: () => onVmAction("start"),
      },
      {
        label: "Stop VM",
        enabled: isRunning || isPaused,
        click: () => onVmAction("stop"),
      },
      { type: "separator" },
      {
        label: "Share Windows Drives (~/Windows)",
        type: "checkbox",
        checked: shareEnabled,
        click: (menuItem) => onSetShare(Boolean(menuItem?.checked)),
      },
      {
        label: "Open Shared Folder",
        enabled: Boolean(sharedFolderPath),
        click: () => onOpenSharedFolder(),
      },
      {
        label: "Open ~/Windows in Finder",
        enabled: shareEnabled,
        click: () => onRevealInFinder(),
      }
    );

    if (passwordAvailable) {
      template.push({
        label: "Copy macOS Password (wsm)",
        click: () => onCopyPassword(),
      });
    }

    const rawApps = Array.isArray(pinnedApps) && pinnedApps.length > 0
      ? pinnedApps
      : DEFAULT_PINNED_FALLBACK;
    const seen = new Set();
    const cleanApps = [];
    for (const app of rawApps) {
      if (!app || typeof app !== "object") continue;
      const id = String(app.id || app.bundleId || "").trim();
      const name = String(app.name || id).trim();
      if (!id || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      cleanApps.push({ id, name });
      if (cleanApps.length >= 8) break;
    }

    if (cleanApps.length > 0) {
      template.push({ type: "separator" });
      template.push({
        label: "Pinned Mac Apps",
        submenu: cleanApps.map((app) => ({
          label: app.name,
          click: () => onLaunchApp(app),
        })),
      });
    }
  }

  template.push(
    { type: "separator" },
    {
      label: "Show CrossMac",
      click: () => onShow(),
    },
    {
      label: "Quit CrossMac",
      click: () => onQuit(),
    }
  );

  return template;
}

module.exports = {
  formatTrayStatusLabel,
  buildTrayTemplate,
};
