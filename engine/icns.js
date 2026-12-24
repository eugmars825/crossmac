"use strict";

// Pure-JS Apple .icns parser & Vista+ PNG-in-ICO builder.

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// Ordered roughly largest to smallest preferred representation
const PREFERRED_TAGS = ["ic10", "ic09", "ic14", "ic08", "ic13", "ic07", "ic12", "ic11", "icp6", "icp5", "icp4"];
const TAG_SIZES = {
  ic10: 1024, ic09: 512, ic14: 512, ic08: 256, ic13: 256,
  ic07: 128, ic12: 64, ic11: 32, icp6: 64, icp5: 32, icp4: 16,
};

function parsePngChunks(icnsBuf) {
  const found = {};
  if (!Buffer.isBuffer(icnsBuf) || icnsBuf.length < 16) return found;
  if (icnsBuf.subarray(0, 4).toString("ascii") !== "icns") return found;

  let pos = 8;
  while (pos + 8 <= icnsBuf.length) {
    const tag = icnsBuf.subarray(pos, pos + 4).toString("ascii");
    const size = icnsBuf.readUInt32BE(pos + 4);
    if (size < 8 || pos + size > icnsBuf.length) break;
    const payload = icnsBuf.subarray(pos + 8, pos + size);
    if (payload.length >= 24 && payload.subarray(0, 8).equals(PNG_MAGIC)) {
      found[tag] = Buffer.from(payload);
    }
    pos += size;
  }
  return found;
}

function getPngDimensions(pngBuf) {
  if (!pngBuf || pngBuf.length < 24 || !pngBuf.subarray(0, 8).equals(PNG_MAGIC)) {
    return null;
  }
  return {
    width: pngBuf.readUInt32BE(16),
    height: pngBuf.readUInt32BE(20),
  };
}

function extractBestPng(icnsBuf) {
  const chunks = parsePngChunks(icnsBuf);
  for (const tag of PREFERRED_TAGS) {
    if (chunks[tag]) return chunks[tag];
  }
  const any = Object.values(chunks)[0];
  return any || null;
}

function packPngsToIco(entries) {
  // entries: [{ size: number, data: Buffer }]
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const totalPayload = entries.reduce((sum, e) => sum + e.data.length, 0);
  const out = Buffer.alloc(headerSize + totalPayload);

  out.writeUInt16LE(0, 0);     // reserved
  out.writeUInt16LE(1, 2);     // type: 1 = ICO
  out.writeUInt16LE(count, 4); // image count

  let offset = headerSize;
  for (let i = 0; i < count; i++) {
    const { size, data } = entries[i];
    const dirOff = 6 + i * 16;
    out[dirOff] = size >= 256 ? 0 : size;
    out[dirOff + 1] = size >= 256 ? 0 : size;
    out[dirOff + 2] = 0; // palette colors
    out[dirOff + 3] = 0; // reserved
    out.writeUInt16LE(1, dirOff + 4);  // color planes
    out.writeUInt16LE(32, dirOff + 6); // bits per pixel
    out.writeUInt32LE(data.length, dirOff + 8);
    out.writeUInt32LE(offset, dirOff + 12);
    data.copy(out, offset);
    offset += data.length;
  }
  return out;
}

function buildWindowsIco(pngBuf, nativeImage) {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  if (nativeImage && typeof nativeImage.createFromBuffer === "function") {
    const img = nativeImage.createFromBuffer(pngBuf);
    if (img && !img.isEmpty()) {
      const entries = sizes.map((sz) => ({
        size: sz,
        data: img.resize({ width: sz, height: sz, quality: "best" }).toPNG(),
      }));
      return packPngsToIco(entries);
    }
  }
  // Fallback when nativeImage is unavailable (unit tests): wrap the PNG directly (capped dim header <= 256).
  const dims = getPngDimensions(pngBuf);
  const size = dims ? Math.min(256, Math.max(dims.width, dims.height)) : 256;
  return packPngsToIco([{ size, data: pngBuf }]);
}

function buildWindowsIcoFromIcns(icnsBuf, nativeImage) {
  const chunks = parsePngChunks(icnsBuf);
  const best = extractBestPng(icnsBuf);
  if (!best) return null;
  if (nativeImage && typeof nativeImage.createFromBuffer === "function") {
    return buildWindowsIco(best, nativeImage);
  }
  const bySize = new Map();
  for (const [tag, data] of Object.entries(chunks)) {
    const dims = getPngDimensions(data);
    const sz = dims ? dims.width : TAG_SIZES[tag];
    if (sz && sz <= 256 && !bySize.has(sz)) bySize.set(sz, data);
  }
  if (bySize.size > 0) {
    const entries = [...bySize.entries()].sort((a, b) => a[0] - b[0]).map(([size, data]) => ({ size, data }));
    return packPngsToIco(entries);
  }
  return buildWindowsIco(best, null);
}

module.exports = {
  parsePngChunks,
  getPngDimensions,
  extractBestPng,
  packPngsToIco,
  buildWindowsIco,
  buildWindowsIcoFromIcns,
};
