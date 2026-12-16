// Decoders for DRM data found in manifests: base64 PSSH boxes (with Widevine's
// protobuf payload) and PlayReady Objects (with their XML header).

import { SYSTEM_IDS } from "./media-tables.js";

export function base64Bytes(text) {
  const clean = text.replace(/\s+/g, "");
  const binary = atob(clean.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

export function uuidOf(bytes) {
  const h = hex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export const systemName = (id) => SYSTEM_IDS[id?.toLowerCase()];

// A key ID as a UUID, whether written with or without dashes.
export function normaliseKid(kid) {
  const h = (kid ?? "").replace(/-/g, "").toLowerCase();
  return /^[0-9a-f]{32}$/.test(h) ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : kid;
}

// Returns { version, systemId, system, kids, dataSize, data, widevine?, playready?, error? }.
export function decodePssh(base64) {
  let bytes;
  try {
    bytes = base64Bytes(base64);
  } catch {
    return { error: "This is not valid base64." };
  }
  const view = new DataView(bytes.buffer);
  if (bytes.length < 32) return { error: `Only ${bytes.length} bytes: too short for a pssh box.` };
  const size = view.getUint32(0);
  const type = String.fromCharCode(...bytes.subarray(4, 8));
  if (type !== "pssh") return { error: `The box type is "${type}", not "pssh".` };
  const version = bytes[8];
  const systemId = uuidOf(bytes.subarray(12, 28));
  let pos = 28;
  const kids = [];
  if (version > 0) {
    const count = view.getUint32(pos);
    pos += 4;
    for (let i = 0; i < count && pos + 16 <= bytes.length; i += 1, pos += 16) kids.push(uuidOf(bytes.subarray(pos, pos + 16)));
  }
  const dataSize = view.getUint32(pos);
  pos += 4;
  const data = bytes.subarray(pos, pos + dataSize);
  const out = { size, version, systemId, system: systemName(systemId), kids, dataSize, data };
  if (size !== bytes.length) out.warning = `The box says it is ${size} bytes but ${bytes.length} were given.`;
  if (data.length < dataSize) out.warning = `The data is cut short: ${data.length} of ${dataSize} bytes.`;
  if (systemId === "edef8ba9-79d6-4ace-a3c8-27dcd51d21ed") out.widevine = decodeWidevineData(data);
  if (systemId === "9a04f079-9840-4286-ab92-e65be0885f95") out.playready = decodePlayReadyObject(data);
  return out;
}

// Widevine's PSSH data is a protobuf (WidevinePsshData).
function decodeWidevineData(data) {
  const out = { kids: [] };
  let pos = 0;
  const varint = () => {
    let value = 0;
    let scale = 1;
    for (;;) {
      if (pos >= data.length) throw new Error("truncated");
      const b = data[pos++];
      value += (b & 0x7f) * scale;
      if (!(b & 0x80)) return value;
      scale *= 128;
    }
  };
  try {
    while (pos < data.length) {
      const key = varint();
      const field = Math.floor(key / 8);
      const wire = key & 7;
      if (wire === 0) {
        const value = varint();
        if (field === 1) out.algorithm = value === 1 ? "AES-CTR" : value === 0 ? "unencrypted" : String(value);
        if (field === 9) out.protectionScheme = String.fromCharCode((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
      } else if (wire === 2) {
        const length = varint();
        const bytes = data.subarray(pos, pos + length);
        pos += length;
        if (field === 2 && bytes.length === 16) out.kids.push(uuidOf(bytes));
        if (field === 3) out.provider = new TextDecoder().decode(bytes);
        if (field === 4) out.contentId = printable(bytes);
        if (field === 6) out.policy = new TextDecoder().decode(bytes);
      } else if (wire === 5) {
        pos += 4;
      } else if (wire === 1) {
        pos += 8;
      } else {
        throw new Error("unknown wire type");
      }
    }
  } catch {
    out.error = "The Widevine data could not be fully read.";
  }
  return out;
}

function printable(bytes) {
  const text = new TextDecoder().decode(bytes);
  return /^[\x20-\x7e]*$/.test(text) ? text : `0x${hex(bytes)}`;
}

// PlayReady Object: little-endian length, record count, then records; record
// type 1 is the PlayReady Header, XML in UTF-16LE.
export function decodePlayReadyObject(bytes) {
  if (typeof bytes === "string") {
    try {
      bytes = base64Bytes(bytes);
    } catch {
      return { error: "This is not valid base64." };
    }
  }
  if (bytes.length < 10) return { error: "Too short for a PlayReady Object." };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4, true);
  let pos = 6;
  const out = { kids: [] };
  for (let i = 0; i < count && pos + 4 <= bytes.length; i += 1) {
    const type = view.getUint16(pos, true);
    const length = view.getUint16(pos + 2, true);
    pos += 4;
    if (type === 1) {
      out.xml = new TextDecoder("utf-16le").decode(bytes.subarray(pos, pos + length));
    }
    pos += length;
  }
  if (!out.xml) return { ...out, error: "No PlayReady Header record was found." };
  out.version = /version="([^"]+)"/.exec(out.xml)?.[1];
  out.licenceUrl = /<LA_URL>([^<]+)<\/LA_URL>/.exec(out.xml)?.[1];
  // KIDs are base64 GUIDs in little-endian byte order: <KID>…</KID> or <KID VALUE="…">.
  const kidTexts = [...out.xml.matchAll(/<KID[^>]*?(?:VALUE="([^"]+)"[^>]*\/?>|>([^<]+)<\/KID>)/g)].map((m) => m[1] ?? m[2]);
  for (const text of kidTexts) {
    try {
      const b = base64Bytes(text);
      if (b.length === 16) out.kids.push(uuidOf(new Uint8Array([b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6], ...b.subarray(8)])));
    } catch {
      // Not base64: leave it out.
    }
  }
  return out;
}
