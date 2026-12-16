// Decodes RFC 6381 codec strings ("avc1.64001f", "mp4a.40.2", ...) into their parts.
//
// decodeCodec(text) returns
//   {
//     input, ok, family, kind ("video" | "audio" | "text" | undefined),
//     summary,                      one line in plain words
//     parts: [{ text, sep, label, meaning }],   the string split into its fields, in order;
//                                   `sep` is the text before the part ("." or "")
//     notes: [string],              what the values allow or imply
//     warnings: [string],           things that are wrong or unusual
//     lesson,                       a lesson slug that explains this codec
//     probe                         a configuration to ask MediaCapabilities about
//   }
//
// parseCodecInput(text) splits what a user pastes (a bare string, a list, a full
// MIME type or an HLS CODECS attribute) into { mime, codecs }.

import {
  AAC_OBJECT_TYPES,
  AVC_PROFILES,
  HEVC_PROFILES,
  MATRIX,
  OBJECT_TYPES,
  PRIMARIES,
  TRANSFER,
  dynamicRange
} from "../shared/media-tables.js";

const CODEC_LESSON = "media-files-containers";
const COLOUR_LESSON = "video-fundamentals";

// ---------------------------------------------------------------------------
// Input

export function parseCodecInput(text) {
  const input = text.trim();
  if (!input) return { mime: undefined, codecs: [] };

  // A MIME type such as video/mp4; codecs="avc1.64001f, mp4a.40.2", or an HLS
  // attribute list containing CODECS="...".
  const codecsParam = /codecs\s*=\s*(?:"([^"]*)"|'([^']*)'|([^;\s]+))/i.exec(input);
  const mimeMatch = /^\s*([a-z]+\/[a-z0-9.+-]+)/i.exec(input);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : undefined;

  let list;
  if (codecsParam) list = codecsParam[1] ?? codecsParam[2] ?? codecsParam[3];
  else if (mime) list = "";
  else list = input;

  const codecs = list
    .split(/[\s,]+/)
    .map((item) => item.replace(/^["']|["']$/g, ""))
    .filter(Boolean);
  return { mime, codecs };
}

// The container a codec usually travels in, for building a MIME type to test.
export function defaultMime(decoded) {
  const prefix = decoded.input.split(".")[0].toLowerCase();
  if (["vp8", "vorbis", "vp9"].includes(prefix)) {
    return decoded.kind === "audio" ? "audio/webm" : "video/webm";
  }
  if (decoded.kind === "audio") return "audio/mp4";
  if (decoded.kind === "text") return "application/mp4";
  return "video/mp4";
}

export function mimeFor(container, codecs) {
  return `${container}; codecs="${codecs.join(", ")}"`;
}

// ---------------------------------------------------------------------------
// Helpers

function result(input, fields) {
  return {
    input,
    ok: true,
    parts: [],
    notes: [],
    warnings: [],
    lesson: CODEC_LESSON,
    ...fields
  };
}

const part = (text, label, meaning, sep = ".") => ({ text, sep, label, meaning });
const isHex = (s, n) => new RegExp(`^[0-9a-f]{${n}}$`, "i").test(s);
const isDec = (s) => /^\d+$/.test(s);
const mbps = (kbps) => (kbps >= 1000 ? `${(kbps / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} Mbit/s` : `${kbps} kbit/s`);

function videoProbe(example, bitrateKbps) {
  const m = /(\d+)×(\d+) at ([\d.]+)/.exec(example ?? "");
  if (!m) return undefined;
  return {
    width: Number(m[1]),
    height: Number(m[2]),
    framerate: Number(m[3]),
    bitrate: Math.round((bitrateKbps ?? 5000) * 1000 * 0.8)
  };
}

const AUDIO_PROBE = { channels: "2", bitrate: 128000, samplerate: 48000 };

// Optional colour fields shared by vp09 and av01: primaries, transfer, matrix, range.
function colourParts(primaries, transfer, matrix, range, out) {
  const p = Number(primaries);
  const t = Number(transfer);
  const m = Number(matrix);
  out.parts.push(part(primaries, "colour primaries", PRIMARIES[p] ? `${p} = ${PRIMARIES[p]}` : `${p} = not a defined value`));
  out.parts.push(part(transfer, "transfer characteristics", TRANSFER[t] ? `${t} = ${TRANSFER[t]}` : `${t} = not a defined value`));
  out.parts.push(part(matrix, "matrix coefficients", MATRIX[m] ? `${m} = ${MATRIX[m]}` : `${m} = not a defined value`));
  out.parts.push(part(range, "full range flag", Number(range) ? "1 = full range (0–255 for 8-bit)" : "0 = limited (studio) range (16–235 for 8-bit luma)"));
  for (const [value, table, name] of [[p, PRIMARIES, "colour primaries"], [t, TRANSFER, "transfer characteristics"], [m, MATRIX, "matrix coefficients"]]) {
    if (!table[value]) out.warnings.push(`${value} is not a defined value for ${name}.`);
  }
  out.notes.push(`Colour: ${PRIMARIES[p] ?? "unknown"} primaries, ${TRANSFER[t] ?? "unknown"} transfer, ${dynamicRange(t)}.`);
  out.colourLesson = COLOUR_LESSON;
  return dynamicRange(t);
}

// ---------------------------------------------------------------------------
// H.264 / AVC: avc1.PPCCLL

const AVC_LEVELS = {
  10: ["1", "176×144 at 15 fps", 64],
  9: ["1b", "176×144 at 15 fps", 128],
  11: ["1.1", "352×288 at 7.5 fps", 192],
  12: ["1.2", "352×288 at 15 fps", 384],
  13: ["1.3", "352×288 at 30 fps", 768],
  20: ["2", "352×288 at 30 fps", 2000],
  21: ["2.1", "352×576 at 25 fps", 4000],
  22: ["2.2", "720×576 at 12.5 fps", 4000],
  30: ["3", "720×576 at 25 fps", 10000],
  31: ["3.1", "1280×720 at 30 fps", 14000],
  32: ["3.2", "1280×720 at 60 fps", 20000],
  40: ["4", "1920×1080 at 30 fps", 20000],
  41: ["4.1", "1920×1080 at 30 fps", 50000],
  42: ["4.2", "1920×1080 at 60 fps", 50000],
  50: ["5", "2560×1920 at 30 fps", 135000],
  51: ["5.1", "3840×2160 at 30 fps", 240000],
  52: ["5.2", "3840×2160 at 60 fps", 240000],
  60: ["6", "8192×4320 at 30 fps", 240000],
  61: ["6.1", "8192×4320 at 60 fps", 480000],
  62: ["6.2", "8192×4320 at 120 fps", 800000]
};

// High profiles may use more bits than the level's base limit.
const AVC_BITRATE_FACTOR = { 100: 1.25, 110: 3, 122: 4, 244: 4, 44: 4 };

function avcProfileName(profile, flags) {
  const set = (n) => Boolean(flags & (0x80 >> n));
  if (profile === 66 && set(1)) return "Constrained Baseline";
  if (profile === 100 && set(4) && set(5)) return "Constrained High";
  if (profile === 100 && set(4)) return "Progressive High";
  if ([110, 122, 244].includes(profile) && set(3)) return `${AVC_PROFILES[profile].replace(" Predictive", "")} Intra`;
  return AVC_PROFILES[profile];
}

function avcFlagMeanings(profile, flags, levelIdc) {
  const out = [];
  const names = ["constraint_set0", "constraint_set1", "constraint_set2", "constraint_set3", "constraint_set4", "constraint_set5"];
  const baseFamily = [66, 77, 88].includes(profile);
  for (let n = 0; n < 6; n += 1) {
    if (!(flags & (0x80 >> n))) continue;
    let meaning = names[n];
    if (n === 0) meaning += " (decodable by a Baseline decoder)";
    if (n === 1) meaning += " (decodable by a Main decoder)";
    if (n === 2) meaning += " (decodable by an Extended decoder)";
    if (n === 3) meaning += baseFamily && levelIdc === 11 ? " (level 1b)" : [110, 122, 244, 44].includes(profile) ? " (intra-only profile)" : "";
    if (n === 4) meaning += [77, 88, 100, 118, 128].includes(profile) ? " (progressive frames only)" : "";
    if (n === 5) meaning += [77, 88, 100].includes(profile) ? " (no B slices)" : "";
    out.push(meaning);
  }
  return out;
}

function decodeAvc(input) {
  const [entry, ...rest] = input.split(".");
  const fourcc = entry.toLowerCase();
  const out = result(input, {
    family: "H.264 / AVC",
    kind: "video",
    lesson: CODEC_LESSON
  });
  out.parts.push(
    part(entry, "sample entry", fourcc === "avc3"
      ? "avc3: H.264, parameter sets (SPS/PPS) may be sent in the stream as well as the sample entry"
      : "avc1: H.264, parameter sets (SPS/PPS) are stored in the avcC box of the sample entry", "")
  );

  if (rest.length === 0) {
    out.summary = "H.264 with no profile or level";
    out.warnings.push("The string has no profile and level. Use the full form avc1.PPCCLL: browsers may reject a bare avc1, or guess.");
    return out;
  }

  let profile;
  let flags = 0;
  let levelIdc;

  if (rest.length === 2 && isDec(rest[0]) && isDec(rest[1])) {
    // The old Apple form, avc1.<profile>.<level> in decimal.
    profile = Number(rest[0]);
    levelIdc = Number(rest[1]);
    out.parts.push(part(rest[0], "profile_idc (decimal)", `${profile} = ${AVC_PROFILES[profile] ?? "unknown profile"}`));
    out.parts.push(part(rest[1], "level_idc (decimal)", AVC_LEVELS[levelIdc] ? `${levelIdc} = level ${AVC_LEVELS[levelIdc][0]}` : `${levelIdc} = not a defined level`));
    out.warnings.push(`This is the old decimal form (avc1.${rest[0]}.${rest[1]}). The standard form is ${fourcc}.${profile.toString(16).padStart(2, "0")}00${levelIdc.toString(16).padStart(2, "0")}; use that in manifests and MSE.`);
  } else if (rest.length === 1 && isHex(rest[0], 6)) {
    const hex = rest[0];
    profile = parseInt(hex.slice(0, 2), 16);
    flags = parseInt(hex.slice(2, 4), 16);
    levelIdc = parseInt(hex.slice(4, 6), 16);
    const flagMeanings = avcFlagMeanings(profile, flags, levelIdc);
    out.parts.push(part(hex.slice(0, 2), "profile_idc", `0x${hex.slice(0, 2)} = ${profile} = ${AVC_PROFILES[profile] ?? "unknown profile"}`));
    out.parts.push(part(hex.slice(2, 4), "constraint flags", flagMeanings.length ? flagMeanings.join(", ") : "none set", ""));
    out.parts.push(part(hex.slice(4, 6), "level_idc", AVC_LEVELS[levelIdc] ? `0x${hex.slice(4, 6)} = ${levelIdc} = level ${AVC_LEVELS[levelIdc][0]}` : `0x${hex.slice(4, 6)} = ${levelIdc}, not a defined level`, ""));
    if (flags & 0x03) out.warnings.push("The two lowest constraint bits are reserved and should be 0.");
  } else {
    out.ok = false;
    out.summary = "Not a valid H.264 codec string";
    out.parts.push(part(rest.join("."), "?", "expected six hex digits: profile, constraint flags, level"));
    out.warnings.push(`After ${entry}. there should be exactly six hex digits (PPCCLL), for example ${fourcc}.64001f.`);
    return out;
  }

  if (!AVC_PROFILES[profile]) out.warnings.push(`${profile} is not an H.264 profile_idc.`);
  if (!AVC_LEVELS[levelIdc]) out.warnings.push(`${levelIdc} is not an H.264 level_idc. Levels are written as ten times the level number, in hex: 3.1 is 0x1f.`);

  const isLevel1b = levelIdc === 9 || (levelIdc === 11 && [66, 77, 88].includes(profile) && flags & 0x10);
  const level = AVC_LEVELS[isLevel1b ? 9 : levelIdc];
  const profileName = avcProfileName(profile, flags) ?? `profile ${profile}`;
  out.summary = `${profileName} profile${level ? `, level ${level[0]}` : ""}`;
  if (level) {
    const factor = AVC_BITRATE_FACTOR[profile] ?? 1;
    out.notes.push(`Level ${level[0]} allows about ${level[1]} and up to ${mbps(level[2] * factor)} of video${factor > 1 ? ` (the ${AVC_PROFILES[profile]} limit is ${factor}× the base level limit)` : ""}.`);
    out.probe = { video: videoProbe(level[1], level[2] * factor) };
  }
  if (profile === 66 && !(flags & 0x40)) out.notes.push("Plain Baseline (without constraint_set1) allows features few decoders support. Most encoders mean Constrained Baseline, 42E0 or 42C0.");
  if ([110, 122, 244, 44].includes(profile)) out.notes.push(`${AVC_PROFILES[profile]} is a professional profile: browsers and phones usually cannot decode it.`);
  if (fourcc === "avc3") out.notes.push("avc3 lets the encoder change SPS/PPS mid-stream. Some players only support avc1.");
  return out;
}

// ---------------------------------------------------------------------------
// H.265 / HEVC: hvc1.[A-C]P.COMPAT.TLEVEL[.CC...]

const HEVC_LEVELS = {
  30: ["1", "176×144 at 15 fps", 128],
  60: ["2", "352×288 at 30 fps", 1500],
  63: ["2.1", "640×360 at 30 fps", 3000],
  90: ["3", "960×540 at 30 fps", 6000],
  93: ["3.1", "1280×720 at 33.7 fps", 10000],
  120: ["4", "2048×1080 at 30 fps", 12000, 30000],
  123: ["4.1", "2048×1080 at 60 fps", 20000, 50000],
  150: ["5", "4096×2160 at 30 fps", 25000, 100000],
  153: ["5.1", "4096×2160 at 60 fps", 40000, 160000],
  156: ["5.2", "4096×2160 at 120 fps", 60000, 240000],
  180: ["6", "8192×4320 at 30 fps", 60000, 240000],
  183: ["6.1", "8192×4320 at 60 fps", 120000, 480000],
  186: ["6.2", "8192×4320 at 120 fps", 240000, 800000]
};

function hevcConstraints(bytes, profile) {
  const out = [];
  const [b0 = 0, b1 = 0] = bytes;
  if (b0 & 0x80) out.push("progressive source");
  if (b0 & 0x40) out.push("interlaced source");
  if (b0 & 0x20) out.push("no frame packing (non-packed)");
  if (b0 & 0x10) out.push("frames only, no fields");
  if (profile === 4 || profile === 10) {
    if (b0 & 0x08) out.push("max 12-bit");
    if (b0 & 0x04) out.push("max 10-bit");
    if (b0 & 0x02) out.push("max 8-bit");
    if (b0 & 0x01) out.push("max 4:2:2");
    if (b1 & 0x80) out.push("max 4:2:0");
    if (b1 & 0x40) out.push("monochrome only");
    if (b1 & 0x20) out.push("intra only");
    if (b1 & 0x10) out.push("one picture only");
    if (b1 & 0x08) out.push("lower bit rate");
  }
  return out;
}

function decodeHevc(input, { family = "H.265 / HEVC", dolby = false } = {}) {
  const [entry, ...rest] = input.split(".");
  const fourcc = entry.toLowerCase();
  const out = result(input, { family, kind: "video" });
  const inBand = fourcc === "hev1" || fourcc === "dvhe";
  out.parts.push(part(entry, "sample entry", inBand
    ? `${fourcc}: parameter sets (VPS/SPS/PPS) may be sent in the stream as well as the sample entry`
    : `${fourcc}: parameter sets (VPS/SPS/PPS) are stored only in the hvcC box of the sample entry`, ""));

  if (dolby) return out;

  if (rest.length < 3) {
    out.ok = rest.length === 0;
    out.summary = "H.265 with no profile, tier or level";
    out.warnings.push("An HEVC codec string needs profile, compatibility flags and tier-level, for example hvc1.1.6.L93.B0.");
    return out;
  }

  const [profilePart, compatPart, tierLevel, ...constraintParts] = rest;
  const pm = /^([ABC]?)(\d+)$/i.exec(profilePart);
  const tl = /^([LH])(\d+)$/i.exec(tierLevel);
  if (!pm || !/^[0-9a-f]{1,8}$/i.test(compatPart) || !tl || constraintParts.length > 6 || !constraintParts.every((c) => /^[0-9a-f]{1,2}$/i.test(c))) {
    out.ok = false;
    out.summary = "Not a valid HEVC codec string";
    out.parts.push(part(rest.join("."), "?", "expected profile.compatibility.tier-level[.constraints]"));
    out.warnings.push("The format is hvc1.<profile>.<compatibility flags in hex>.<L or H><level × 30>[.<up to six constraint bytes in hex>], for example hvc1.2.4.L153.B0.");
    return out;
  }

  const space = pm[1].toUpperCase();
  const profile = Number(pm[2]);
  const compat = parseInt(compatPart, 16);
  const high = tl[1].toUpperCase() === "H";
  const levelIdc = Number(tl[2]);
  const constraints = constraintParts.map((c) => parseInt(c, 16));
  const level = HEVC_LEVELS[levelIdc];

  const compatible = [];
  for (let i = 0; i < 32; i += 1) if (compat & (1 << i)) compatible.push(i);

  if (space) out.parts.push(part(space, "profile space", `${space} = profile space ${space.charCodeAt(0) - 64}; only 0 (no letter) is used in practice`));
  out.parts.push(part(pm[2], "profile_idc", `${profile} = ${HEVC_PROFILES[profile] ?? "unknown profile"}`, space ? "" : "."));
  out.parts.push(part(compatPart, "compatibility flags", compatible.length ? `also decodable as: ${compatible.map((i) => HEVC_PROFILES[i] ?? `profile ${i}`).join(", ")} (the flags are written bit-reversed, in hex)` : "none set"));
  out.parts.push(part(tl[1], "tier", high ? "H = High tier (higher bitrates, for contribution and premium streams)" : "L = Main tier"));
  out.parts.push(part(tl[2], "level_idc", level ? `${levelIdc} = level ${level[0]} (level × 30)` : `${levelIdc}, not a defined level`, ""));
  constraintParts.forEach((text, i) => {
    const meaning = i === 0 ? hevcConstraints(constraints, profile) : i === 1 && (profile === 4 || profile === 10) ? ["range extension flags, see above"] : [];
    out.parts.push(part(text, `constraint byte ${i + 1}`, i === 0 ? (meaning.length ? meaning.join(", ") : "no flags set") : meaning.join(", ") || "reserved or profile-specific bits"));
  });

  if (space) out.warnings.push("A profile space other than 0 is reserved; decoders are expected to ignore such streams.");
  if (!HEVC_PROFILES[profile]) out.warnings.push(`${profile} is not an HEVC profile.`);
  if (!level) out.warnings.push(`${levelIdc} is not an HEVC level. The value is the level × 30: 3.1 is 93, 4.1 is 123, 5.1 is 153.`);
  if (high && levelIdc < 120) out.warnings.push("The High tier only exists from level 4 upward.");
  if (constraintParts.length && /^0+$/.test(constraintParts.at(-1))) out.warnings.push("Trailing zero constraint bytes should be left out.");
  if (profile && !(compat & (1 << profile))) out.notes.push(`Encoders normally set the compatibility flag for their own profile (bit ${profile}); it is not set here.`);

  out.summary = `${HEVC_PROFILES[profile] ?? `Profile ${profile}`} profile, ${high ? "High" : "Main"} tier${level ? `, level ${level[0]}` : ""}`;
  if (level) {
    const limit = high ? level[3] : level[2];
    if (limit) out.notes.push(`Level ${level[0]} allows about ${level[1]} and up to ${mbps(limit)} in the ${high ? "High" : "Main"} tier.`);
    out.probe = { video: videoProbe(level[1], limit) };
  }
  if (profile === 2) out.notes.push("Main 10 allows 10-bit video, which HDR10 and HLG need. The codec string does not say whether the stream is HDR: that is in the VUI and the colr box.");
  if (fourcc === "hvc1") out.notes.push("Apple devices (Safari, HLS) require hvc1 rather than hev1 for HEVC in MP4.");
  if (fourcc === "hev1") out.notes.push("Safari and Apple HLS do not play hev1. Re-mux as hvc1 (ffmpeg: -tag:v hvc1) for Apple devices.");
  return out;
}

// ---------------------------------------------------------------------------
// AV1: av01.P.LLT.DD[.M.CCC.cp.tc.mc.F]

const AV1_LEVELS = {
  0: ["2.0", "426×240 at 30 fps", 1500],
  1: ["2.1", "640×360 at 30 fps", 3000],
  4: ["3.0", "854×480 at 30 fps", 6000],
  5: ["3.1", "1280×720 at 30 fps", 10000],
  8: ["4.0", "1920×1080 at 30 fps", 12000, 30000],
  9: ["4.1", "1920×1080 at 60 fps", 20000, 50000],
  12: ["5.0", "3840×2160 at 30 fps", 30000, 100000],
  13: ["5.1", "3840×2160 at 60 fps", 40000, 160000],
  14: ["5.2", "3840×2160 at 120 fps", 60000, 240000],
  15: ["5.3", "3840×2160 at 120 fps", 60000, 240000],
  16: ["6.0", "7680×4320 at 30 fps", 60000, 240000],
  17: ["6.1", "7680×4320 at 60 fps", 100000, 480000],
  18: ["6.2", "7680×4320 at 120 fps", 160000, 800000],
  19: ["6.3", "7680×4320 at 120 fps", 160000, 800000]
};
const AV1_PROFILES = { 0: "Main", 1: "High", 2: "Professional" };
const CHROMA_POSITION = { 0: "unknown sample position", 1: "vertical (left) sample position", 2: "colocated (top-left) sample position" };

function decodeAv1(input) {
  const [entry, ...rest] = input.split(".");
  const out = result(input, { family: "AV1", kind: "video" });
  out.parts.push(part(entry, "sample entry", "av01: AV1, with the av1C box in the sample entry", ""));

  // Three required fields, then six optional colour fields that come all together.
  const valid =
    (rest.length === 3 || rest.length === 9) &&
    /^\d$/.test(rest[0]) &&
    /^\d{2}[MH]$/i.test(rest[1]) &&
    /^\d{2}$/.test(rest[2]) &&
    (rest.length === 3 ||
      (/^[01]$/.test(rest[3]) && /^[01]{2}[0-3]$/.test(rest[4]) && /^\d{2}$/.test(rest[5]) && /^\d{2}$/.test(rest[6]) && /^\d{2}$/.test(rest[7]) && /^[01]$/.test(rest[8])));

  if (!valid) {
    out.ok = false;
    out.summary = "Not a valid AV1 codec string";
    if (rest.length) out.parts.push(part(rest.join("."), "?", "expected profile.levelTier.bitDepth[.mono.chroma.primaries.transfer.matrix.range]"));
    out.warnings.push(
      rest.length > 3 && rest.length < 9
        ? "The colour fields are all-or-nothing: give all six (mono.chroma.primaries.transfer.matrix.range) or none."
        : "The format is av01.<profile>.<level><tier>.<bitDepth>, for example av01.0.08M.08, optionally followed by .<mono>.<chroma>.<primaries>.<transfer>.<matrix>.<range>."
    );
    return out;
  }

  const profile = Number(rest[0]);
  const levelIdx = Number(rest[1].slice(0, 2));
  const tier = rest[1][2].toUpperCase();
  const depth = Number(rest[2]);
  const level = AV1_LEVELS[levelIdx];

  out.parts.push(part(rest[0], "seq_profile", `${profile} = ${AV1_PROFILES[profile] ?? "unknown profile"}`));
  out.parts.push(part(rest[1].slice(0, 2), "seq_level_idx", levelIdx === 31 ? "31 = no level limit" : level ? `${levelIdx} = level ${level[0]}` : `${levelIdx}, not a defined level`));
  out.parts.push(part(rest[1][2], "tier", tier === "H" ? "H = High tier" : "M = Main tier", ""));
  out.parts.push(part(rest[2], "bit depth", `${depth}-bit`));

  if (!AV1_PROFILES[profile]) out.warnings.push(`${profile} is not an AV1 profile (0, 1 or 2).`);
  if (!level && levelIdx !== 31) out.warnings.push(`seq_level_idx ${levelIdx} is not a defined AV1 level. The value counts from level 2.0: 4 levels per major number, so 08 is 4.0 and 13 is 5.1.`);
  if (tier === "H" && levelIdx < 8) out.warnings.push("The High tier only exists from level 4.0 upward.");
  if (![8, 10, 12].includes(depth)) out.warnings.push("The bit depth must be 08, 10 or 12.");
  if (depth === 12 && profile !== 2) out.warnings.push("12-bit AV1 needs the Professional profile (2).");

  let range = "SDR";
  if (rest.length === 9) {
    const [mono, chroma, primaries, transfer, matrix, full] = rest.slice(3);
    const subsampling = chroma.slice(0, 2);
    const chromaName = mono === "1" ? "monochrome" : { 11: "4:2:0", 10: "4:2:2", "00": "4:4:4" }[subsampling] ?? "invalid subsampling";
    out.parts.push(part(mono, "monochrome", mono === "1" ? "1 = monochrome (no colour)" : "0 = colour"));
    out.parts.push(part(chroma, "chroma subsampling", `${chromaName}, ${CHROMA_POSITION[Number(chroma[2])] ?? "invalid position"}`));
    range = colourParts(primaries, transfer, matrix, full, out);
    if (subsampling === "01") out.warnings.push("Chroma subsampling 01 (vertical only) does not exist in AV1.");
    if (profile === 0 && subsampling !== "11" && mono !== "1") out.warnings.push("The Main profile only allows 4:2:0 or monochrome.");
    if (profile === 1 && subsampling !== "00") out.warnings.push("The High profile is for 4:4:4.");
  } else {
    out.notes.push("No colour fields, so the defaults apply: 4:2:0, BT.709, limited range (0.110.01.01.01.0).");
  }

  out.summary = `${AV1_PROFILES[profile] ?? `Profile ${profile}`} profile, ${levelIdx === 31 ? "no level limit" : level ? `level ${level[0]}` : "unknown level"}, ${tier === "H" ? "High" : "Main"} tier, ${depth}-bit${range !== "SDR" ? `, ${range}` : ""}`;
  if (level) {
    const limit = tier === "H" ? level[3] : level[2];
    if (limit) out.notes.push(`Level ${level[0]} allows about ${level[1]} and up to ${mbps(limit)} in the ${tier === "H" ? "High" : "Main"} tier.`);
    out.probe = { video: videoProbe(level[1], limit) };
  }
  return out;
}

// ---------------------------------------------------------------------------
// VP9: vp09.PP.LL.DD[.CC.cp.tc.mc.FF]

const VP9_LEVELS = {
  10: ["1", "256×144 at 15 fps", 200],
  11: ["1.1", "384×192 at 30 fps", 800],
  20: ["2", "480×256 at 30 fps", 1800],
  21: ["2.1", "640×384 at 30 fps", 3600],
  30: ["3", "1080×512 at 30 fps", 7200],
  31: ["3.1", "1280×768 at 30 fps", 12000],
  40: ["4", "2048×1088 at 30 fps", 18000],
  41: ["4.1", "2048×1088 at 60 fps", 30000],
  50: ["5", "4096×2176 at 30 fps", 60000],
  51: ["5.1", "4096×2176 at 60 fps", 120000],
  52: ["5.2", "4096×2176 at 120 fps", 180000],
  60: ["6", "8192×4352 at 30 fps", 180000],
  61: ["6.1", "8192×4352 at 60 fps", 240000],
  62: ["6.2", "8192×4352 at 120 fps", 480000]
};
const VP9_PROFILES = {
  0: "8-bit 4:2:0",
  1: "8-bit 4:2:2, 4:4:0 or 4:4:4",
  2: "10 or 12-bit 4:2:0",
  3: "10 or 12-bit 4:2:2, 4:4:0 or 4:4:4"
};
const VP9_CHROMA = { 0: "4:2:0, vertical sample position", 1: "4:2:0, colocated sample position", 2: "4:2:2", 3: "4:4:4" };

function decodeVp9(input) {
  const [entry, ...rest] = input.split(".");
  const out = result(input, { family: "VP9", kind: "video" });

  if (entry.toLowerCase() === "vp9") {
    out.parts.push(part(entry, "codec", "vp9: the short name, valid in WebM", ""));
    if (rest.length) out.parts.push(part(rest[0], "legacy suffix", "vp9.0: an older spelling of vp9"));
    out.summary = "VP9 (short form, no profile or level)";
    out.notes.push("The short form only works in WebM (video/webm). For MP4, and to say the profile and level, use vp09.PP.LL.DD.");
    return out;
  }

  out.parts.push(part(entry, "sample entry", "vp09: VP9, with the vpcC box in the sample entry", ""));
  const valid = (rest.length === 3 || rest.length === 8) && rest.every((v) => /^\d{2}$/.test(v));
  if (!valid) {
    out.ok = false;
    out.summary = "Not a valid VP9 codec string";
    if (rest.length) out.parts.push(part(rest.join("."), "?", "expected two-digit fields: profile.level.bitDepth[.chroma.primaries.transfer.matrix.range]"));
    out.warnings.push(
      rest.length > 3 && rest.length < 8
        ? "The optional fields are all-or-nothing: give all five (chroma.primaries.transfer.matrix.range) or none."
        : "The format is vp09.<profile>.<level>.<bitDepth>, each two digits, for example vp09.00.40.08."
    );
    return out;
  }

  const profile = Number(rest[0]);
  const levelIdc = Number(rest[1]);
  const depth = Number(rest[2]);
  const level = VP9_LEVELS[levelIdc];
  out.parts.push(part(rest[0], "profile", VP9_PROFILES[profile] ? `${profile} = ${VP9_PROFILES[profile]}` : `${profile}, not a VP9 profile`));
  out.parts.push(part(rest[1], "level", level ? `${rest[1]} = level ${level[0]}` : `${rest[1]}, not a defined level`));
  out.parts.push(part(rest[2], "bit depth", `${depth}-bit`));

  if (!VP9_PROFILES[profile]) out.warnings.push("VP9 profiles are 00 to 03.");
  if (!level) out.warnings.push(`${rest[1]} is not a VP9 level. Levels are written as two digits: 3.1 is 31, 4 is 40.`);
  if (![8, 10, 12].includes(depth)) out.warnings.push("The bit depth must be 08, 10 or 12.");
  if (profile <= 1 && depth !== 8) out.warnings.push(`Profile ${profile} is 8-bit only; ${depth}-bit needs profile ${profile + 2}.`);
  if (profile >= 2 && depth === 8) out.warnings.push(`Profile ${profile} is for 10 or 12-bit; 8-bit uses profile ${profile - 2}.`);

  let range = "SDR";
  if (rest.length === 8) {
    const [chroma, primaries, transfer, matrix, full] = rest.slice(3);
    const c = Number(chroma);
    out.parts.push(part(chroma, "chroma subsampling", VP9_CHROMA[c] ?? `${c}, not a defined value`));
    range = colourParts(primaries, transfer, matrix, full, out);
    if (!VP9_CHROMA[c]) out.warnings.push("Chroma subsampling must be 00 to 03.");
    if (c <= 1 && (profile === 1 || profile === 3)) out.warnings.push(`Profile ${profile} is for 4:2:2 or 4:4:4, but the chroma field says 4:2:0.`);
    if (c >= 2 && (profile === 0 || profile === 2)) out.warnings.push(`Profile ${profile} is 4:2:0 only, but the chroma field says ${VP9_CHROMA[c]}.`);
  } else {
    out.notes.push("No colour fields, so the defaults apply: 4:2:0, BT.709, limited range (01.01.01.01.00).");
  }

  out.summary = `Profile ${profile} (${VP9_PROFILES[profile] ?? "unknown"}), ${level ? `level ${level[0]}` : "unknown level"}, ${depth}-bit${range !== "SDR" ? `, ${range}` : ""}`;
  if (level) {
    out.notes.push(`Level ${level[0]} allows about ${level[1]} and up to about ${mbps(level[2])}.`);
    out.probe = { video: videoProbe(level[1], level[2]) };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dolby Vision: dvh1.PP.LL, dvhe, dvav, dva1, dav1

const DV_PROFILES = {
  4: "dual layer, HEVC 10-bit, SDR-compatible base layer (deprecated)",
  5: "single layer HEVC 10-bit, no fallback (Dolby Vision only)",
  7: "dual layer HEVC (Blu-ray), HDR10 base layer",
  8: "single layer HEVC 10-bit, with an HDR10, SDR or HLG fallback",
  9: "single layer AVC 8-bit, SDR fallback",
  10: "single layer AV1 10-bit"
};
const DV_LEVELS = {
  1: "1280×720 at 24 fps",
  2: "1280×720 at 30 fps",
  3: "1920×1080 at 24 fps",
  4: "1920×1080 at 30 fps",
  5: "1920×1080 at 60 fps",
  6: "3840×2160 at 24 fps",
  7: "3840×2160 at 30 fps",
  8: "3840×2160 at 48 fps",
  9: "3840×2160 at 60 fps",
  10: "3840×2160 at 120 fps",
  11: "7680×4320 at 60 fps",
  12: "7680×4320 at 120 fps",
  13: "7680×4320 at 120 fps (high bitrate)"
};
const DV_ENTRIES = {
  dvh1: "HEVC base, parameter sets in the sample entry (like hvc1)",
  dvhe: "HEVC base, parameter sets may also be in-band (like hev1)",
  dva1: "AVC base, parameter sets in the sample entry (like avc1)",
  dvav: "AVC base, parameter sets may also be in-band (like avc3)",
  dav1: "AV1 base"
};

function decodeDolbyVision(input) {
  const [entry, ...rest] = input.split(".");
  const fourcc = entry.toLowerCase();
  const out = result(input, { family: "Dolby Vision", kind: "video", lesson: COLOUR_LESSON });
  out.parts.push(part(entry, "sample entry", `${fourcc}: Dolby Vision, ${DV_ENTRIES[fourcc]}`, ""));
  if (rest.length !== 2 || !rest.every((v) => /^\d{2}$/.test(v))) {
    out.ok = false;
    out.summary = "Not a valid Dolby Vision codec string";
    out.warnings.push(`The format is ${fourcc}.<profile>.<level>, two digits each, for example dvh1.08.06.`);
    return out;
  }
  const profile = Number(rest[0]);
  const level = Number(rest[1]);
  out.parts.push(part(rest[0], "profile", DV_PROFILES[profile] ? `${profile} = ${DV_PROFILES[profile]}` : `${profile}, not a known profile`));
  out.parts.push(part(rest[1], "level", DV_LEVELS[level] ? `${level} = up to ${DV_LEVELS[level]}` : `${level}, not a known level`));
  if (!DV_PROFILES[profile]) out.warnings.push(`${profile} is not a Dolby Vision profile in use (4, 5, 7, 8, 9 or 10).`);
  if (!DV_LEVELS[level]) out.warnings.push("Dolby Vision levels run from 01 to 13.");
  const base = { dvh1: "hvc1", dvhe: "hev1", dva1: "avc1", dvav: "avc3", dav1: "av01" }[fourcc];
  if ((profile === 9 && !["dva1", "dvav"].includes(fourcc)) || (profile === 10 && fourcc !== "dav1") || ([4, 5, 7, 8].includes(profile) && !["dvh1", "dvhe"].includes(fourcc))) {
    out.warnings.push(`Profile ${profile} does not go with the ${fourcc} sample entry.`);
  }
  out.summary = `Dolby Vision profile ${profile}, level ${level}`;
  if (DV_LEVELS[level]) out.probe = { video: videoProbe(DV_LEVELS[level], 20000) };
  if (profile !== 5) out.notes.push(`Manifests usually list the base layer codec too (for example ${base}…), so players without Dolby Vision can fall back.`);
  if (profile === 5) out.notes.push("Profile 5 has no fallback: a player without Dolby Vision shows wrong colours, so offer a separate HDR10 or SDR rendition.");
  if (profile === 8) out.notes.push("Which fallback profile 8 carries (8.1 HDR10, 8.2 SDR, 8.4 HLG) is not in the codec string.");
  return out;
}

// ---------------------------------------------------------------------------
// MPEG-4 audio and friends: mp4a.OO[.A]

const AAC_NOTES = {
  2: "AAC-LC is the default for streaming: every browser and device decodes it.",
  5: "HE-AAC adds spectral band replication (SBR) for low bitrates, around 32–64 kbit/s stereo. A decoder that only knows AAC-LC plays the core at half the sample rate, so it sounds muffled rather than failing.",
  29: "HE-AAC v2 adds parametric stereo: a mono core plus stereo parameters, for very low bitrates (around 24–32 kbit/s).",
  42: "xHE-AAC (USAC) scales from very low bitrates to transparent quality and includes loudness control. Browser support is newer than for AAC-LC.",
  34: "MP3 carried in MP4 as an MPEG-4 audio object type."
};

function decodeMp4a(input) {
  const [entry, ...rest] = input.split(".");
  const out = result(input, { family: "MPEG-4 audio (mp4a)", kind: "audio", probe: { audio: AUDIO_PROBE } });
  out.parts.push(part(entry, "sample entry", "mp4a: MPEG-4 audio sample entry, configured by the esds box", ""));
  if (!rest.length) {
    out.summary = "MPEG audio with no object type";
    out.warnings.push("A bare mp4a does not say which codec is inside. Use mp4a.40.2 for AAC-LC.");
    return out;
  }
  const [oti, aot, ...extra] = rest;
  if (!isHex(oti, 2) || (aot !== undefined && !isDec(aot)) || extra.length) {
    out.ok = false;
    out.summary = "Not a valid mp4a codec string";
    out.warnings.push("The format is mp4a.<objectTypeIndication in hex>[.<audio object type in decimal>], for example mp4a.40.2.");
    return out;
  }
  const objectType = parseInt(oti, 16);
  out.parts.push(part(oti, "objectTypeIndication", `0x${oti} = ${OBJECT_TYPES[objectType] ?? "unknown object type"}`));
  if (!OBJECT_TYPES[objectType]) out.warnings.push(`0x${oti} is not a known objectTypeIndication.`);

  if (objectType === 0x40) {
    if (aot === undefined) {
      out.summary = "MPEG-4 audio with no audio object type";
      out.warnings.push("mp4a.40 needs the audio object type after it, such as mp4a.40.2 for AAC-LC.");
      return out;
    }
    const type = Number(aot);
    out.parts.push(part(aot, "audio object type", `${type} = ${AAC_OBJECT_TYPES[type] ?? "unknown audio object type"} (decimal)`));
    if (!AAC_OBJECT_TYPES[type]) out.warnings.push(`${type} is not a known MPEG-4 audio object type.`);
    if (aot.length > 1 && aot.startsWith("0")) out.warnings.push(`The object type is decimal and normally written without a leading zero: mp4a.40.${type}. Some browsers reject mp4a.40.0${type}.`);
    const name = { 2: "AAC-LC", 5: "HE-AAC", 29: "HE-AAC v2", 42: "xHE-AAC", 34: "MP3" }[type] ?? AAC_OBJECT_TYPES[type] ?? `Audio object type ${type}`;
    out.summary = `${name} (MPEG-4 audio)`;
    if (AAC_NOTES[type]) out.notes.push(AAC_NOTES[type]);
  } else {
    if (aot !== undefined) out.warnings.push(`A third field only applies to mp4a.40 (MPEG-4 audio).`);
    if (aot !== undefined) out.parts.push(part(aot, "?", "not used with this object type"));
    out.summary = OBJECT_TYPES[objectType] ?? "Unknown MPEG audio";
    if (objectType === 0x69 || objectType === 0x6b) out.notes.push("MP3 in MP4. Browsers also accept the shorter codec name mp3.");
    if (objectType === 0x67 || objectType === 0x66) out.notes.push("MPEG-2 AAC. Modern encoders signal AAC as MPEG-4 audio, mp4a.40.2.");
    if (objectType === 0xa5 || objectType === 0xa6) out.notes.push(`Normally written as ${objectType === 0xa5 ? "ac-3" : "ec-3"}.`);
    if (objectType === 0xad) out.notes.push("Normally written as opus.");
  }
  return out;
}

// ---------------------------------------------------------------------------
// Codecs named by a plain word

const SIMPLE = {
  opus: { family: "Opus", kind: "audio", summary: "Opus audio", meaning: "Opus: the default audio codec for WebM and WebRTC; in MP4 the sample entry is Opus with a dOps box", notes: ["Plays in all current browsers in WebM and MP4. Safari support for Opus in MP4 arrived later than in WebM."] },
  flac: { family: "FLAC", kind: "audio", summary: "FLAC lossless audio", meaning: "flac: lossless audio; in MP4 the sample entry is fLaC with a dfLa box" },
  vorbis: { family: "Vorbis", kind: "audio", summary: "Vorbis audio", meaning: "vorbis: older open audio codec, WebM and Ogg only", notes: ["Superseded by Opus. Safari does not play Vorbis."] },
  mp3: { family: "MP3", kind: "audio", summary: "MP3 audio", meaning: "mp3: MPEG-1/2 Layer III audio" },
  "ac-3": { family: "Dolby Digital (AC-3)", kind: "audio", summary: "Dolby Digital (AC-3)", meaning: "ac-3: Dolby Digital, up to 5.1 channels", notes: ["Most desktop browsers do not decode AC-3 in software. Support usually comes from the platform (Safari, Edge on Windows with the right codecs, TVs and set-top boxes)."] },
  "ec-3": { family: "Dolby Digital Plus (E-AC-3)", kind: "audio", summary: "Dolby Digital Plus (E-AC-3)", meaning: "ec-3: Dolby Digital Plus, up to 7.1 channels; can carry Dolby Atmos as joint object coding (JOC)", notes: ["Support depends on the platform, as with AC-3. Atmos in E-AC-3 is signalled in the manifest (for example a SupplementalProperty with JOC), not in the codec string."] },
  alac: { family: "Apple Lossless (ALAC)", kind: "audio", summary: "Apple Lossless audio", meaning: "alac: Apple Lossless Audio Codec" },
  "dtsc": { family: "DTS", kind: "audio", summary: "DTS Digital Surround", meaning: "dtsc: DTS core audio" },
  "dtse": { family: "DTS", kind: "audio", summary: "DTS Express", meaning: "dtse: DTS Express (low bitrate)" },
  "dtsh": { family: "DTS", kind: "audio", summary: "DTS-HD", meaning: "dtsh: DTS-HD with core" },
  "dtsx": { family: "DTS", kind: "audio", summary: "DTS:X", meaning: "dtsx: DTS:X (DTS-UHD)" },
  ipcm: { family: "PCM", kind: "audio", summary: "Uncompressed integer PCM", meaning: "ipcm: integer PCM in MP4 (ISO/IEC 23003-5)" },
  fpcm: { family: "PCM", kind: "audio", summary: "Uncompressed float PCM", meaning: "fpcm: floating point PCM in MP4 (ISO/IEC 23003-5)" },
  mhm1: { family: "MPEG-H 3D Audio", kind: "audio", summary: "MPEG-H 3D Audio", meaning: "mhm1: MPEG-H 3D Audio, configuration in the stream" },
  mha1: { family: "MPEG-H 3D Audio", kind: "audio", summary: "MPEG-H 3D Audio", meaning: "mha1: MPEG-H 3D Audio, configuration in the sample entry" },
  vp8: { family: "VP8", kind: "video", summary: "VP8 video", meaning: "vp8: older open video codec, mostly WebM and WebRTC", notes: ["VP8 has no profile or level in its codec string."] },
  theora: { family: "Theora", kind: "video", summary: "Theora video", meaning: "theora: legacy open video codec in Ogg", notes: ["Browsers are removing Theora support."] },
  wvtt: { family: "WebVTT in MP4", kind: "text", summary: "WebVTT subtitles in MP4 segments", meaning: "wvtt: WebVTT cues carried in MP4 (ISO/IEC 14496-30)", lesson: "subtitle-theory" },
  tx3g: { family: "3GPP timed text", kind: "text", summary: "3GPP timed text", meaning: "tx3g: simple timed text, used by older MP4 files" },
  c608: { family: "CEA-608 captions", kind: "text", summary: "CEA-608 captions track", meaning: "c608: CEA-608 closed captions as their own MP4 track" }
};

const STPP_PROFILES = {
  im1t: "IMSC1 Text profile",
  im1i: "IMSC1 Image profile",
  im2t: "IMSC1.1 Text profile",
  im2i: "IMSC1.1 Image profile",
  etd1: "EBU-TT-D"
};

function decodeStpp(input) {
  const [entry, ...rest] = input.split(".");
  const out = result(input, { family: "TTML in MP4 (stpp)", kind: "text", lesson: "subtitle-theory", summary: "TTML subtitles in MP4 segments" });
  out.parts.push(part(entry, "sample entry", "stpp: XML subtitles (TTML) carried in MP4 samples", ""));
  if (rest.length) {
    const [ttml, ...profiles] = rest;
    out.parts.push(part(ttml, "format", ttml === "ttml" ? "ttml: the samples are TTML documents" : "expected ttml"));
    for (const p of profiles) out.parts.push(part(p, "profile", STPP_PROFILES[p] ?? "unknown profile"));
    if (ttml !== "ttml") out.warnings.push("The second field should be ttml, as in stpp.ttml.im1t.");
    const known = profiles.filter((p) => STPP_PROFILES[p]);
    if (known.length) out.summary = `TTML subtitles (${known.map((p) => STPP_PROFILES[p]).join(" + ")})`;
  } else {
    out.notes.push("Add the profile to say which TTML subset is used, for example stpp.ttml.im1t for IMSC1 Text.");
  }
  out.notes.push("Browsers do not render TTML natively: the player parses and draws it, so isTypeSupported results here do not matter.");
  return out;
}

function decodeAc4(input) {
  const [entry, ...rest] = input.split(".");
  const out = result(input, { family: "Dolby AC-4", kind: "audio", summary: "Dolby AC-4", probe: { audio: AUDIO_PROBE } });
  out.parts.push(part(entry, "sample entry", "ac-4: Dolby AC-4, next generation audio with objects and dialogue enhancement", ""));
  if (rest.length === 3 && rest.every((v) => /^\d{2}$/.test(v))) {
    out.parts.push(part(rest[0], "bitstream_version", `${Number(rest[0])}`));
    out.parts.push(part(rest[1], "presentation_version", `${Number(rest[1])}`));
    out.parts.push(part(rest[2], "mdcompat", `${Number(rest[2])}: the decoder compatibility level needed`));
    out.summary = `Dolby AC-4, bitstream version ${Number(rest[0])}`;
  } else if (rest.length) {
    out.ok = false;
    out.warnings.push("The format is ac-4.<bitstream_version>.<presentation_version>.<mdcompat>, two digits each, for example ac-4.02.01.03.");
  }
  out.notes.push("AC-4 is mostly found on TVs and set-top boxes. Desktop browsers do not decode it.");
  return out;
}

function decodeMp4v(input) {
  const [entry, ...rest] = input.split(".");
  const out = result(input, { family: "MPEG-4 Visual (mp4v)", kind: "video", summary: "MPEG-4 Part 2 video" });
  out.parts.push(part(entry, "sample entry", "mp4v: MPEG-4 Part 2 video (for example DivX/Xvid era encoders)", ""));
  if (rest[0]) {
    const oti = parseInt(rest[0], 16);
    out.parts.push(part(rest[0], "objectTypeIndication", `0x${rest[0]} = ${OBJECT_TYPES[oti] ?? "unknown"}`));
  }
  if (rest[1]) out.parts.push(part(rest[1], "profile and level", `${rest[1]} = profile_and_level_indication (decimal)`));
  out.notes.push("MPEG-4 Part 2 is obsolete for the web: browsers do not play it.");
  return out;
}

function decodeVvc(input) {
  const [entry] = input.split(".");
  const out = result(input, { family: "H.266 / VVC", kind: "video", summary: "H.266 / VVC video" });
  out.parts.push(part(entry, "sample entry", entry.toLowerCase() === "vvi1" ? "vvi1: VVC, parameter sets may be in-band" : "vvc1: VVC, parameter sets in the sample entry", ""));
  if (input.includes(".")) out.parts.push(part(input.slice(entry.length + 1), "parameters", "profile, tier, level and constraint fields (not decoded by this tool)"));
  out.notes.push("VVC is not supported by browsers yet.");
  return out;
}

// ---------------------------------------------------------------------------

export function decodeCodec(text) {
  const input = text.trim();
  const prefix = input.split(".")[0].toLowerCase();

  if (prefix === "avc1" || prefix === "avc3") return decodeAvc(input);
  if (prefix === "hvc1" || prefix === "hev1") return decodeHevc(input);
  if (prefix === "av01") return decodeAv1(input);
  if (prefix === "vp09" || prefix === "vp9") return decodeVp9(input);
  if (["dvh1", "dvhe", "dva1", "dvav", "dav1"].includes(prefix)) return decodeDolbyVision(input);
  if (prefix === "mp4a") return decodeMp4a(input);
  if (prefix === "stpp") return decodeStpp(input);
  if (prefix === "ac-4") return decodeAc4(input);
  if (prefix === "mp4v") return decodeMp4v(input);
  if (prefix === "vvc1" || prefix === "vvi1") return decodeVvc(input);

  const simple = SIMPLE[prefix];
  if (simple) {
    const out = result(input, {
      family: simple.family,
      kind: simple.kind,
      summary: simple.summary,
      notes: [...(simple.notes ?? [])],
      lesson: simple.lesson ?? CODEC_LESSON,
      probe: simple.kind === "audio" ? { audio: AUDIO_PROBE } : simple.kind === "video" ? { video: videoProbe("1280×720 at 30 fps", 3000) } : undefined
    });
    out.parts.push(part(input.split(".")[0], "codec", simple.meaning, ""));
    const rest = input.slice(input.split(".")[0].length + 1);
    if (rest) {
      if (prefix === "vp8" && rest === "0") out.parts.push(part(rest, "legacy suffix", "vp8.0: an older spelling of vp8"));
      else {
        out.parts.push(part(rest, "?", "this codec takes no parameters"));
        out.warnings.push(`${prefix} is written without parameters.`);
      }
    }
    if (input !== input.toLowerCase()) out.warnings.push(`Codec names are case-sensitive in some browsers: write ${input.toLowerCase()}.`);
    return out;
  }

  // Sample entry names that are not codec strings.
  const hints = {
    encv: "encv is the sample entry for encrypted video: the codec string is that of the original format (for example avc1.64001f), found in sinf/frma.",
    enca: "enca is the sample entry for encrypted audio: use the original format's codec string, such as mp4a.40.2.",
    "aac": "aac is not a codec string. AAC-LC is mp4a.40.2.",
    "h264": "h264 is not a codec string. H.264 uses avc1.PPCCLL, for example avc1.64001f.",
    "h265": "h265 is not a codec string. HEVC uses hvc1 or hev1, for example hvc1.1.6.L93.B0.",
    "hevc": "hevc is not a codec string. HEVC uses hvc1 or hev1, for example hvc1.1.6.L93.B0.",
    "av1": "av1 is not a codec string. AV1 uses av01.P.LLT.DD, for example av01.0.08M.08.",
    "eac3": "eac3 is not a codec string. Dolby Digital Plus is ec-3.",
    "ac3": "ac3 is not a codec string. Dolby Digital is ac-3."
  };
  return {
    input,
    ok: false,
    family: "Unknown",
    summary: "Not a codec string this tool recognises",
    parts: [part(input, "?", "unrecognised", "")],
    notes: [],
    warnings: [hints[prefix] || "Check the spelling. Codec strings start with the sample entry name, such as avc1, hvc1, av01, vp09, mp4a, opus or ec-3."],
    lesson: CODEC_LESSON
  };
}
