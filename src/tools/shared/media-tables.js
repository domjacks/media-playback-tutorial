// Lookup tables shared by the tools: DRM system IDs, encryption schemes,
// colour signalling code points (ISO/IEC 23091-2, "CICP") and codec profiles.

export const SYSTEM_IDS = {
  "edef8ba9-79d6-4ace-a3c8-27dcd51d21ed": "Widevine",
  "9a04f079-9840-4286-ab92-e65be0885f95": "PlayReady",
  "94ce86fb-07ff-4f43-adb8-93d2fa968ca2": "FairPlay",
  "1077efec-c0b2-4d02-ace3-3c1e52e2fb4b": "W3C Common (ClearKey)",
  "e2719d58-a985-b3c9-781a-b030af78d30e": "ClearKey (DASH-IF)"
};

export const SCHEMES = {
  cenc: "AES-CTR, full sample or subsample encryption",
  cbcs: "AES-CBC with pattern encryption (used by HLS / FairPlay)",
  cens: "AES-CTR with pattern encryption",
  cbc1: "AES-CBC, full sample or subsample encryption"
};

export const PRIMARIES = {
  1: "BT.709",
  2: "unspecified",
  4: "BT.470 M",
  5: "BT.601 (625 line)",
  6: "BT.601 (525 line)",
  7: "SMPTE 240M",
  8: "generic film",
  9: "BT.2020",
  10: "SMPTE ST 428 (XYZ)",
  11: "DCI-P3",
  12: "Display P3",
  22: "EBU Tech 3213"
};

export const TRANSFER = {
  1: "BT.709",
  2: "unspecified",
  4: "gamma 2.2",
  5: "gamma 2.8",
  6: "BT.601",
  7: "SMPTE 240M",
  8: "linear",
  9: "logarithmic (100:1)",
  10: "logarithmic (316:1)",
  11: "IEC 61966-2-4 (xvYCC)",
  12: "BT.1361",
  13: "sRGB",
  14: "BT.2020 (10-bit)",
  15: "BT.2020 (12-bit)",
  16: "PQ (SMPTE ST 2084, HDR10)",
  17: "SMPTE ST 428",
  18: "HLG (ARIB STD-B67)"
};

export const MATRIX = {
  0: "identity (RGB)",
  1: "BT.709",
  2: "unspecified",
  4: "FCC",
  5: "BT.601 (625 line)",
  6: "BT.601 (525 line)",
  7: "SMPTE 240M",
  8: "YCgCo",
  9: "BT.2020 non-constant luminance",
  10: "BT.2020 constant luminance",
  11: "SMPTE ST 2085",
  12: "chromaticity-derived non-constant luminance",
  13: "chromaticity-derived constant luminance",
  14: "ICtCp"
};

// What a transfer characteristic means for SDR versus HDR.
export function dynamicRange(transfer) {
  if (transfer === 16) return "HDR (PQ, as used by HDR10)";
  if (transfer === 18) return "HDR (HLG)";
  return "SDR";
}

export const AVC_PROFILES = {
  44: "CAVLC 4:4:4 Intra",
  66: "Baseline",
  77: "Main",
  83: "Scalable Baseline",
  86: "Scalable High",
  88: "Extended",
  100: "High",
  110: "High 10",
  118: "Multiview High",
  122: "High 4:2:2",
  128: "Stereo High",
  138: "Multiview Depth High",
  244: "High 4:4:4 Predictive"
};

export const HEVC_PROFILES = {
  1: "Main",
  2: "Main 10",
  3: "Main Still Picture",
  4: "Range Extensions",
  5: "High Throughput 4:4:4",
  6: "Multiview Main",
  7: "Scalable Main",
  8: "3D Main",
  9: "Screen Content Coding",
  10: "Scalable Range Extensions",
  11: "High Throughput Screen Content Coding"
};

export const AAC_OBJECT_TYPES = {
  1: "AAC Main",
  2: "AAC LC",
  3: "AAC SSR",
  4: "AAC LTP",
  5: "SBR (HE-AAC)",
  6: "AAC Scalable",
  7: "TwinVQ",
  8: "CELP",
  9: "HVXC",
  17: "ER AAC LC",
  19: "ER AAC LTP",
  20: "ER AAC Scalable",
  22: "ER BSAC",
  23: "ER AAC LD",
  29: "PS (HE-AAC v2)",
  32: "MPEG-1/2 Layer 1",
  33: "MPEG-1/2 Layer 2",
  34: "MPEG-1/2 Layer 3 (MP3)",
  36: "ALS (lossless)",
  39: "ER AAC ELD",
  42: "USAC (xHE-AAC)"
};

// MPEG-4 objectTypeIndication values (the esds DecoderConfigDescriptor and the
// second part of an mp4a codec string).
export const OBJECT_TYPES = {
  0x20: "MPEG-4 Visual",
  0x40: "MPEG-4 Audio (AAC)",
  0x66: "MPEG-2 AAC Main",
  0x67: "MPEG-2 AAC LC",
  0x68: "MPEG-2 AAC SSR",
  0x69: "MPEG-2 Audio (MP3)",
  0x6b: "MPEG-1 Audio (MP3)",
  0xa5: "AC-3",
  0xa6: "E-AC-3",
  0xa9: "DTS",
  0xad: "Opus"
};
