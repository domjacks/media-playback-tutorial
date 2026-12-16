// Field decoders for the box types the inspector understands.
//
// decodeBox(node) returns { fields, table, error }:
//   fields: [{ name, value, note }]  one row per field, `note` interprets the value
//   table:  { columns, count, rows(limit) } for boxes that hold a list of entries
// A box the decoders do not know returns no fields; the UI still shows its size and offset.

import { AUDIO_ENTRIES, VISUAL_ENTRIES, ancestor, find, findPath, payloadReader, rootOf, walk } from "./parse.js";

// ---------------------------------------------------------------------------
// Small formatting helpers

const num = (n) => (typeof n === "number" ? n.toLocaleString("en-US") : String(n));

export function seconds(ticks, timescale) {
  if (!timescale || typeof ticks !== "number") return undefined;
  const s = ticks / timescale;
  return `${Math.abs(s) >= 100 ? s.toFixed(1) : s.toFixed(3)} s`;
}

const flagsHex = (flags) => `0x${flags.toString(16).padStart(6, "0")}`;

// MP4 times count seconds from 1904-01-01 UTC.
function mp4Date(value) {
  if (!value || typeof value !== "number") return "not set";
  return new Date((value - 2082844800) * 1000).toISOString().replace(".000Z", "Z");
}

function language(code) {
  const text = String.fromCharCode(((code >> 10) & 31) + 0x60, ((code >> 5) & 31) + 0x60, (code & 31) + 0x60);
  return text === "und" ? "und (undetermined)" : text;
}

function setFlags(flags, names) {
  const set = Object.entries(names).filter(([bit]) => flags & Number(bit)).map(([, name]) => name);
  return set.length ? set.join(", ") : "none set";
}

// The 32-bit sample_flags used by trex, tfhd and trun.
export function sampleFlags(flags) {
  const dependsOn = (flags >> 24) & 3;
  const nonSync = (flags >> 16) & 1;
  const parts = [nonSync ? "non-sync" : "sync sample (random access point)"];
  if (dependsOn === 2) parts.push("depends on no other sample");
  if (dependsOn === 1) parts.push("depends on other samples");
  const leading = (flags >> 26) & 3;
  if (leading === 1 || leading === 3) parts.push("leading");
  return parts.join(", ");
}

const shortSampleFlags = (flags) => ((flags >> 16) & 1 ? "non-sync" : "sync");

const HANDLERS = {
  vide: "video track",
  soun: "audio track",
  subt: "subtitle track (e.g. WebVTT, TTML)",
  text: "text track (QuickTime / 3GPP timed text)",
  sbtl: "QuickTime subtitle track",
  clcp: "closed captions",
  meta: "timed metadata track",
  hint: "hint track (streaming server instructions)",
  mdir: "Apple iTunes-style metadata",
  auxv: "auxiliary video (e.g. alpha or depth)"
};

const BRANDS = {
  isom: "ISO Base Media File Format",
  iso2: "ISO BMFF, adds sample groups",
  iso4: "ISO BMFF edition 4",
  iso5: "ISO BMFF, adds default-base-is-moof (used by DASH)",
  iso6: "ISO BMFF, adds styp, prft and more",
  iso8: "ISO BMFF edition 8",
  iso9: "ISO BMFF edition 9",
  mp41: "MP4 version 1",
  mp42: "MP4 version 2",
  avc1: "contains H.264 / AVC",
  hvc1: "contains HEVC",
  av01: "contains AV1",
  dash: "MPEG-DASH segment",
  msdh: "DASH media segment",
  msix: "DASH media segment with an index",
  cmfc: "CMAF track",
  cmf2: "CMAF track, version 2",
  cmfs: "CMAF segment",
  cmff: "CMAF fragment",
  "M4V ": "Apple video (iTunes)",
  "M4A ": "Apple audio (iTunes)",
  "qt  ": "QuickTime movie"
};

const SYSTEM_IDS = {
  "edef8ba9-79d6-4ace-a3c8-27dcd51d21ed": "Widevine",
  "9a04f079-9840-4286-ab92-e65be0885f95": "PlayReady",
  "94ce86fb-07ff-4f43-adb8-93d2fa968ca2": "FairPlay",
  "1077efec-c0b2-4d02-ace3-3c1e52e2fb4b": "W3C Common (ClearKey)",
  "e2719d58-a985-b3c9-781a-b030af78d30e": "ClearKey (DASH-IF)"
};

const SCHEMES = {
  cenc: "AES-CTR, full sample or subsample encryption",
  cbcs: "AES-CBC with pattern encryption (used by HLS / FairPlay)",
  cens: "AES-CTR with pattern encryption",
  cbc1: "AES-CBC, full sample or subsample encryption"
};

const PRIMARIES = { 1: "BT.709", 4: "BT.470 M", 5: "BT.601 (625 line)", 6: "BT.601 (525 line)", 9: "BT.2020", 11: "DCI-P3", 12: "Display P3", 2: "unspecified" };
const TRANSFER = { 1: "BT.709", 2: "unspecified", 6: "BT.601", 8: "linear", 13: "sRGB", 14: "BT.2020 (10-bit)", 15: "BT.2020 (12-bit)", 16: "PQ (SMPTE ST 2084, HDR10)", 18: "HLG (ARIB STD-B67)" };
const MATRIX = { 0: "identity (RGB)", 1: "BT.709", 2: "unspecified", 5: "BT.601 (625 line)", 6: "BT.601 (525 line)", 9: "BT.2020 non-constant luminance", 10: "BT.2020 constant luminance" };

const AVC_PROFILES = { 66: "Baseline", 77: "Main", 88: "Extended", 100: "High", 110: "High 10", 122: "High 4:2:2", 244: "High 4:4:4 Predictive" };
const HEVC_PROFILES = { 1: "Main", 2: "Main 10", 3: "Main Still Picture", 4: "Range Extensions" };
const AAC_OBJECT_TYPES = { 1: "AAC Main", 2: "AAC LC", 3: "AAC SSR", 4: "AAC LTP", 5: "SBR (HE-AAC)", 29: "PS (HE-AAC v2)", 42: "USAC (xHE-AAC)" };
const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const OBJECT_TYPES = { 0x20: "MPEG-4 Visual", 0x40: "MPEG-4 Audio (AAC)", 0x66: "MPEG-2 AAC Main", 0x67: "MPEG-2 AAC LC", 0x69: "MPEG-2 Audio (MP3)", 0x6b: "MPEG-1 Audio (MP3)", 0xa5: "AC-3", 0xa6: "E-AC-3", 0xad: "Opus" };

// ---------------------------------------------------------------------------
// Track context: lets a box inside a track show ticks as seconds.

const trackCache = new WeakMap();

export function tracksOf(root) {
  if (trackCache.has(root)) return trackCache.get(root);
  const tracks = new Map();
  const moov = find(root, "moov");
  for (const trak of moov?.children?.filter((child) => child.type === "trak") ?? []) {
    const info = trackInfo(trak);
    if (info.id !== undefined) tracks.set(info.id, info);
  }
  const mvhd = find(moov, "mvhd");
  const result = { tracks, movieTimescale: mvhd ? safe(() => readTimescale(mvhd, "mvhd")) : undefined };
  trackCache.set(root, result);
  return result;
}

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function readTimescale(node, type) {
  const r = payloadReader(node);
  const version = r.u8();
  r.skip(3);
  r.skip(version === 1 ? 16 : 8);
  if (type === "mdhd" || type === "mvhd") return r.u32();
  return undefined;
}

function trackInfo(trak) {
  const info = { trak };
  safe(() => {
    const r = payloadReader(find(trak, "tkhd"));
    const version = r.u8();
    r.skip(3 + (version === 1 ? 16 : 8));
    info.id = r.u32();
  });
  const mdhd = findPath(trak, "mdia", "mdhd");
  if (mdhd) info.timescale = safe(() => readTimescale(mdhd, "mdhd"));
  const hdlr = findPath(trak, "mdia", "hdlr");
  if (hdlr) info.handler = safe(() => { const r = payloadReader(hdlr, 8); return r.fourcc(); });
  const stsd = findPath(trak, "mdia", "minf", "stbl", "stsd");
  info.entry = stsd?.children?.[0];
  const tenc = info.entry && findPath(info.entry, "sinf", "schi", "tenc");
  if (tenc) info.tenc = safe(() => readTenc(tenc));
  return info;
}

const trexCache = new WeakMap();

function trexFor(root, trackId) {
  if (!trexCache.has(root)) {
    const map = new Map();
    for (const trex of findPath(root, "moov", "mvex")?.children?.filter((c) => c.type === "trex") ?? []) {
      safe(() => {
        const r = payloadReader(trex, 4);
        map.set(r.u32(), { sampleDescriptionIndex: r.u32(), duration: r.u32(), size: r.u32(), flags: r.u32() });
      });
    }
    trexCache.set(root, map);
  }
  return trexCache.get(root).get(trackId);
}

function readTfhd(tfhd) {
  const r = payloadReader(tfhd);
  r.u8();
  const flags = r.u24();
  const out = { flags, trackId: r.u32() };
  if (flags & 0x1) out.baseDataOffset = r.u64();
  if (flags & 0x2) out.sampleDescriptionIndex = r.u32();
  if (flags & 0x8) out.duration = r.u32();
  if (flags & 0x10) out.size = r.u32();
  if (flags & 0x20) out.sampleFlags = r.u32();
  return out;
}

function readTenc(tenc) {
  const r = payloadReader(tenc);
  const version = r.u8();
  r.skip(3);
  r.u8();
  const pattern = r.u8();
  const isProtected = r.u8();
  const ivSize = r.u8();
  const kid = r.uuid();
  return { version, cryptByteBlock: version ? pattern >> 4 : 0, skipByteBlock: version ? pattern & 15 : 0, isProtected, ivSize, kid };
}

// The track a box belongs to, from its enclosing trak or from the traf's tfhd.
function trackFor(node) {
  const root = rootOf(node);
  const { tracks } = tracksOf(root);
  const trak = node.type === "trak" ? node : ancestor(node, "trak");
  if (trak) return [...tracks.values()].find((t) => t.trak === trak) ?? trackInfo(trak);
  const traf = node.type === "traf" ? node : ancestor(node, "traf");
  const tfhd = traf && find(traf, "tfhd");
  if (tfhd) {
    const id = safe(() => readTfhd(tfhd).trackId);
    return tracks.get(id) ?? { id };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Codec strings, as used in MSE isTypeSupported and DASH/HLS manifests.

export function codecString(entry) {
  if (!entry) return undefined;
  let format = entry.type;
  if (format === "encv" || format === "enca") {
    const frma = findPath(entry, "sinf", "frma");
    format = frma ? safe(() => payloadReader(frma).fourcc()) ?? format : format;
  }
  return safe(() => {
    if (format === "avc1" || format === "avc3") {
      const avcC = find(entry, "avcC");
      if (!avcC) return format;
      const r = payloadReader(avcC, 1);
      return `${format}.${r.hex(3)}`;
    }
    if (format === "hvc1" || format === "hev1") {
      const hvcC = find(entry, "hvcC");
      return hvcC ? `${format}.${hevcSuffix(payloadReader(hvcC))}` : format;
    }
    if (format === "av01") {
      const av1C = find(entry, "av1C");
      if (!av1C) return format;
      const a = readAv1C(payloadReader(av1C));
      return `av01.${a.profile}.${String(a.level).padStart(2, "0")}${a.tier ? "H" : "M"}.${String(a.bitDepth).padStart(2, "0")}`;
    }
    if (format === "vp09") {
      const vpcC = find(entry, "vpcC");
      if (!vpcC) return format;
      const r = payloadReader(vpcC, 4);
      const profile = r.u8();
      const level = r.u8();
      const depth = r.u8() >> 4;
      return `vp09.${String(profile).padStart(2, "0")}.${String(level).padStart(2, "0")}.${String(depth).padStart(2, "0")}`;
    }
    if (format === "mp4a") {
      const esds = find(entry, "esds");
      if (!esds) return format;
      const es = readEsds(payloadReader(esds, 4));
      if (!es.objectType) return format;
      const oti = es.objectType.toString(16);
      return es.audio ? `mp4a.${oti}.${es.audio.objectType}` : `mp4a.${oti}`;
    }
    if (format === "Opus") return "opus";
    if (format === "fLaC") return "flac";
    return format;
  });
}

function hevcSuffix(r) {
  r.u8();
  const b = r.u8();
  const space = ["", "A", "B", "C"][b >> 6];
  const tier = (b >> 5) & 1;
  const idc = b & 31;
  const compat = r.u32();
  let reversed = 0;
  for (let i = 0; i < 32; i += 1) if (compat & (1 << i)) reversed |= 1 << (31 - i);
  const constraints = [];
  for (let i = 0; i < 6; i += 1) constraints.push(r.u8());
  while (constraints.length && constraints[constraints.length - 1] === 0) constraints.pop();
  const level = r.u8();
  const tail = constraints.map((c) => c.toString(16).toUpperCase()).join(".");
  return `${space}${idc}.${(reversed >>> 0).toString(16).toUpperCase()}.${tier ? "H" : "L"}${level}${tail ? `.${tail}` : ""}`;
}

function readAv1C(r) {
  r.u8();
  const b1 = r.u8();
  const b2 = r.u8();
  const high = (b2 >> 6) & 1;
  const twelve = (b2 >> 5) & 1;
  return {
    profile: b1 >> 5,
    level: b1 & 31,
    tier: b2 >> 7,
    bitDepth: twelve ? 12 : high ? 10 : 8,
    monochrome: (b2 >> 4) & 1,
    subsamplingX: (b2 >> 3) & 1,
    subsamplingY: (b2 >> 2) & 1
  };
}

// MPEG-4 descriptors inside esds: ES_Descriptor > DecoderConfigDescriptor > DecoderSpecificInfo.
function readEsds(r) {
  const out = {};
  const descriptor = () => {
    const tag = r.u8();
    let size = 0;
    for (let i = 0; i < 4; i += 1) {
      const b = r.u8();
      size = (size << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    return { tag, size, end: r.pos + size };
  };
  while (r.remaining >= 2) {
    const d = descriptor();
    if (d.tag === 0x03) {
      out.esId = r.u16();
      const f = r.u8();
      if (f & 0x80) r.skip(2);
      if (f & 0x40) r.skip(r.u8());
      if (f & 0x20) r.skip(2);
      continue; // nested descriptors follow
    }
    if (d.tag === 0x04) {
      out.objectType = r.u8();
      out.streamType = r.u8() >> 2;
      out.bufferSize = r.u24();
      out.maxBitrate = r.u32();
      out.avgBitrate = r.u32();
      continue;
    }
    if (d.tag === 0x05) {
      out.specificInfo = r.hex(d.size);
      if (out.objectType === 0x40) out.audio = audioSpecificConfig(out.specificInfo);
      continue;
    }
    r.pos = d.end;
  }
  return out;
}

function audioSpecificConfig(hexText) {
  const bytes = hexText.match(/../g)?.map((h) => parseInt(h, 16)) ?? [];
  let bit = 0;
  const read = (n) => {
    let v = 0;
    for (let i = 0; i < n; i += 1, bit += 1) v = (v << 1) | ((bytes[bit >> 3] >> (7 - (bit & 7))) & 1);
    return v;
  };
  let objectType = read(5);
  if (objectType === 31) objectType = 32 + read(6);
  const rateIndex = read(4);
  const sampleRate = rateIndex === 15 ? read(24) : AAC_RATES[rateIndex];
  const channels = read(4);
  return { objectType, sampleRate, channels };
}

// ---------------------------------------------------------------------------
// The decoders. Each gets (r, out, node, ctx); `full: true` decoders get
// version and flags read for them first (ctx.version, ctx.flags).

function table(out, columns, count, rowAt) {
  out.table = {
    columns,
    count,
    // rowAt advances the reader; rows are produced in order up to `limit`.
    rows(limit) {
      const rows = [];
      const state = rowAt.init ? rowAt.init() : {};
      for (let i = 0; i < Math.min(count, limit); i += 1) rows.push(rowAt(i, state));
      return rows;
    }
  };
}

function brands(r, out, nameMajor) {
  const major = r.fourcc();
  out.add(nameMajor, major, BRANDS[major]);
  out.add("minor_version", r.u32());
  const list = [];
  while (r.remaining >= 4) list.push(r.fourcc());
  out.add("compatible_brands", list.map((b) => b.trim()).join(", "), "the player may treat the file as any of these");
  table(out, ["brand", "meaning"], list.length, (i) => [list[i], BRANDS[list[i]] ?? ""]);
}

function times(r, out, version) {
  const created = version === 1 ? r.u64() : r.u32();
  const modified = version === 1 ? r.u64() : r.u32();
  out.add("creation_time", num(created), mp4Date(created));
  out.add("modification_time", num(modified), mp4Date(modified));
}

const decoders = {
  ftyp: { decode: (r, out) => brands(r, out, "major_brand") },
  styp: { decode: (r, out) => brands(r, out, "major_brand") },

  mvhd: {
    full: true,
    decode(r, out, node, { version }) {
      times(r, out, version);
      const timescale = r.u32();
      out.add("timescale", num(timescale), "ticks per second for durations in mvhd, tkhd and elst");
      const duration = version === 1 ? r.u64() : r.u32();
      out.add("duration", num(duration), duration ? seconds(duration, timescale) : "0: unknown here (fragmented file; see mehd or the fragments)");
      out.add("rate", r.fixed16(), "preferred playback rate, 1.0 = normal");
      out.add("volume", r.fixed8(), "1.0 = full volume");
      r.skip(10 + 36 + 24);
      out.add("next_track_ID", num(r.u32()), "the ID a new track added to this file would get");
    }
  },

  tkhd: {
    full: true,
    flagNames: { 1: "enabled", 2: "in movie", 4: "in preview", 8: "size is aspect ratio" },
    decode(r, out, node, { version, movieTimescale }) {
      times(r, out, version);
      out.add("track_ID", r.u32(), "how tfhd, trex and tref refer to this track");
      r.skip(4);
      const duration = version === 1 ? r.u64() : r.u32();
      out.add("duration", num(duration), duration ? `${seconds(duration, movieTimescale) ?? ""} in the movie timescale (mvhd), not the track's` : "0: unknown here (fragmented file)");
      r.skip(8);
      out.add("layer", r.i16(), "front-to-back order for overlapping video; lower is in front");
      const group = r.i16();
      out.add("alternate_group", group, group ? "tracks sharing this number are alternatives (e.g. languages); play one" : "0: not part of a group");
      out.add("volume", r.fixed8(), "1.0 for audio tracks, 0 for video");
      r.skip(2 + 36);
      const width = r.fixed16();
      const height = r.fixed16();
      out.add("width", width, width ? "display width in pixels, after pixel aspect ratio" : undefined);
      out.add("height", height);
    }
  },

  mdhd: {
    full: true,
    decode(r, out, node, { version }) {
      times(r, out, version);
      const timescale = r.u32();
      out.add("timescale", num(timescale), "ticks per second for every timestamp in this track");
      const duration = version === 1 ? r.u64() : r.u32();
      out.add("duration", num(duration), duration ? seconds(duration, timescale) : "0: unknown here (fragmented file)");
      out.add("language", language(r.u16()), "ISO 639-2 code, packed into 15 bits");
    }
  },

  hdlr: {
    full: true,
    decode(r, out) {
      r.skip(4);
      const handler = r.fourcc();
      out.add("handler_type", handler, HANDLERS[handler] ?? "decides how the player treats the track");
      r.skip(12);
      out.add("name", r.cstring() || "(empty)", "free text, often the tool that wrote the file");
    }
  },

  elst: {
    full: true,
    decode(r, out, node, { version, movieTimescale, track }) {
      const count = r.u32();
      out.add("entry_count", count, count === 1 ? "a single edit: usually shifts the start of the track" : undefined);
      table(out, ["segment_duration", "media_time", "media_rate"], count, () => {
        const duration = version === 1 ? r.u64() : r.u32();
        const mediaTime = version === 1 ? r.i64() : r.i32();
        const rate = r.fixed16();
        return [
          `${num(duration)}${movieTimescale ? ` (${seconds(duration, movieTimescale)})` : ""}`,
          mediaTime === -1 ? "-1 (empty edit: a gap before the media starts)" : `${num(mediaTime)}${track?.timescale ? ` (${seconds(mediaTime, track.timescale)}) skipped from the start` : ""}`,
          rate
        ];
      });
    }
  },

  vmhd: {
    full: true,
    decode(r, out) {
      out.add("graphicsmode", r.u16(), "0 = copy (draw the video as is)");
      out.add("opcolor", [r.u16(), r.u16(), r.u16()].join(", "));
    }
  },

  smhd: {
    full: true,
    decode(r, out) {
      out.add("balance", r.i16() / 256, "stereo balance: 0 = centre");
    }
  },

  sthd: { full: true, decode() {} },
  nmhd: { full: true, decode() {} },

  dref: {
    full: true,
    decode(r, out) {
      out.add("entry_count", r.u32(), "data references that sample entries point to");
    }
  },

  "url ": {
    full: true,
    flagNames: { 1: "self-contained" },
    decode(r, out, node, { flags }) {
      if (flags & 1) out.add("location", "(this file)", "flag 1: the media data is in this same file");
      else out.add("location", r.cstring());
    }
  },

  stsd: {
    full: true,
    decode(r, out, node) {
      const count = r.u32();
      out.add("entry_count", count, "sample descriptions; each sample says which one it uses");
      const entry = node.children?.[0];
      if (entry) out.add("first entry", entry.type, codecString(entry));
    }
  },

  stts: {
    full: true,
    decode(r, out, node, { track }) {
      const count = r.u32();
      out.add("entry_count", num(count), "runs of samples that share one duration");
      let samples = 0;
      let total = 0;
      const save = r.pos;
      for (let i = 0; i < count; i += 1) {
        const n = r.u32();
        samples += n;
        total += n * r.u32();
      }
      r.pos = save;
      out.add("total samples", num(samples));
      out.add("total duration", num(total), seconds(total, track?.timescale));
      table(out, ["sample_count", "sample_delta"], count, () => {
        const n = r.u32();
        const delta = r.u32();
        return [num(n), `${num(delta)}${track?.timescale ? ` (${seconds(delta, track.timescale)} each)` : ""}`];
      });
    }
  },

  ctts: {
    full: true,
    decode(r, out, node, { version, track }) {
      const count = r.u32();
      out.add("entry_count", num(count), "runs of samples that share one composition offset");
      table(out, ["sample_count", "sample_offset"], count, () => {
        const n = r.u32();
        const offset = version === 1 ? r.i32() : r.u32();
        return [num(n), `${num(offset)}${track?.timescale ? ` (${seconds(offset, track.timescale)})` : ""}`];
      });
    }
  },

  stss: {
    full: true,
    decode(r, out, node) {
      const count = r.u32();
      out.add("entry_count", num(count), "sync samples (keyframes) a player can seek to");
      const stts = find(node.parent, "stts");
      const track = trackFor(node);
      const sampleTimes = sampleTimeLookup(stts);
      table(out, ["sample_number", "decode time"], count, () => {
        const n = r.u32();
        const t = sampleTimes?.(n);
        return [num(n), t === undefined ? "" : `${num(t)}${track?.timescale ? ` (${seconds(t, track.timescale)})` : ""}`];
      });
    }
  },

  stsc: {
    full: true,
    decode(r, out) {
      const count = r.u32();
      out.add("entry_count", num(count), "each entry applies from first_chunk until the next entry's first_chunk");
      table(out, ["first_chunk", "samples_per_chunk", "sample_description_index"], count, () => [num(r.u32()), num(r.u32()), r.u32()]);
    }
  },

  stsz: {
    full: true,
    decode(r, out) {
      const size = r.u32();
      const count = r.u32();
      out.add("sample_size", num(size), size ? "every sample has this size" : "0: each sample's size is listed below");
      out.add("sample_count", num(count));
      if (!size) {
        const save = r.pos;
        let total = 0;
        for (let i = 0; i < count; i += 1) total += r.u32();
        r.pos = save;
        out.add("total bytes", num(total), count ? `average ${num(Math.round(total / count))} bytes per sample` : undefined);
        table(out, ["sample", "entry_size"], count, (i) => [num(i + 1), num(r.u32())]);
      }
    }
  },

  stco: {
    full: true,
    decode(r, out) {
      const count = r.u32();
      out.add("entry_count", num(count), "byte offset of each chunk, from the start of the file");
      table(out, ["chunk", "chunk_offset"], count, (i) => [num(i + 1), num(r.u32())]);
    }
  },

  co64: {
    full: true,
    decode(r, out) {
      const count = r.u32();
      out.add("entry_count", num(count), "64-bit chunk offsets, for files over 4 GB");
      table(out, ["chunk", "chunk_offset"], count, (i) => [num(i + 1), num(r.u64())]);
    }
  },

  sdtp: {
    full: true,
    decode(r, out) {
      const count = r.remaining;
      out.add("samples", num(count), "one byte of dependency flags per sample");
      const dep = ["unknown", "depends on others", "independent (I-frame)", "reserved"];
      const used = ["unknown", "other samples depend on it", "disposable (nothing depends on it)", "reserved"];
      table(out, ["sample", "depends on", "depended on"], count, (i) => {
        const b = r.u8();
        return [num(i + 1), dep[(b >> 4) & 3], used[(b >> 2) & 3]];
      });
    }
  },

  sgpd: {
    full: true,
    decode(r, out, node, { version }) {
      const grouping = r.fourcc();
      out.add("grouping_type", grouping, groupingNote(grouping));
      const defaultLength = version === 1 ? r.u32() : 0;
      if (version === 1) out.add("default_length", defaultLength);
      if (version >= 2) out.add("default_sample_description_index", r.u32());
      const count = r.u32();
      out.add("entry_count", count);
      table(out, ["index", "entry"], count, (i) => {
        const length = version === 1 && defaultLength === 0 ? r.u32() : defaultLength;
        return [i + 1, groupEntry(r, grouping, length)];
      });
    }
  },

  sbgp: {
    full: true,
    decode(r, out, node, { version }) {
      const grouping = r.fourcc();
      out.add("grouping_type", grouping, groupingNote(grouping));
      if (version === 1) out.add("grouping_type_parameter", r.u32());
      const count = r.u32();
      out.add("entry_count", count);
      table(out, ["sample_count", "group_description_index"], count, () => {
        const n = r.u32();
        const index = r.u32();
        return [num(n), index === 0 ? "0 (not in a group)" : index > 0x10000 ? `${index - 0x10000} (in this fragment's sgpd)` : `${index}`];
      });
    }
  },

  mehd: {
    full: true,
    decode(r, out, node, { version, movieTimescale }) {
      const duration = version === 1 ? r.u64() : r.u32();
      out.add("fragment_duration", num(duration), seconds(duration, movieTimescale) && `${seconds(duration, movieTimescale)}: the whole presentation, across all fragments`);
    }
  },

  trex: {
    full: true,
    decode(r, out, node) {
      const id = r.u32();
      const track = tracksOf(rootOf(node)).tracks.get(id);
      out.add("track_ID", id, track?.handler ? HANDLERS[track.handler] : undefined);
      out.add("default_sample_description_index", r.u32());
      const duration = r.u32();
      out.add("default_sample_duration", num(duration), duration ? seconds(duration, track?.timescale) : "0: fragments must say");
      out.add("default_sample_size", num(r.u32()));
      const flags = r.u32();
      out.add("default_sample_flags", `0x${flags.toString(16).padStart(8, "0")}`, sampleFlags(flags));
    }
  },

  mfhd: {
    full: true,
    decode(r, out) {
      out.add("sequence_number", num(r.u32()), "counts up by one per fragment; a gap means a fragment is missing");
    }
  },

  tfhd: {
    full: true,
    flagNames: {
      0x1: "base-data-offset-present",
      0x2: "sample-description-index-present",
      0x8: "default-sample-duration-present",
      0x10: "default-sample-size-present",
      0x20: "default-sample-flags-present",
      0x10000: "duration-is-empty",
      0x20000: "default-base-is-moof"
    },
    decode(r, out, node, { flags }) {
      const id = r.u32();
      const track = tracksOf(rootOf(node)).tracks.get(id);
      out.add("track_ID", id, track?.handler ? HANDLERS[track.handler] : undefined);
      if (flags & 0x1) out.add("base_data_offset", num(r.u64()), "trun data_offset is counted from here");
      else if (flags & 0x20000) out.add("base_data_offset", "(start of the moof)", "default-base-is-moof: trun data_offset is counted from the moof");
      if (flags & 0x2) out.add("sample_description_index", r.u32());
      if (flags & 0x8) { const d = r.u32(); out.add("default_sample_duration", num(d), seconds(d, track?.timescale)); }
      if (flags & 0x10) out.add("default_sample_size", num(r.u32()));
      if (flags & 0x20) { const f = r.u32(); out.add("default_sample_flags", `0x${f.toString(16).padStart(8, "0")}`, sampleFlags(f)); }
    }
  },

  tfdt: {
    full: true,
    decode(r, out, node, { version, track }) {
      const t = version === 1 ? r.u64() : r.u32();
      out.add("baseMediaDecodeTime", num(t), `${seconds(t, track?.timescale) ?? ""}: decode time of this fragment's first sample`.trim());
    }
  },

  trun: {
    full: true,
    flagNames: {
      0x1: "data-offset-present",
      0x4: "first-sample-flags-present",
      0x100: "sample-duration-present",
      0x200: "sample-size-present",
      0x400: "sample-flags-present",
      0x800: "sample-composition-time-offsets-present"
    },
    decode(r, out, node, { version, flags, track }) {
      const count = r.u32();
      out.add("sample_count", num(count));
      if (flags & 0x1) out.add("data_offset", num(r.i32()), "where this run's samples start, relative to the base data offset (usually the moof)");
      let firstFlags;
      if (flags & 0x4) {
        firstFlags = r.u32();
        out.add("first_sample_flags", `0x${firstFlags.toString(16).padStart(8, "0")}`, sampleFlags(firstFlags));
      }
      const traf = node.parent;
      const tfhd = safe(() => readTfhd(find(traf, "tfhd")));
      const trex = tfhd && trexFor(rootOf(node), tfhd.trackId);
      const tfdt = find(traf, "tfdt");
      const base = tfdt ? safe(() => { const t = payloadReader(tfdt); const v = t.u8(); t.skip(3); return v === 1 ? t.u64() : t.u32(); }) : undefined;
      const defaultDuration = tfhd?.duration ?? trex?.duration;
      const defaultSize = tfhd?.size ?? trex?.size;
      const defaultFlags = tfhd?.sampleFlags ?? trex?.flags;

      // Total duration needs every entry; read it once without disturbing the table reader.
      const stride = [0x100, 0x200, 0x400, 0x800].filter((bit) => flags & bit).length * 4;
      const save = r.pos;
      let total = 0;
      let bytes = 0;
      for (let i = 0; i < count && r.remaining >= stride; i += 1) {
        total += flags & 0x100 ? r.u32() : defaultDuration ?? 0;
        bytes += flags & 0x200 ? r.u32() : defaultSize ?? 0;
        if (flags & 0x400) r.skip(4);
        if (flags & 0x800) r.skip(4);
      }
      r.pos = save;
      out.add("run duration", num(total), seconds(total, track?.timescale));
      out.add("run bytes", num(bytes), "the samples' total size in mdat");

      const columns = ["sample", "decode time", "presentation time", "duration", "size", "flags"];
      if (flags & 0x800) columns.push("composition offset");
      const row = (i, state) => {
        const duration = flags & 0x100 ? r.u32() : defaultDuration;
        const size = flags & 0x200 ? r.u32() : defaultSize;
        const sflags = flags & 0x400 ? r.u32() : i === 0 && firstFlags !== undefined ? firstFlags : defaultFlags;
        const cto = flags & 0x800 ? (version === 0 ? r.u32() : r.i32()) : 0;
        const dts = state.time;
        state.time = dts === undefined || duration === undefined ? undefined : dts + duration;
        const cells = [
          num(i + 1),
          dts === undefined ? "" : num(dts),
          dts === undefined ? "" : `${num(dts + cto)}${track?.timescale ? ` (${seconds(dts + cto, track.timescale)})` : ""}`,
          duration === undefined ? "" : num(duration),
          size === undefined ? "" : num(size),
          sflags === undefined ? "" : shortSampleFlags(sflags)
        ];
        if (flags & 0x800) cells.push(num(cto));
        return cells;
      };
      row.init = () => ({ time: base });
      table(out, columns, count, row);
    }
  },

  sidx: {
    full: true,
    decode(r, out, node, { version }) {
      out.add("reference_ID", r.u32(), "the track this index describes");
      const timescale = r.u32();
      out.add("timescale", num(timescale));
      const earliest = version === 0 ? r.u32() : r.u64();
      const firstOffset = version === 0 ? r.u32() : r.u64();
      out.add("earliest_presentation_time", num(earliest), seconds(earliest, timescale));
      out.add("first_offset", num(firstOffset), "bytes from the end of this sidx to the first indexed subsegment");
      r.skip(2);
      const count = r.u16();
      out.add("reference_count", count);
      const anchor = node.offset + node.size + firstOffset;
      const row = (i, state) => {
        const a = r.u32();
        const duration = r.u32();
        const b = r.u32();
        const size = a & 0x7fffffff;
        const start = state.offset;
        state.offset += size;
        state.time += duration;
        return [
          a >>> 31 ? "index (another sidx)" : "media",
          `${num(start)}–${num(start + size - 1)}`,
          num(size),
          `${num(duration)} (${seconds(duration, timescale)})`,
          b >>> 31 ? `yes, type ${(b >> 28) & 7}` : "no"
        ];
      };
      row.init = () => ({ offset: anchor, time: earliest });
      table(out, ["references", "byte range", "referenced_size", "subsegment_duration", "starts with SAP"], count, row);
    }
  },

  tfra: {
    full: true,
    decode(r, out, node, { version }) {
      const id = r.u32();
      out.add("track_ID", id);
      const lengths = r.u32();
      const count = r.u32();
      out.add("number_of_entry", count, "random access points with the moof that holds each");
      const size = (bits) => ((bits & 3) + 1);
      table(out, ["time", "moof_offset", "traf", "trun", "sample"], count, () => {
        const time = version === 1 ? r.u64() : r.u32();
        const moof = version === 1 ? r.u64() : r.u32();
        const read = (n) => { let v = 0; for (let i = 0; i < n; i += 1) v = v * 256 + r.u8(); return v; };
        return [num(time), num(moof), read(size(lengths >> 4)), read(size(lengths >> 2)), read(size(lengths))];
      });
    }
  },

  mfro: {
    full: true,
    decode(r, out) {
      out.add("size", num(r.u32()), "size of the enclosing mfra, so a reader can find it from the end of the file");
    }
  },

  emsg: {
    full: true,
    decode(r, out, node, { version }) {
      let timescale;
      if (version === 0) {
        out.add("scheme_id_uri", r.cstring());
        out.add("value", r.cstring());
        timescale = r.u32();
        out.add("timescale", num(timescale));
        const delta = r.u32();
        out.add("presentation_time_delta", num(delta), `${seconds(delta, timescale)} after the start of this segment`);
      } else {
        timescale = r.u32();
        out.add("timescale", num(timescale));
        const t = r.u64();
        out.add("presentation_time", num(t), seconds(t, timescale));
      }
      const duration = r.u32();
      out.add("event_duration", duration === 0xffffffff ? "0xFFFFFFFF" : num(duration), duration === 0xffffffff ? "unknown" : seconds(duration, timescale));
      out.add("id", r.u32());
      if (version === 1) {
        out.add("scheme_id_uri", r.cstring());
        out.add("value", r.cstring());
      }
      const length = r.remaining;
      const data = r.bytes.subarray(r.pos, r.end);
      const printable = data.every((b) => b === 9 || b === 10 || b === 13 || (b >= 0x20 && b < 0x7f));
      out.add("message_data", printable && length ? new TextDecoder().decode(data).slice(0, 400) : `${num(length)} bytes`);
    }
  },

  prft: {
    full: true,
    decode(r, out, node, { version }) {
      out.add("reference_track_ID", r.u32());
      const hi = r.u32();
      const lo = r.u32();
      const unix = hi - 2208988800 + lo / 2 ** 32;
      out.add("ntp_timestamp", `${hi}.${lo}`, new Date(unix * 1000).toISOString());
      const t = version === 0 ? r.u32() : r.u64();
      out.add("media_time", num(t), "the media time that corresponds to that wall-clock time");
    }
  },

  pssh: {
    full: true,
    decode(r, out, node, { version }) {
      const system = r.uuid();
      out.add("SystemID", system, SYSTEM_IDS[system] ?? "unknown DRM system");
      if (version > 0) {
        const count = r.u32();
        const kids = [];
        for (let i = 0; i < count; i += 1) kids.push(r.uuid());
        out.add("KID_count", count);
        kids.forEach((kid, i) => out.add(`KID ${i + 1}`, kid, "the key this content needs"));
      }
      const size = r.u32();
      out.add("data_size", num(size), size ? "DRM-specific data passed to the CDM in the encrypted event's initData" : "no system-specific data");
      if (size) out.add("data", `${r.hex(Math.min(size, 64))}${size > 64 ? "…" : ""}`);
    }
  },

  frma: {
    decode(r, out) {
      const format = r.fourcc();
      out.add("data_format", format, "the sample entry type before encryption replaced it with encv / enca");
    }
  },

  schm: {
    full: true,
    decode(r, out, node, { flags }) {
      const scheme = r.fourcc();
      out.add("scheme_type", scheme, SCHEMES[scheme]);
      const v = r.u32();
      out.add("scheme_version", `${v >>> 16}.${v & 0xffff}`);
      if (flags & 1) out.add("scheme_uri", r.cstring());
    }
  },

  tenc: {
    full: true,
    decode(r, out, node, { version }) {
      r.u8();
      const pattern = r.u8();
      if (version > 0) out.add("pattern", `${pattern >> 4}:${pattern & 15}`, "encrypt N blocks, skip M (cbcs / cens); 0:0 = every block");
      const isProtected = r.u8();
      out.add("default_isProtected", isProtected, isProtected ? "samples are encrypted" : "samples are clear");
      const ivSize = r.u8();
      out.add("default_Per_Sample_IV_Size", ivSize, ivSize ? `each sample carries an ${ivSize}-byte IV in senc` : "0: one constant IV follows");
      out.add("default_KID", r.uuid(), "the key ID the license request asks for");
      if (isProtected && ivSize === 0) {
        const n = r.u8();
        out.add("default_constant_IV", r.hex(n));
      }
    }
  },

  senc: {
    full: true,
    flagNames: { 2: "subsample encryption" },
    decode(r, out, node, { flags }) {
      const count = r.u32();
      out.add("sample_count", num(count), "one IV (and subsample map) per sample in the fragment");
      const track = trackFor(node);
      let ivSize = track?.tenc?.ivSize;
      if (ivSize === undefined && !(flags & 2) && count) ivSize = r.remaining / count;
      if (ivSize === undefined) {
        out.add("IV size", "unknown", "needs the track's tenc, which this file does not include");
        return;
      }
      out.add("IV size", `${ivSize} bytes`, "from the track's tenc");
      const columns = ["sample", "IV"];
      if (flags & 2) columns.push("subsamples (clear / protected bytes)");
      table(out, columns, count, (i) => {
        const cells = [num(i + 1), ivSize ? r.hex(ivSize) : "(constant IV)"];
        if (flags & 2) {
          const n = r.u16();
          const parts = [];
          for (let j = 0; j < n; j += 1) parts.push(`${r.u16()} / ${r.u32()}`);
          cells.push(parts.join(", "));
        }
        return cells;
      });
    }
  },

  saiz: {
    full: true,
    decode(r, out, node, { flags }) {
      if (flags & 1) {
        out.add("aux_info_type", r.fourcc());
        out.add("aux_info_type_parameter", r.u32());
      }
      const size = r.u8();
      const count = r.u32();
      out.add("default_sample_info_size", size, size ? "every sample's senc entry has this size" : "0: sizes listed per sample");
      out.add("sample_count", num(count));
      if (!size) table(out, ["sample", "sample_info_size"], count, (i) => [num(i + 1), r.u8()]);
    }
  },

  saio: {
    full: true,
    decode(r, out, node, { version, flags }) {
      if (flags & 1) {
        out.add("aux_info_type", r.fourcc());
        out.add("aux_info_type_parameter", r.u32());
      }
      const count = r.u32();
      out.add("entry_count", count);
      table(out, ["entry", "offset"], count, (i) => [i + 1, `${num(version === 0 ? r.u32() : r.u64())} (from the moof start: where the senc entries begin)`]);
    }
  },

  btrt: {
    decode(r, out) {
      out.add("bufferSizeDB", num(r.u32()), "decoder buffer size in bytes");
      out.add("maxBitrate", num(r.u32()), "bits per second, over any one-second window");
      out.add("avgBitrate", num(r.u32()), "bits per second");
    }
  },

  pasp: {
    decode(r, out) {
      const h = r.u32();
      const v = r.u32();
      out.add("hSpacing", h);
      out.add("vSpacing", v, h === v ? "square pixels" : `pixel aspect ratio ${h}:${v}`);
    }
  },

  colr: {
    decode(r, out) {
      const type = r.fourcc();
      out.add("colour_type", type, { nclx: "coded colour parameters", nclc: "QuickTime colour parameters", rICC: "restricted ICC profile", prof: "ICC profile" }[type]);
      if (type === "nclx" || type === "nclc") {
        const p = r.u16();
        const t = r.u16();
        const m = r.u16();
        out.add("colour_primaries", p, PRIMARIES[p]);
        out.add("transfer_characteristics", t, TRANSFER[t]);
        out.add("matrix_coefficients", m, MATRIX[m]);
        if (type === "nclx") out.add("full_range_flag", r.u8() >> 7, "0 = limited (16–235), 1 = full (0–255)");
      } else {
        out.add("ICC profile", `${num(r.remaining)} bytes`);
      }
    }
  },

  clli: {
    decode(r, out) {
      out.add("max_content_light_level", r.u16(), "MaxCLL, cd/m² (nits)");
      out.add("max_pic_average_light_level", r.u16(), "MaxFALL, cd/m² (nits)");
    }
  },

  mdcv: {
    decode(r, out) {
      const xy = () => `${(r.u16() * 0.00002).toFixed(4)}, ${(r.u16() * 0.00002).toFixed(4)}`;
      out.add("primary 1 (x, y)", xy());
      out.add("primary 2 (x, y)", xy());
      out.add("primary 3 (x, y)", xy());
      out.add("white point (x, y)", xy());
      out.add("max luminance", `${r.u32() / 10000} cd/m²`, "of the mastering display");
      out.add("min luminance", `${r.u32() / 10000} cd/m²`);
    }
  },

  avcC: {
    decode(r, out, node) {
      out.add("configurationVersion", r.u8());
      const profile = r.u8();
      out.add("AVCProfileIndication", profile, AVC_PROFILES[profile]);
      out.add("profile_compatibility", `0x${r.u8().toString(16).padStart(2, "0")}`, "constraint flags");
      const level = r.u8();
      out.add("AVCLevelIndication", level, `level ${(level / 10).toFixed(1)}`);
      out.add("lengthSizeMinusOne", r.u8() & 3, "each NAL unit in mdat starts with a length of (this + 1) bytes");
      const sps = r.u8() & 31;
      for (let i = 0; i < sps; i += 1) {
        const n = r.u16();
        out.add(`SPS ${i + 1}`, `${n} bytes`, `${r.hex(Math.min(n, 16))}${n > 16 ? "…" : ""} (sequence parameter set: resolution, profile, frame structure)`);
        r.pos += Math.max(0, n - 16);
      }
      const pps = r.u8();
      for (let i = 0; i < pps; i += 1) {
        const n = r.u16();
        out.add(`PPS ${i + 1}`, `${n} bytes`, "picture parameter set: entropy coding and slice settings");
        r.skip(n);
      }
      out.add("codec string", codecString(node.parent), "what MSE and manifests use: avc1.PPCCLL from the three bytes above");
    }
  },

  hvcC: {
    decode(r, out, node) {
      out.add("configurationVersion", r.u8());
      const b = r.u8();
      out.add("general_profile_idc", b & 31, HEVC_PROFILES[b & 31]);
      out.add("general_tier_flag", (b >> 5) & 1, (b >> 5) & 1 ? "High tier" : "Main tier");
      r.skip(4 + 6);
      const level = r.u8();
      out.add("general_level_idc", level, `level ${level / 30}`);
      r.skip(2 + 1);
      const chroma = r.u8() & 3;
      out.add("chroma_format_idc", chroma, ["4:0:0", "4:2:0", "4:2:2", "4:4:4"][chroma]);
      out.add("bit depth (luma)", (r.u8() & 7) + 8);
      out.add("bit depth (chroma)", (r.u8() & 7) + 8);
      r.skip(2);
      out.add("lengthSizeMinusOne", r.u8() & 3, "NAL unit length prefix size minus one");
      const arrays = r.u8();
      const names = { 32: "VPS", 33: "SPS", 34: "PPS", 39: "SEI (prefix)", 40: "SEI (suffix)" };
      for (let i = 0; i < arrays; i += 1) {
        const type = r.u8() & 63;
        const n = r.u16();
        let bytes = 0;
        for (let j = 0; j < n; j += 1) { const len = r.u16(); bytes += len; r.skip(len); }
        out.add(names[type] ?? `NAL type ${type}`, `${n} × (${bytes} bytes total)`);
      }
      out.add("codec string", codecString(node.parent));
    }
  },

  av1C: {
    decode(r, out, node) {
      const a = readAv1C(r);
      out.add("seq_profile", a.profile, ["Main", "High", "Professional"][a.profile]);
      out.add("seq_level_idx_0", a.level);
      out.add("seq_tier_0", a.tier, a.tier ? "High tier" : "Main tier");
      out.add("bit depth", a.bitDepth);
      out.add("monochrome", a.monochrome);
      out.add("chroma subsampling", a.subsamplingX && a.subsamplingY ? "4:2:0" : a.subsamplingX ? "4:2:2" : "4:4:4");
      out.add("codec string", codecString(node.parent));
    }
  },

  vpcC: {
    full: true,
    decode(r, out, node) {
      out.add("profile", r.u8());
      out.add("level", r.u8());
      const b = r.u8();
      out.add("bitDepth", b >> 4);
      out.add("chromaSubsampling", (b >> 1) & 7, ["4:2:0 vertical", "4:2:0 colocated", "4:2:2", "4:4:4"][(b >> 1) & 7]);
      out.add("videoFullRangeFlag", b & 1);
      const p = r.u8();
      const t = r.u8();
      const m = r.u8();
      out.add("colourPrimaries", p, PRIMARIES[p]);
      out.add("transferCharacteristics", t, TRANSFER[t]);
      out.add("matrixCoefficients", m, MATRIX[m]);
      out.add("codec string", codecString(node.parent));
    }
  },

  esds: {
    full: true,
    decode(r, out, node) {
      const es = readEsds(r);
      if (es.esId !== undefined) out.add("ES_ID", es.esId);
      if (es.objectType !== undefined) out.add("objectTypeIndication", `0x${es.objectType.toString(16)}`, OBJECT_TYPES[es.objectType]);
      if (es.streamType !== undefined) out.add("streamType", es.streamType, { 4: "visual", 5: "audio" }[es.streamType]);
      if (es.bufferSize !== undefined) out.add("bufferSizeDB", num(es.bufferSize));
      if (es.maxBitrate !== undefined) out.add("maxBitrate", num(es.maxBitrate), "bits per second");
      if (es.avgBitrate !== undefined) out.add("avgBitrate", num(es.avgBitrate), "bits per second, 0 = variable or unknown");
      if (es.specificInfo) out.add("DecoderSpecificInfo", es.specificInfo, es.audio ? "AudioSpecificConfig, decoded below" : undefined);
      if (es.audio) {
        out.add("audioObjectType", es.audio.objectType, AAC_OBJECT_TYPES[es.audio.objectType]);
        out.add("samplingFrequency", num(es.audio.sampleRate), "Hz");
        out.add("channelConfiguration", es.audio.channels, { 1: "mono", 2: "stereo", 6: "5.1" }[es.audio.channels]);
      }
      out.add("codec string", codecString(node.parent), "mp4a.<objectTypeIndication>.<audioObjectType>");
    }
  },

  dOps: {
    decode(r, out) {
      out.add("Version", r.u8());
      out.add("OutputChannelCount", r.u8());
      const preSkip = r.u16();
      out.add("PreSkip", preSkip, `${(preSkip / 48).toFixed(2)} ms of decoder priming at 48 kHz to discard`);
      out.add("InputSampleRate", num(r.u32()), "the original rate; Opus always decodes at 48 kHz");
      out.add("OutputGain", r.i16() / 256, "dB");
      out.add("ChannelMappingFamily", r.u8());
    }
  },

  data: {
    decode(r, out) {
      const type = r.u32();
      r.skip(4);
      if (type === 1) out.add("value", r.string(r.remaining), "UTF-8 text");
      else out.add("value", `${num(r.remaining)} bytes`, `well-known type ${type}`);
    }
  },

  mdat: {
    noPayload: true,
    decode(r, out, node) {
      const size = node.size - node.headerSize;
      out.add("data size", `${num(size)} bytes`, "encoded audio and video samples with no structure of their own");
      const root = rootOf(node);
      const index = root.children.indexOf(node);
      const previous = root.children[index - 1];
      if (previous?.type === "moof") out.add("described by", `the moof at byte ${num(previous.offset)}`, "its trun entries give each sample's size and position here");
      else if (find(root, "moov")) out.add("described by", "the moov sample tables", "stco gives chunk offsets in here, stsz the size of each sample");
    }
  },

  free: { noPayload: true, decode(r, out, node) { out.add("size", `${num(node.size - node.headerSize)} bytes`, "padding: players ignore it"); } },
  skip: { noPayload: true, decode(r, out, node) { out.add("size", `${num(node.size - node.headerSize)} bytes`, "padding: players ignore it"); } }
};

for (const type of VISUAL_ENTRIES) {
  decoders[type] = {
    decode(r, out, node) {
      r.skip(6);
      out.add("data_reference_index", r.u16(), "which dref entry holds the media; 1 = this file");
      r.skip(16);
      out.add("width", r.u16(), "coded width in pixels");
      out.add("height", r.u16(), "coded height in pixels");
      out.add("horizresolution", r.fixed16(), "72 dpi, by convention");
      out.add("vertresolution", r.fixed16());
      r.skip(4);
      out.add("frame_count", r.u16(), "frames per sample, always 1");
      const n = Math.min(r.u8(), 31);
      out.add("compressorname", r.string(n) || "(empty)");
      r.skip(31 - n);
      out.add("depth", `0x${r.u16().toString(16)}`, "0x18 = colour with no alpha");
      out.add("codec string", codecString(node) ?? node.type, node.type === "encv" ? "the original format, from sinf/frma" : "built from the configuration box inside this entry");
    }
  };
}

for (const type of AUDIO_ENTRIES) {
  decoders[type] = {
    decode(r, out, node) {
      r.skip(6);
      out.add("data_reference_index", r.u16(), "which dref entry holds the media; 1 = this file");
      const version = r.u16();
      if (version) out.add("version", version, "QuickTime sound description version");
      r.skip(6);
      out.add("channelcount", r.u16());
      out.add("samplesize", r.u16(), "bits per sample");
      r.skip(4);
      out.add("samplerate", num(r.u32() >>> 16), "Hz (16.16 fixed point, so rates above 65535 Hz are stored elsewhere)");
      out.add("codec string", codecString(node) ?? node.type, node.type === "enca" ? "the original format, from sinf/frma" : undefined);
    }
  };
}

function groupingNote(type) {
  return {
    roll: "roll recovery: how many samples to decode before audio is correct",
    prol: "pre-roll before the sample",
    seig: "per-sample encryption settings (e.g. key rotation)",
    sync: "NAL unit type of sync samples",
    rap: "random access points",
    "rap ": "random access points",
    tele: "temporal level"
  }[type];
}

function groupEntry(r, type, length) {
  const start = r.pos;
  let text;
  if (type === "roll" || type === "prol") {
    const n = r.i16();
    text = `roll_distance ${n}${type === "roll" ? ` (decode ${Math.abs(n)} sample(s) ${n < 0 ? "before" : "after"} to get correct output)` : ""}`;
  } else if (type === "seig") {
    r.u8();
    const pattern = r.u8();
    const isProtected = r.u8();
    const ivSize = r.u8();
    text = `protected ${isProtected}, IV size ${ivSize}, pattern ${pattern >> 4}:${pattern & 15}, KID ${r.uuid()}`;
    if (isProtected && !ivSize) text += `, constant IV ${r.hex(r.u8())}`;
  } else if (type === "sync") {
    text = `NAL unit type ${r.u8() & 63}`;
  } else if (type === "rap ") {
    const b = r.u8();
    text = b & 0x80 ? `${b & 0x7f} leading sample(s)` : "leading samples unknown";
  } else if (length) {
    text = r.hex(length);
  } else {
    // Version 0 boxes do not say how long an unknown entry is.
    text = `${r.remaining} bytes (entry layout unknown)`;
    r.pos = r.end;
  }
  if (length) r.pos = start + length;
  return text;
}

// Maps a 1-based sample number to its decode time using stts.
function sampleTimeLookup(stts) {
  if (!stts) return undefined;
  const runs = safe(() => {
    const r = payloadReader(stts, 4);
    const count = r.u32();
    const list = [];
    for (let i = 0; i < count; i += 1) list.push([r.u32(), r.u32()]);
    return list;
  });
  if (!runs) return undefined;
  return (n) => {
    let left = n - 1;
    let time = 0;
    for (const [count, delta] of runs) {
      if (left < count) return time + left * delta;
      time += count * delta;
      left -= count;
    }
    return undefined;
  };
}

// ---------------------------------------------------------------------------

export function isFullBox(type) {
  return Boolean(decoders[type]?.full);
}

export function decodeBox(node) {
  const out = { fields: [], table: null, error: null, version: undefined, flags: undefined, flagNames: null };
  out.add = (name, value, note) => {
    if (value === undefined) return;
    out.fields.push({ name, value: String(value), note });
  };
  const decoder = decoders[node.type];
  // mdat and padding are never read into memory; their decoders only use the header.
  if (!decoder || (!node.bytes && !decoder.noPayload)) return out;
  const r = node.bytes ? payloadReader(node) : null;
  try {
    const ctx = { movieTimescale: tracksOf(rootOf(node)).movieTimescale, track: trackFor(node) };
    if (decoder.full) {
      ctx.version = r.u8();
      ctx.flags = r.u24();
      out.version = ctx.version;
      out.flags = ctx.flags;
      if (decoder.flagNames) out.flagNames = `${flagsHex(ctx.flags)}: ${setFlags(ctx.flags, decoder.flagNames)}`;
    }
    decoder.decode(r, out, node, ctx);
  } catch (error) {
    out.error = `Stopped decoding: ${error.message}.`;
  }
  // Rows are read lazily; give each table call a fresh reader positioned where decoding left it.
  if (out.table) {
    const position = r.pos;
    const { rows } = out.table;
    out.table.rows = (limit) => {
      const saved = r.pos;
      r.pos = position;
      try {
        return { rows: rows(limit), error: null };
      } catch (error) {
        return { rows: [], error: `Could not read the entries: ${error.message}.` };
      } finally {
        r.pos = saved;
      }
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// A summary of the whole file, shown when the file itself is selected.

export function summarise(root) {
  const top = root.children.map((child) => child.type);
  const moov = find(root, "moov");
  const fragments = root.children.filter((child) => child.type === "moof").length;
  const moovIndex = top.indexOf("moov");
  const mdatIndex = top.indexOf("mdat");
  let layout;
  if (top[0] === "styp" || (!moov && fragments)) layout = "Media segment: fragments with no moov. A player needs the matching initialisation segment first.";
  else if (moov && fragments) layout = `Fragmented MP4: a moov with mvex for setup, then ${fragments} moof + mdat fragment(s). This is how DASH, HLS (fMP4) and MSE players consume media.`;
  else if (moov && findPath(moov, "mvex")) layout = "Initialisation segment: a moov with mvex and no media. The samples arrive in separate fragment files.";
  else if (moov && mdatIndex >= 0 && moovIndex < mdatIndex) layout = "Progressive MP4 with fast start: the moov comes before the mdat, so playback can begin before the whole file has downloaded.";
  else if (moov && mdatIndex >= 0) layout = "Progressive MP4 with the moov at the end: a player must fetch the end of the file (or all of it) before it can start.";
  else if (moov) layout = "A moov with no media data: either an initialisation-style file or one that is cut short.";
  else layout = "No moov or moof found: this may not be a playable MP4.";
  const problems = root.children.filter((child) => child.error).map((child) => `${child.type === "!err" ? "At" : `${child.type} at`} byte ${num(child.offset)}: ${child.error}`);

  const ftyp = find(root, "ftyp") ?? find(root, "styp");
  const brandList = ftyp ? safe(() => {
    const r = payloadReader(ftyp);
    const list = [r.fourcc()];
    r.skip(4);
    while (r.remaining >= 4) list.push(r.fourcc());
    return [...new Set(list.map((b) => b.trim()))];
  }) : undefined;

  const { tracks, movieTimescale } = tracksOf(root);
  const duration = safe(() => {
    const r = payloadReader(find(moov, "mvhd"));
    const v = r.u8();
    r.skip(3 + (v === 1 ? 16 : 8) + 4);
    return v === 1 ? r.u64() : r.u32();
  });

  // Fragmented tracks have empty sample tables: add up trun durations instead.
  const fragmentTime = new Map();
  if (fragments) {
    for (const node of walk(root)) {
      if (node.type !== "trun") continue;
      const decoded = decodeBox(node);
      const id = safe(() => readTfhd(find(node.parent, "tfhd")).trackId);
      const total = Number(decoded.fields.find((f) => f.name === "run duration")?.value.replace(/,/g, ""));
      if (id !== undefined && Number.isFinite(total)) fragmentTime.set(id, (fragmentTime.get(id) ?? 0) + total);
    }
  }

  const trackRows = [...tracks.values()].map((track) => {
    const entry = track.entry;
    const details = entry ? safe(() => {
      const r = payloadReader(entry, 6 + 2);
      if (VISUAL_ENTRIES.has(entry.type)) { r.skip(16); return `${r.u16()}×${r.u16()}`; }
      if (AUDIO_ENTRIES.has(entry.type)) { r.skip(8); const ch = r.u16(); r.skip(6); return `${ch} ch, ${num(r.u32() >>> 16)} Hz`; }
      return undefined;
    }) : undefined;
    const mdhdDuration = safe(() => {
      const r = payloadReader(findPath(track.trak, "mdia", "mdhd"));
      const v = r.u8();
      r.skip(3 + (v === 1 ? 16 : 8) + 4);
      return v === 1 ? r.u64() : r.u32();
    });
    const ticks = mdhdDuration || fragmentTime.get(track.id);
    const scheme = entry && safe(() => payloadReader(findPath(entry, "sinf", "schm"), 4).fourcc());
    return {
      id: track.id,
      kind: HANDLERS[track.handler] ?? track.handler ?? "unknown",
      codec: codecString(entry) ?? "unknown",
      details: details ?? "",
      timescale: track.timescale,
      duration: ticks ? `${seconds(ticks, track.timescale)}${mdhdDuration ? "" : " (from fragments)"}` : "",
      encryption: scheme ? `${scheme} (${SCHEMES[scheme] ?? "unknown scheme"})` : "",
      trak: track.trak
    };
  });

  const pssh = [...walk(root)].filter((node) => node.type === "pssh").map((node) => safe(() => SYSTEM_IDS[payloadReader(node, 4).uuid()] ?? "unknown system"));

  return {
    layout,
    brands: brandList,
    duration: duration ? seconds(duration, movieTimescale) : undefined,
    fragments,
    tracks: trackRows,
    pssh,
    problems
  };
}
