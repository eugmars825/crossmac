"use strict";

const fs = require("node:fs");
const path = require("node:path");

function readAsarHeader(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    throw new Error("Invalid ASAR archive (too small)");
  }
  // Chromium Pickle: [uint32(4), uint32(headerPickleSize), uint32(headerPayloadSize), uint32(strLen), json...]
  const headerPickleSize = buf.readUInt32LE(4);
  const strLen = buf.readUInt32LE(12);
  if (16 + strLen > buf.length) {
    throw new Error("Truncated ASAR header");
  }
  const jsonText = buf.subarray(16, 16 + strLen).toString("utf8");
  const header = JSON.parse(jsonText);
  const dataStart = 8 + headerPickleSize;
  return { header, dataStart };
}

function readAsarFile(buf, header, dataStart, relPath) {
  const parts = relPath.replace(/\\/g, "/").split("/").filter(Boolean);
  let node = header;
  for (const part of parts) {
    if (!node || !node.files || !Object.prototype.hasOwnProperty.call(node.files, part)) {
      return null;
    }
    node = node.files[part];
  }
  if (!node || node.files || node.unpacked) return null;
  const off = Number(node.offset);
  const size = Number(node.size);
  if (!Number.isFinite(off) || !Number.isFinite(size) || dataStart + off + size > buf.length) {
    return null;
  }
  return buf.subarray(dataStart + off, dataStart + off + size);
}

function listAsarFiles(header) {
  const out = [];
  function walk(node, prefix) {
    if (!node || !node.files) return;
    for (const [name, entry] of Object.entries(node.files)) {
      const p = prefix ? `${prefix}/${name}` : name;
      if (entry.files) {
        walk(entry, p);
      } else {
        out.push({ path: p, size: Number(entry.size || 0), unpacked: Boolean(entry.unpacked) });
      }
    }
  }
  walk(header, "");
  return out;
}

function extractAsar(asarPathOrBuf, destDir, options = {}) {
  const skipDarwinNative = options.skipDarwinNative !== false;
  const buf = Buffer.isBuffer(asarPathOrBuf) ? asarPathOrBuf : fs.readFileSync(asarPathOrBuf);
  const { header, dataStart } = readAsarHeader(buf);
  fs.mkdirSync(destDir, { recursive: true });

  let extractedCount = 0;
  const skippedNative = [];

  function walk(node, relDir) {
    if (!node || !node.files) return;
    for (const [name, entry] of Object.entries(node.files)) {
      const rel = relDir ? `${relDir}/${name}` : name;
      const target = path.join(destDir, ...rel.split("/"));
      if (entry.files) {
        fs.mkdirSync(target, { recursive: true });
        walk(entry, rel);
      } else if (entry.unpacked) {
        // Handled separately when app.asar.unpacked is copied
      } else {
        if (skipDarwinNative && /\.(node|dylib|so)$/i.test(name)) {
          skippedNative.push(rel);
          continue;
        }
        const off = Number(entry.offset);
        const size = Number(entry.size);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, buf.subarray(dataStart + off, dataStart + off + size));
        extractedCount++;
      }
    }
  }

  walk(header, "");
  return { extractedCount, skippedNative };
}

module.exports = { readAsarHeader, readAsarFile, listAsarFiles, extractAsar };
