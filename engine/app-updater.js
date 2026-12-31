"use strict";

const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");

const paths = require("./paths");

const CURRENT_VERSION = String(require("../package.json").version || "0.0.0").trim();
const CROSSMAC_USER_AGENT = `CrossMac/${CURRENT_VERSION}`;
const CROSSMAC_RELEASES_API = "https://api.github.com/repos/eugmars825/crossmac/releases/latest";
const CROSSMAC_RELEASES_PAGE = "https://github.com/eugmars825/crossmac/releases";
const CROSSMAC_DOWNLOAD_PREFIX = "https://github.com/eugmars825/crossmac/releases/download/";
const ALLOWED_UPDATE_HOSTS = new Set([
  "api.github.com",
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
]);

const RELEASE_TAG_URL_RE = /^https:\/\/github\.com\/eugmars825\/crossmac\/releases\/tag\/[0-9A-Za-z._-]+$/;
const JSON_TIMEOUT_MS = 10_000;
const DOWNLOAD_TIMEOUT_MS = 240_000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const PROGRESS_THROTTLE_MS = 100;

function normalizeVersion(raw) {
  return String(raw || "").trim().replace(/^[vV]+/, "");
}

function parseSemver(raw) {
  const cleaned = normalizeVersion(raw).split("+", 1)[0];
  const match = cleaned.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2] || 0),
    patch: Number(match[3] || 0),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

function compareVersions(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    const na = normalizeVersion(a);
    const nb = normalizeVersion(b);
    if (na === nb) return 0;
    return na < nb ? -1 : 1;
  }
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;
    const idA = aPre[i];
    const idB = bPre[i];
    if (idA === idB) continue;
    const numA = /^\d+$/.test(idA);
    const numB = /^\d+$/.test(idB);
    if (numA && numB) {
      const nA = Number(idA);
      const nB = Number(idB);
      if (nA !== nB) return nA < nB ? -1 : 1;
      continue;
    }
    if (numA !== numB) return numA ? -1 : 1;
    return idA < idB ? -1 : 1;
  }
  return 0;
}

function isAllowedReleaseUrl(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!url) return false;
  if (url === CROSSMAC_RELEASES_PAGE) return true;
  if (!RELEASE_TAG_URL_RE.test(url)) return false;
  const tag = url.slice(`${CROSSMAC_RELEASES_PAGE}/tag/`.length);
  if (!tag || tag === "." || tag === ".." || tag.includes("..")) return false;
  return true;
}

function isLoopbackHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  return h === "127.0.0.1" || h === "localhost";
}

function validateUpdateUrl(rawUrl, { allowTestOrigin = false } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ""));
  } catch {
    throw new Error("Invalid update server URL.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Refusing update URL with embedded credentials.");
  }
  const host = parsed.hostname.toLowerCase();
  if (allowTestOrigin && (parsed.protocol === "http:" || parsed.protocol === "https:") && isLoopbackHost(host)) {
    return parsed;
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Refusing non-HTTPS update URL: ${parsed.protocol}`);
  }
  if (!ALLOWED_UPDATE_HOSTS.has(host)) {
    throw new Error(`Refusing update host outside allowlist: ${host}`);
  }
  return parsed;
}

function validateAssetUrl(rawUrl, { allowTestOrigin = false } = {}) {
  const url = String(rawUrl || "").trim();
  if (!url) throw new Error("Missing release asset download URL.");
  const parsed = validateUpdateUrl(url, { allowTestOrigin });
  if (!allowTestOrigin && !parsed.href.startsWith(CROSSMAC_DOWNLOAD_PREFIX)) {
    throw new Error("Refusing CrossMac update asset outside official GitHub Releases.");
  }
  return parsed.href;
}

function parseSha256ForFile(text, fileName) {
  const target = path.basename(String(fileName || "").trim()).toLowerCase();
  if (!target || !text) return null;
  const lines = String(text).split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    let entryName = match[2].trim();
    if (entryName.startsWith("./") || entryName.startsWith(".\\")) {
      entryName = entryName.slice(2);
    }
    if (entryName.toLowerCase() === target) {
      return hash;
    }
  }
  return null;
}

function sanitizeReleaseNotes(rawNotes, maxLen = 500) {
  const text = String(rawNotes || "")
    .replace(/\r\n/g, "\n")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "- ")
    .replace(/[*_~`]+/g, "")
    .replace(/\u2014/g, ", ")
    .replace(/\u2013/g, "-")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen).replace(/\s+\S*$/, "").trim();
  return `${cut || text.slice(0, maxLen).trim()}...`;
}

function requestWithRedirects(rawUrl, {
  headers = {},
  timeoutMs = JSON_TIMEOUT_MS,
  allowTestOrigin = false,
  signal = null,
  maxRedirects = MAX_REDIRECTS,
} = {}) {
  const doRequest = (targetUrl, remaining) => new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Update request canceled."));
      return;
    }
    let parsed;
    try {
      parsed = validateUpdateUrl(targetUrl, { allowTestOrigin });
    } catch (err) {
      reject(err);
      return;
    }

    const client = parsed.protocol === "http:" ? http : https;
    let settled = false;
    let onAbort = null;

    const cleanupAbort = () => {
      if (signal && onAbort) {
        signal.removeEventListener("abort", onAbort);
        onAbort = null;
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanupAbort();
      reject(err);
    };

    const req = client.get(parsed, {
      headers: {
        "User-Agent": CROSSMAC_USER_AGENT,
        ...headers,
      },
    }, (res) => {
      const code = Number(res.statusCode || 0);
      if (REDIRECT_STATUSES.has(code) && res.headers.location) {
        res.resume();
        cleanupAbort();
        if (remaining <= 0) {
          fail(new Error("Too many redirects while contacting CrossMac release server."));
          return;
        }
        let nextUrl;
        try {
          nextUrl = new URL(res.headers.location, parsed).href;
        } catch {
          fail(new Error("Invalid redirect location from release server."));
          return;
        }
        settled = true;
        doRequest(nextUrl, remaining - 1).then(resolve, reject);
        return;
      }
      if (code < 200 || code >= 300) {
        res.resume();
        fail(new Error(`Update server responded with HTTP ${code}.`));
        return;
      }
      if (settled) {
        res.resume();
        return;
      }
      settled = true;
      cleanupAbort();
      resolve(res);
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("Update request timed out."));
    });

    req.on("error", (err) => {
      fail(signal?.aborted ? new Error("Update request canceled.") : err);
    });

    if (signal) {
      onAbort = () => {
        req.destroy(new Error("Update request canceled."));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });

  return doRequest(rawUrl, maxRedirects);
}

async function fetchText(rawUrl, opts = {}) {
  const res = await requestWithRedirects(rawUrl, opts);
  return new Promise((resolve, reject) => {
    const signal = opts.signal || null;
    const chunks = [];
    let settled = false;
    const cleanup = () => {
      if (signal && onAbort) {
        signal.removeEventListener("abort", onAbort);
        onAbort = null;
      }
    };
    let onAbort = null;
    if (signal) {
      if (signal.aborted) {
        res.destroy();
        reject(new Error("Update request canceled."));
        return;
      }
      onAbort = () => {
        res.destroy(new Error("Update request canceled."));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
    res.on("data", (chunk) => chunks.push(chunk));
    res.on("end", () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    res.on("error", (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(signal?.aborted ? new Error("Update request canceled.") : err);
    });
  });
}

function normalizeAsset(rawAsset, { allowTestOrigin = false } = {}) {
  if (!rawAsset || typeof rawAsset !== "object") return null;
  const rawName = String(rawAsset.name || "").trim();
  const name = path.basename(rawName);
  const url = String(rawAsset.browser_download_url || rawAsset.url || "").trim();
  if (!name || !url) return null;
  const safeUrl = validateAssetUrl(url, { allowTestOrigin });
  return {
    name,
    url: safeUrl,
    size: Number(rawAsset.size || 0),
  };
}

async function checkForCrossMacUpdate({
  currentVersion = CURRENT_VERSION,
  apiUrl = CROSSMAC_RELEASES_API,
  allowTestOrigin = false,
  signal = null,
} = {}) {
  const text = await fetchText(apiUrl, {
    headers: { Accept: "application/vnd.github+json" },
    timeoutMs: JSON_TIMEOUT_MS,
    allowTestOrigin,
    signal,
  });

  let release;
  try {
    release = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON response from GitHub Releases.");
  }
  if (!release || typeof release !== "object") {
    throw new Error("Unexpected release payload from GitHub Releases.");
  }
  if (release.draft === true) {
    throw new Error("Latest release is a draft and cannot be installed.");
  }

  const tagName = String(release.tag_name || "").trim();
  const latestVersion = normalizeVersion(tagName || release.name);
  if (!latestVersion) {
    throw new Error("Latest release does not specify a valid version.");
  }

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const rawSetup = assets.find((a) => a && typeof a.name === "string" && /-win-x64-Setup\.exe$/i.test(a.name))
    || assets.find((a) => a && typeof a.name === "string" && /setup.*\.exe$/i.test(a.name))
    || null;
  const rawPortable = assets.find((a) => a && typeof a.name === "string" && /-win-x64-Portable\.zip$/i.test(a.name)) || null;
  const rawChecksum = assets.find((a) => a && typeof a.name === "string" && /SHA256SUMS.*\.txt$/i.test(a.name)) || null;

  const setupAsset = normalizeAsset(rawSetup, { allowTestOrigin });
  const portableAsset = normalizeAsset(rawPortable, { allowTestOrigin });
  const checksumAsset = normalizeAsset(rawChecksum, { allowTestOrigin });

  const normCurrent = normalizeVersion(currentVersion);
  const updateAvailable = compareVersions(latestVersion, normCurrent) > 0;
  const releaseUrl = isAllowedReleaseUrl(release.html_url)
    ? String(release.html_url).trim()
    : CROSSMAC_RELEASES_PAGE;

  return {
    ok: true,
    currentVersion: normCurrent,
    latestVersion,
    tagName,
    updateAvailable,
    releaseUrl,
    publishedAt: String(release.published_at || ""),
    notes: sanitizeReleaseNotes(release.body, 500),
    setupAsset,
    portableAsset,
    checksumAsset,
    checkedAt: Date.now(),
  };
}

function validateSafeExeName(rawName) {
  const s = String(rawName || "").trim();
  if (!s) throw new Error("Missing installer filename.");
  if (s === "." || s === ".." || s.includes("..") || /[\\/:\0]/.test(s)) {
    throw new Error("Invalid installer filename.");
  }
  const base = path.basename(s);
  if (base !== s || !/\.exe$/i.test(base)) {
    throw new Error("Installer asset must be a safe .exe file.");
  }
  return base;
}

async function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex").toLowerCase()));
  });
}

function unlinkQuietly(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch { /* ignore cleanup errors */ }
}

function replaceFileSync(partPath, finalPath) {
  try {
    fs.renameSync(partPath, finalPath);
  } catch (err) {
    const code = err?.code || "";
    if (code === "EEXIST" || code === "EPERM" || code === "EACCES") {
      unlinkQuietly(finalPath);
      fs.renameSync(partPath, finalPath);
      return;
    }
    throw err;
  }
}

async function downloadCrossMacUpdate({
  releaseInfo,
  destDir = path.join(paths.getHome(), "updates"),
  onProgress = () => {},
  allowTestOrigin = false,
  signal = null,
} = {}) {
  const setupAsset = releaseInfo?.setupAsset;
  if (!setupAsset || !setupAsset.url) {
    throw new Error("No Windows installer asset is available for this release.");
  }
  const fileName = validateSafeExeName(setupAsset.name);
  const setupUrl = validateAssetUrl(setupAsset.url, { allowTestOrigin });
  const version = normalizeVersion(releaseInfo?.latestVersion || releaseInfo?.tagName || "");

  let expectedSha256 = null;
  if (releaseInfo?.checksumAsset?.url) {
    const checksumUrl = validateAssetUrl(releaseInfo.checksumAsset.url, { allowTestOrigin });
    const checksumText = await fetchText(checksumUrl, {
      timeoutMs: JSON_TIMEOUT_MS,
      allowTestOrigin,
      signal,
    });
    expectedSha256 = parseSha256ForFile(checksumText, fileName);
    if (!expectedSha256) {
      throw new Error("Release checksum file does not list this installer.");
    }
  }

  fs.mkdirSync(destDir, { recursive: true });
  const finalPath = path.join(destDir, fileName);
  const partPath = `${finalPath}.part`;

  if (expectedSha256 && fs.existsSync(finalPath)) {
    try {
      const stat = fs.lstatSync(finalPath);
      if (stat.isFile()) {
        const existingHash = await computeFileSha256(finalPath);
        if (existingHash === expectedSha256) {
          onProgress({
            phase: "ready",
            percent: 100,
            receivedBytes: stat.size,
            totalBytes: stat.size,
            version,
          });
          return {
            ok: true,
            version,
            filePath: finalPath,
            fileName,
            sha256: expectedSha256,
            verifiedSha256: true,
            sizeBytes: stat.size,
            reusedDownload: true,
          };
        }
      }
    } catch { /* fall through to re-download */ }
  }

  if (signal?.aborted) {
    throw new Error("Update download canceled.");
  }

  unlinkQuietly(partPath);

  const res = await requestWithRedirects(setupUrl, {
    timeoutMs: DOWNLOAD_TIMEOUT_MS,
    allowTestOrigin,
    signal,
  });

  const headerTotal = Number(res.headers["content-length"] || 0);
  const totalBytes = headerTotal > 0 ? headerTotal : Number(setupAsset.size || 0);
  let receivedBytes = 0;
  let lastProgressAt = 0;
  const hash = crypto.createHash("sha256");

  try {
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(partPath);
      let settled = false;
      let onAbort = null;

      const cleanup = () => {
        if (signal && onAbort) {
          signal.removeEventListener("abort", onAbort);
          onAbort = null;
        }
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        try { res.destroy(); } catch { /* ignore */ }
        try { out.destroy(); } catch { /* ignore */ }
        reject(err);
      };

      if (signal) {
        if (signal.aborted) {
          fail(new Error("Update download canceled."));
          return;
        }
        onAbort = () => fail(new Error("Update download canceled."));
        signal.addEventListener("abort", onAbort, { once: true });
      }

      res.on("data", (chunk) => {
        receivedBytes += chunk.length;
        hash.update(chunk);
        const now = Date.now();
        if (now - lastProgressAt >= PROGRESS_THROTTLE_MS || (totalBytes > 0 && receivedBytes >= totalBytes)) {
          lastProgressAt = now;
          const pct = totalBytes > 0
            ? Math.max(1, Math.min(92, Math.round((receivedBytes / totalBytes) * 92)))
            : 1;
          onProgress({
            phase: "downloading",
            percent: pct,
            receivedBytes,
            totalBytes,
            version,
          });
        }
      });

      res.on("error", (err) => {
        fail(signal?.aborted ? new Error("Update download canceled.") : err);
      });
      out.on("error", fail);
      out.on("finish", () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      });

      res.pipe(out);
    });

    onProgress({
      phase: "verifying",
      percent: 95,
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      version,
    });

    const sha256 = hash.digest("hex").toLowerCase();
    if (expectedSha256 && sha256 !== expectedSha256) {
      unlinkQuietly(partPath);
      throw new Error("SHA-256 verification failed for CrossMac installer.");
    }

    replaceFileSync(partPath, finalPath);
    const stat = fs.statSync(finalPath);

    onProgress({
      phase: "ready",
      percent: 100,
      receivedBytes: stat.size,
      totalBytes: stat.size,
      version,
    });

    return {
      ok: true,
      version,
      filePath: finalPath,
      fileName,
      sha256,
      verifiedSha256: Boolean(expectedSha256),
      sizeBytes: stat.size,
      reusedDownload: false,
    };
  } catch (err) {
    unlinkQuietly(partPath);
    throw err;
  }
}

function isStrictlyInsideDir(parentDir, candidatePath) {
  const rootResolved = path.resolve(parentDir);
  const candResolved = path.resolve(candidatePath);
  const rel = path.relative(rootResolved, candResolved);
  if (!rel || rel === "." || rel === "..") return false;
  if (rel.startsWith(`..${path.sep}`) || rel === ".." || path.isAbsolute(rel)) return false;
  return true;
}

function launchCrossMacInstaller(filePath, {
  updatesDir = path.join(paths.getHome(), "updates"),
  spawnFn = spawn,
} = {}) {
  const raw = String(filePath || "").trim();
  if (!raw) throw new Error("Missing installer path.");
  const resolved = path.resolve(raw);
  if (!/\.exe$/i.test(resolved)) {
    throw new Error("Installer must be an .exe file.");
  }
  if (!isStrictlyInsideDir(updatesDir, resolved)) {
    throw new Error("Refusing to launch installer outside the CrossMac updates directory.");
  }
  if (!fs.existsSync(resolved)) {
    throw new Error("Downloaded installer file does not exist.");
  }
  const stat = fs.lstatSync(resolved);
  if (!stat.isFile()) {
    throw new Error("Installer path is not a regular file.");
  }
  const realRoot = fs.existsSync(updatesDir) ? fs.realpathSync(updatesDir) : path.resolve(updatesDir);
  const realFile = fs.realpathSync(resolved);
  if (!isStrictlyInsideDir(realRoot, realFile)) {
    throw new Error("Refusing to launch installer that resolves outside the updates directory.");
  }

  const proc = spawnFn(resolved, [], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  proc?.on?.("error", () => {});
  proc?.unref?.();

  return { ok: true, launched: true, filePath: resolved };
}

module.exports = {
  CURRENT_VERSION,
  CROSSMAC_USER_AGENT,
  CROSSMAC_RELEASES_API,
  CROSSMAC_RELEASES_PAGE,
  CROSSMAC_DOWNLOAD_PREFIX,
  ALLOWED_UPDATE_HOSTS,
  normalizeVersion,
  compareVersions,
  isAllowedReleaseUrl,
  parseSha256ForFile,
  checkForCrossMacUpdate,
  downloadCrossMacUpdate,
  launchCrossMacInstaller,
};
