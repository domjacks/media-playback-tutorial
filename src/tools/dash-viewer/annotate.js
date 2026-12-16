// Plain-words readings of attribute values: "PT10M34.56S" is "10 min 34.56 s",
// bandwidth="4500000" is "4.5 Mbit/s", and so on. Used by the attribute table.

import { decodeCodec } from "../codec-string/codecs.js";
import { MATRIX, PRIMARIES, SYSTEM_IDS, TRANSFER } from "../shared/media-tables.js";
import { normaliseKid } from "../shared/drm.js";
import { AUDIO_PURPOSE, ROLES, SCHEMES } from "./descriptions.js";
import { PROFILES, UTC_SCHEMES, attr, channelText, formatBitrate, formatClock, formatFps, formatSeconds, parseDate, parseDuration, parseFrameRate } from "./mpd.js";

const DURATIONS = new Set([
  "mediaPresentationDuration",
  "minBufferTime",
  "maxSegmentDuration",
  "minimumUpdatePeriod",
  "timeShiftBufferDepth",
  "suggestedPresentationDelay",
  "maxSubsegmentDuration"
]);
const DATES = new Set(["availabilityStartTime", "availabilityEndTime", "publishTime", "wallClockTime"]);

let languageNames;
function languageName(tag) {
  try {
    languageNames ??= new Intl.DisplayNames(["en"], { type: "language" });
    const name = languageNames.of(tag);
    return name && name !== tag ? name : undefined;
  } catch {
    return undefined;
  }
}

export function formatDate(date) {
  if (!date) return "not a valid date and time";
  const iso = date.toISOString().replace(".000Z", "Z");
  return `${iso} (${date.toLocaleString()} your time)`;
}

// The timescale that applies to a SegmentTemplate, SegmentList or SegmentBase node:
// its own, or one inherited from the same element at a higher level.
function segmentTimescale(node) {
  let value = attr(node.el, "timescale");
  let level = node.parent?.parent;
  while (value === undefined && level) {
    const same = [...level.el.children].find((child) => child.localName === node.name);
    value = attr(same, "timescale");
    level = level.parent;
  }
  return value !== undefined ? Number(value) : 1;
}

function ancestorNamed(node, names) {
  for (let n = node.parent; n; n = n.parent) if (names.includes(n.name)) return n;
  return undefined;
}

function periodOf(node, model) {
  const periodNode = node.name === "Period" ? node : ancestorNamed(node, ["Period"]);
  return periodNode ? model.info(periodNode) : undefined;
}

// Seconds from the start of the Period, and for live the wall-clock time too.
function mediaTime(ticks, timescale, pto, node, model) {
  const seconds = (ticks - pto) / timescale;
  let text = `${formatClock(seconds)} into the Period (${formatSeconds(seconds)})`;
  const period = periodOf(node, model);
  if (model.isDynamic && model.availabilityStartTime && period?.start !== undefined) {
    const wall = new Date(model.availabilityStartTime.getTime() + (period.start + seconds) * 1000);
    text += `, wall clock ${wall.toISOString().replace(".000Z", "Z")}`;
  }
  return text;
}

function descriptorValue(node, value) {
  const scheme = attr(node.el, "schemeIdUri");
  if (node.name === "Role" && scheme === "urn:mpeg:dash:role:2011") return ROLES[value] ? `${value}: ${ROLES[value]}` : `${value} is not a DASH role`;
  if (node.name === "Accessibility" && scheme === "urn:tva:metadata:cs:AudioPurposeCS:2007") return AUDIO_PURPOSE[value] ?? "unknown purpose";
  if (node.name === "Accessibility" && scheme === "urn:mpeg:dash:role:2011") return ROLES[value] ?? value;
  if (node.name === "AudioChannelConfiguration") return channelText(scheme, value);
  if (scheme === "urn:mpeg:mpegB:cicp:ColourPrimaries") return PRIMARIES[value] ?? "not a defined value";
  if (scheme === "urn:mpeg:mpegB:cicp:TransferCharacteristics") {
    const name = TRANSFER[value] ?? "not a defined value";
    return value === "16" || value === "18" ? `${name}: this is HDR` : name;
  }
  if (scheme === "urn:mpeg:mpegB:cicp:MatrixCoefficients") return MATRIX[value] ?? "not a defined value";
  if (scheme === "urn:mpeg:dash:mp4protection:2011") return value === "cenc" ? "cenc: AES-CTR" : value === "cbcs" ? "cbcs: AES-CBC with pattern encryption" : value;
  if (/thumbnail_tile/.test(scheme ?? "")) {
    const [cols, rows] = value.split("x").map(Number);
    return cols && rows ? `${cols} columns × ${rows} rows: ${cols * rows} thumbnails per image` : value;
  }
  if (node.name === "UTCTiming" && scheme === "urn:mpeg:dash:utc:direct:2014") return formatDate(parseDate(value));
  return undefined;
}

// Returns a short reading of the value, or undefined when the value speaks for itself.
export function readValue(node, name, value, model) {
  const el = node.name;
  if (DURATIONS.has(name) || (el === "Period" && (name === "start" || name === "duration"))) {
    const seconds = parseDuration(value);
    return seconds === undefined ? "not a valid xs:duration" : formatSeconds(seconds);
  }
  if (DATES.has(name)) return formatDate(parseDate(value));
  if (["bandwidth", "minBandwidth", "maxBandwidth"].includes(name)) return formatBitrate(Number(value));
  if (name === "frameRate" || name === "maxFrameRate" || name === "minFrameRate") return formatFps(parseFrameRate(value));
  if (name === "audioSamplingRate") return `${Number(value) / 1000} kHz`;
  if (name === "profiles") {
    return value
      .split(",")
      .map((p) => PROFILES[p.trim()] ?? "unknown profile")
      .join(", ");
  }
  if (name === "codecs") {
    return value
      .split(",")
      .map((c) => decodeCodec(c.trim()).summary)
      .join("; ");
  }
  if (name === "lang") return languageName(value) ?? "not a known language tag";
  if (name === "default_KID") return normaliseKid(value) !== value ? normaliseKid(value) : undefined;
  if (name === "schemeIdUri") {
    const uuid = /^urn:uuid:(.+)$/i.exec(value)?.[1]?.toLowerCase();
    if (uuid) return SYSTEM_IDS[uuid] ? `${SYSTEM_IDS[uuid]} DRM system` : "a system or scheme identified by UUID";
    return SCHEMES[value] ?? UTC_SCHEMES[value] ?? undefined;
  }
  if (name === "value") return descriptorValue(node, value);
  if (name === "timescale") return `${Number(value).toLocaleString("en-US")} ticks per second`;
  if (name === "type" && el === "MPD") return value === "static" ? "on demand" : value === "dynamic" ? "live" : "invalid";
  if (name === "sar") return value === "1:1" ? "square pixels" : undefined;

  if (["SegmentTemplate", "SegmentList", "SegmentBase"].includes(el)) {
    const timescale = segmentTimescale(node);
    if (name === "duration") return `${formatSeconds(Number(value) / timescale)} per segment`;
    if (name === "presentationTimeOffset") return formatSeconds(Number(value) / timescale);
    if (name === "availabilityTimeOffset") return value === "INF" ? "segments can be requested at any time" : `${value} s early`;
  }
  if (el === "S") {
    const template = ancestorNamed(node, ["SegmentTemplate", "SegmentList"]);
    const timescale = template ? segmentTimescale(template) : 1;
    const pto = Number(attr(template?.el, "presentationTimeOffset") ?? 0);
    if (name === "t") return mediaTime(Number(value), timescale, pto, node, model);
    if (name === "d") return formatSeconds(Number(value) / timescale);
    if (name === "r") {
      const r = Number(value);
      return r < 0 ? "repeat until the next S, the end of the Period, or now" : `${r + 1} segment${r === 0 ? "" : "s"} in this run`;
    }
  }
  if (el === "Event") {
    const stream = node.parent;
    const timescale = Number(attr(stream?.el, "timescale") ?? 1);
    const pto = Number(attr(stream?.el, "presentationTimeOffset") ?? 0);
    if (name === "presentationTime") return mediaTime(Number(value), timescale, pto, node, model);
    if (name === "duration") return formatSeconds(Number(value) / timescale);
  }
  if (el === "Latency" && ["target", "min", "max"].includes(name)) return formatSeconds(Number(value) / 1000);
  return undefined;
}
