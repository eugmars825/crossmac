"use strict";

// Pure-JS parser for both XML plists and Apple binary plists (bplist00).

function decodeXmlEntities(str) {
  return str
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

function parseXmlPlist(text) {
  // Remove XML declaration, DOCTYPE, and comments
  const cleaned = text
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  const tokens = [];
  const re = /<(\/?)([a-zA-Z0-9_-]+)(\s[^>]*)?(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    if (m[2]) {
      tokens.push({
        type: m[1] ? "close" : m[4] ? "self" : "open",
        tag: m[2].toLowerCase(),
      });
    } else if (m[5]) {
      tokens.push({ type: "text", value: m[5] });
    }
  }

  let pos = 0;
  const skipWs = () => {
    while (pos < tokens.length && tokens[pos].type === "text" && !tokens[pos].value.trim()) {
      pos++;
    }
  };

  function readValue() {
    skipWs();
    if (pos >= tokens.length) return null;
    const tok = tokens[pos++];
    if (tok.type === "self") {
      if (tok.tag === "true") return true;
      if (tok.tag === "false") return false;
      if (tok.tag === "dict") return {};
      if (tok.tag === "array") return [];
      if (tok.tag === "string") return "";
      if (tok.tag === "data") return Buffer.alloc(0);
      return null;
    }
    if (tok.type !== "open") return null;

    if (tok.tag === "plist") {
      const val = readValue();
      skipWs();
      if (pos < tokens.length && tokens[pos].type === "close" && tokens[pos].tag === "plist") pos++;
      return val;
    }
    if (tok.tag === "dict") {
      const obj = {};
      while (pos < tokens.length) {
        skipWs();
        if (pos >= tokens.length) break;
        if (tokens[pos].type === "close" && tokens[pos].tag === "dict") {
          pos++;
          break;
        }
        const key = readValue();
        const val = readValue();
        if (key !== null) obj[String(key)] = val;
      }
      return obj;
    }
    if (tok.tag === "array") {
      const arr = [];
      while (pos < tokens.length) {
        skipWs();
        if (pos >= tokens.length) break;
        if (tokens[pos].type === "close" && tokens[pos].tag === "array") {
          pos++;
          break;
        }
        arr.push(readValue());
      }
      return arr;
    }

    let raw = "";
    while (pos < tokens.length && !(tokens[pos].type === "close" && tokens[pos].tag === tok.tag)) {
      if (tokens[pos].type === "text") raw += tokens[pos].value;
      pos++;
    }
    if (pos < tokens.length && tokens[pos].type === "close" && tokens[pos].tag === tok.tag) pos++;

    const decoded = decodeXmlEntities(raw);
    if (tok.tag === "key" || tok.tag === "string" || tok.tag === "date") return decoded;
    if (tok.tag === "integer") return parseInt(decoded.trim(), 10);
    if (tok.tag === "real") return parseFloat(decoded.trim());
    if (tok.tag === "true") return true;
    if (tok.tag === "false") return false;
    if (tok.tag === "data") return Buffer.from(decoded.replace(/\s+/g, ""), "base64");
    return decoded;
  }

  return readValue();
}

function readUIntBE(buf, offset, size) {
  let val = 0;
  for (let i = 0; i < size; i++) {
    val = val * 256 + buf[offset + i];
  }
  return val;
}

function parseBinaryPlist(buf) {
  if (buf.length < 40) throw new Error("Binary plist too short");
  const trailer = buf.subarray(buf.length - 32);
  const offsetSize = trailer[6];
  const refSize = trailer[7];
  const numObjects = Number(trailer.readBigUInt64BE(8));
  const topObject = Number(trailer.readBigUInt64BE(16));
  const offsetTableOffset = Number(trailer.readBigUInt64BE(24));

  const offsets = new Array(numObjects);
  for (let i = 0; i < numObjects; i++) {
    offsets[i] = readUIntBE(buf, offsetTableOffset + i * offsetSize, offsetSize);
  }

  const seen = new Set();

  function parseObject(objRef) {
    if (objRef < 0 || objRef >= numObjects) return null;
    if (seen.has(objRef)) return null;
    const off = offsets[objRef];
    const marker = buf[off];
    const type = marker >> 4;
    const info = marker & 0x0f;

    if (type === 0x0) {
      if (info === 0x08) return false;
      if (info === 0x09) return true;
      return null;
    }
    if (type === 0x1) {
      const size = 1 << info;
      if (size === 8) return Number(buf.readBigInt64BE(off + 1));
      if (size === 16) return Number(buf.readBigUInt64BE(off + 9));
      return buf.readUIntBE(off + 1, size);
    }
    if (type === 0x2) {
      if (info === 2) return buf.readFloatBE(off + 1);
      if (info === 3) return buf.readDoubleBE(off + 1);
      return 0;
    }
    if (type === 0x3) {
      const secs = buf.readDoubleBE(off + 1);
      return new Date(Date.UTC(2001, 0, 1) + secs * 1000).toISOString();
    }

    let count = info;
    let dataOff = off + 1;
    if (info === 0x0f) {
      const lenMarker = buf[dataOff];
      const lenSize = 1 << (lenMarker & 0x0f);
      count = readUIntBE(buf, dataOff + 1, lenSize);
      dataOff += 1 + lenSize;
    }

    if (type === 0x4) {
      return Buffer.from(buf.subarray(dataOff, dataOff + count));
    }
    if (type === 0x5) {
      return buf.subarray(dataOff, dataOff + count).toString("latin1");
    }
    if (type === 0x6) {
      const raw = buf.subarray(dataOff, dataOff + count * 2);
      const swapped = Buffer.allocUnsafe(raw.length);
      for (let i = 0; i < raw.length; i += 2) {
        swapped[i] = raw[i + 1];
        swapped[i + 1] = raw[i];
      }
      return swapped.toString("utf16le");
    }
    if (type === 0xa) {
      seen.add(objRef);
      const arr = [];
      for (let i = 0; i < count; i++) {
        const ref = readUIntBE(buf, dataOff + i * refSize, refSize);
        arr.push(parseObject(ref));
      }
      seen.delete(objRef);
      return arr;
    }
    if (type === 0xd) {
      seen.add(objRef);
      const obj = {};
      for (let i = 0; i < count; i++) {
        const kRef = readUIntBE(buf, dataOff + i * refSize, refSize);
        const vRef = readUIntBE(buf, dataOff + (count + i) * refSize, refSize);
        const key = parseObject(kRef);
        obj[String(key)] = parseObject(vRef);
      }
      seen.delete(objRef);
      return obj;
    }
    return null;
  }

  return parseObject(topObject);
}

function parsePlist(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length >= 8 && buffer.subarray(0, 6).toString("ascii") === "bplist") {
    return parseBinaryPlist(buffer) || {};
  }
  return parseXmlPlist(buffer.toString("utf8")) || {};
}

module.exports = { parsePlist, parseXmlPlist, parseBinaryPlist };
