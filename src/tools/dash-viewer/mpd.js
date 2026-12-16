// Reads a DASH MPD into an element tree for display and a resolved model for the
// summary: Period timing, AdaptationSets, Representations with inherited values,
// segment addressing expanded into a list of segments, and a list of problems.
//
// parseMpd(text, name) returns { name, text, root, model } or throws with a message
// a person can act on. Each tree node is
//   { id, el, name (local name), tag (as written, with prefix), parent, children }
// and model.info(node) returns the resolved object for an MPD, Period,
// AdaptationSet or Representation node.

import { decodeCodec } from "../codec-string/codecs.js";

export const MAX_SEGMENTS = 100000;

// ---------------------------------------------------------------------------
// XML helpers

const elementChildren = (el) => [...el.children];
const childrenNamed = (el, name) => (el ? elementChildren(el).filter((child) => child.localName === name) : []);
const childNamed = (el, name) => childrenNamed(el, name)[0];

// Attribute by local name, so cenc:default_KID is found whatever prefix it has.
export function attr(el, name) {
  if (!el) return undefined;
  if (el.hasAttribute(name)) return el.getAttribute(name);
  for (const a of el.attributes) if (a.localName === name) return a.value;
  return undefined;
}

const numberAttr = (el, name) => {
  const value = attr(el, name);
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

// ---------------------------------------------------------------------------
// Values

// xs:duration, as used for every MPD duration ("PT10M34.56S", "P1DT2H").
export function parseDuration(value) {
  if (value === undefined) return undefined;
  const m = /^(-)?P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value.trim());
  if (!m || value.trim() === "P" || value.trim().endsWith("T")) return undefined;
  const [, sign, y, mo, w, d, h, mi, s] = m.map((part, i) => (i === 1 ? part : Number(part ?? 0)));
  const seconds = y * 365 * 86400 + mo * 30 * 86400 + w * 7 * 86400 + d * 86400 + h * 3600 + mi * 60 + s;
  return sign ? -seconds : seconds;
}

export function parseDate(value) {
  if (!value) return undefined;
  // xs:dateTime without a zone is UTC in DASH practice.
  const text = /[zZ]|[+-]\d\d:?\d\d$/.test(value.trim()) ? value.trim() : `${value.trim()}Z`;
  const time = Date.parse(text);
  return Number.isNaN(time) ? undefined : new Date(time);
}

export function formatSeconds(seconds) {
  if (seconds === undefined || !Number.isFinite(seconds)) return "unknown";
  const sign = seconds < 0 ? "-" : "";
  let s = Math.abs(seconds);
  if (s < 60) return `${sign}${Number(s.toFixed(3))} s`;
  const days = Math.floor(s / 86400);
  s -= days * 86400;
  const hours = Math.floor(s / 3600);
  s -= hours * 3600;
  const minutes = Math.floor(s / 60);
  s -= minutes * 60;
  const parts = [];
  if (days) parts.push(`${days} d`);
  if (hours) parts.push(`${hours} h`);
  if (minutes) parts.push(`${minutes} min`);
  if (s) parts.push(`${Number(s.toFixed(3))} s`);
  return sign + parts.join(" ");
}

// 00:01:23.456 for a position on the timeline.
export function formatClock(seconds) {
  if (seconds === undefined || !Number.isFinite(seconds)) return "?";
  const sign = seconds < 0 ? "-" : "";
  const s = Math.abs(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = (s % 60).toFixed(3).padStart(6, "0");
  return `${sign}${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${sec}`;
}

export function formatBitrate(bps) {
  if (bps === undefined) return "";
  if (bps >= 1e6) return `${Number((bps / 1e6).toFixed(2))} Mbit/s`;
  if (bps >= 1e3) return `${Number((bps / 1e3).toFixed(1))} kbit/s`;
  return `${bps} bit/s`;
}

export function parseFrameRate(value) {
  if (!value) return undefined;
  const [num, den = "1"] = value.split("/");
  const fps = Number(num) / Number(den);
  return Number.isFinite(fps) && fps > 0 ? fps : undefined;
}

export const formatFps = (fps) => (fps === undefined ? "" : `${Number(fps.toFixed(3))} fps`);

// ---------------------------------------------------------------------------
// URLs. A pasted manifest has no address of its own, so relative URLs are
// resolved against a placeholder and shown relative again.

const PLACEHOLDER = "https://manifest.invalid/__mpd__/";
const PLACEHOLDER_ORIGIN = "https://manifest.invalid";

function resolveUrl(base, relative) {
  try {
    return new URL(relative, base).href;
  } catch {
    return base;
  }
}

export function displayUrl(url) {
  if (url.startsWith(PLACEHOLDER)) return url.slice(PLACEHOLDER.length);
  if (url.startsWith(PLACEHOLDER_ORIGIN)) return url.slice(PLACEHOLDER_ORIGIN.length);
  return url;
}

// $RepresentationID$, $Number$, $Time$, $Bandwidth$ with optional %0<width>d, and $$.
export function fillTemplate(template, values) {
  return template.replace(/\$(RepresentationID|Number|Time|Bandwidth|SubNumber)?(?:%0(\d+)([dxXo]))?\$/g, (match, name, width, format) => {
    if (!name) return "$";
    const value = values[name];
    if (value === undefined) return match;
    if (name === "RepresentationID") return String(value);
    let text = String(value);
    if (format === "x") text = value.toString(16);
    if (format === "X") text = value.toString(16).toUpperCase();
    if (format === "o") text = value.toString(8);
    return width ? text.padStart(Number(width), "0") : text;
  });
}

// ---------------------------------------------------------------------------
// Names for well-known URIs

export const PROFILES = {
  "urn:mpeg:dash:profile:full:2011": "Full",
  "urn:mpeg:dash:profile:isoff-on-demand:2011": "ISO BMFF On Demand",
  "urn:mpeg:dash:profile:isoff-live:2011": "ISO BMFF Live",
  "urn:mpeg:dash:profile:isoff-main:2011": "ISO BMFF Main",
  "urn:mpeg:dash:profile:isoff-ext-live:2014": "ISO BMFF Extended Live",
  "urn:mpeg:dash:profile:isoff-ext-on-demand:2014": "ISO BMFF Extended On Demand",
  "urn:mpeg:dash:profile:isoff-broadcast:2015": "ISO BMFF Broadcast TV",
  "urn:mpeg:dash:profile:mp2t-main:2011": "MPEG-2 TS Main",
  "urn:mpeg:dash:profile:mp2t-simple:2011": "MPEG-2 TS Simple",
  "urn:mpeg:dash:profile:cmaf:2019": "CMAF",
  "urn:mpeg:dash:profile:cmaf-extended:2019": "CMAF Extended",
  "urn:dvb:dash:profile:dvb-dash:2014": "DVB-DASH",
  "urn:dvb:dash:profile:dvb-dash:isoff-ext-live:2014": "DVB-DASH Extended Live",
  "urn:dvb:dash:profile:dvb-dash:isoff-ext-on-demand:2014": "DVB-DASH Extended On Demand",
  "urn:hbbtv:dash:profile:isoff-live:2012": "HbbTV Live",
  "http://dashif.org/guidelines/dash264": "DASH-IF DASH-AVC/264",
  "http://dashif.org/guidelines/dash-if-simple": "DASH-IF IOP Simple",
  "http://dashif.org/guidelines/dash-if-main": "DASH-IF IOP Main",
  "http://dashif.org/guidelines/low-latency-live-v5": "DASH-IF Low-Latency Live"
};

export const UTC_SCHEMES = {
  "urn:mpeg:dash:utc:http-xsdate:2014": "HTTP GET, the body is an xs:dateTime",
  "urn:mpeg:dash:utc:http-iso:2014": "HTTP GET, the body is an ISO 8601 time",
  "urn:mpeg:dash:utc:http-ntp:2014": "HTTP GET, the body is an NTP timestamp",
  "urn:mpeg:dash:utc:http-head:2014": "HTTP HEAD, the time is the Date header",
  "urn:mpeg:dash:utc:ntp:2014": "NTP (not usable from a browser)",
  "urn:mpeg:dash:utc:sntp:2014": "SNTP (not usable from a browser)",
  "urn:mpeg:dash:utc:direct:2014": "the time is written in the value itself"
};

// ---------------------------------------------------------------------------
// Inheritance: these attributes and elements set on an AdaptationSet apply to its
// Representations unless a Representation sets its own.

export const COMMON_ATTRIBUTES = [
  "mimeType",
  "codecs",
  "width",
  "height",
  "sar",
  "frameRate",
  "audioSamplingRate",
  "scanType",
  "profiles",
  "segmentProfiles",
  "startWithSAP",
  "maximumSAPPeriod",
  "codingDependency",
  "maxPlayoutRate"
];

const COMMON_ELEMENTS = ["AudioChannelConfiguration", "EssentialProperty", "SupplementalProperty", "FramePacking", "InbandEventStream"];

function contentTypeOf(mimeType, codecs, declared) {
  if (declared) return declared;
  if (codecs && /^(stpp|wvtt)/i.test(codecs)) return "text";
  if (!mimeType) return undefined;
  const top = mimeType.split("/")[0];
  if (top === "application") return /ttml|vtt/.test(mimeType) ? "text" : "application";
  return top;
}

// ---------------------------------------------------------------------------

export function parseMpd(text, name) {
  if (typeof DOMParser === "undefined") throw new Error("This browser cannot parse XML.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const error = doc.getElementsByTagName("parsererror")[0];
  if (error) {
    const message = error.textContent.replace(/\s+/g, " ").trim().replace(/^This page contains the following errors:\s*/i, "").replace(/Below is a rendering of the page up to the first error\.?$/i, "");
    throw new Error(`This is not well-formed XML. ${message}`);
  }
  const top = doc.documentElement;
  if (top.localName !== "MPD") throw new Error(`The root element is <${top.tagName}>, not <MPD>. Is this a DASH manifest?`);

  let nextId = 0;
  const build = (el, parent) => {
    const node = { id: nextId++, el, name: el.localName, tag: el.tagName, parent, children: [] };
    node.children = elementChildren(el).map((child) => build(child, node));
    return node;
  };
  const root = build(top, null);
  const model = buildModel(root);
  return { name, text, root, model };
}

function buildModel(root) {
  const infoByEl = new Map();
  const problems = [];
  const nodeByEl = new Map();
  for (const node of walkNodes(root)) nodeByEl.set(node.el, node);
  const problem = (el, text, level = "warning") => {
    const node = nodeByEl.get(el) ?? root;
    problems.push({ node, text, level });
  };

  const mpdEl = root.el;
  const type = attr(mpdEl, "type") ?? "static";
  const isDynamic = type === "dynamic";
  const mpd = {
    node: root,
    kind: "MPD",
    type,
    isDynamic,
    profiles: (attr(mpdEl, "profiles") ?? "").split(",").map((p) => p.trim()).filter(Boolean),
    duration: parseDuration(attr(mpdEl, "mediaPresentationDuration")),
    minBufferTime: parseDuration(attr(mpdEl, "minBufferTime")),
    maxSegmentDuration: parseDuration(attr(mpdEl, "maxSegmentDuration")),
    availabilityStartTime: parseDate(attr(mpdEl, "availabilityStartTime")),
    publishTime: parseDate(attr(mpdEl, "publishTime")),
    minimumUpdatePeriod: parseDuration(attr(mpdEl, "minimumUpdatePeriod")),
    timeShiftBufferDepth: parseDuration(attr(mpdEl, "timeShiftBufferDepth")),
    suggestedPresentationDelay: parseDuration(attr(mpdEl, "suggestedPresentationDelay")),
    utcTimings: childrenNamed(mpdEl, "UTCTiming").map((el) => ({ scheme: attr(el, "schemeIdUri"), value: attr(el, "value") })),
    title: childNamed(childNamed(mpdEl, "ProgramInformation"), "Title")?.textContent.trim(),
    periods: [],
    problems,
    // When the model was built: live segment lists are computed against this clock.
    now: Date.now() / 1000
  };
  infoByEl.set(mpdEl, mpd);

  if (!["static", "dynamic"].includes(type)) problem(mpdEl, `MPD@type is "${type}"; it must be static or dynamic.`, "error");
  if (attr(mpdEl, "minBufferTime") === undefined) problem(mpdEl, "MPD@minBufferTime is required and missing.");
  if (isDynamic && !mpd.availabilityStartTime) problem(mpdEl, "A dynamic (live) MPD needs availabilityStartTime: without it a player cannot work out which segments exist yet.", "error");
  if (isDynamic && !mpd.utcTimings.length) problem(mpdEl, "No UTCTiming element: players fall back to the device clock, and a device clock that is a few seconds wrong requests segments that do not exist yet (404) or have expired.");
  if (!isDynamic && attr(mpdEl, "availabilityStartTime") === undefined && mpd.duration === undefined && !childrenNamed(mpdEl, "Period").some((p) => attr(p, "duration"))) {
    problem(mpdEl, "A static MPD needs mediaPresentationDuration (or a duration on its last Period): otherwise its length is unknown.", "error");
  }
  for (const timing of mpd.utcTimings) {
    if (timing.scheme && !UTC_SCHEMES[timing.scheme]) problem(mpdEl, `UTCTiming scheme ${timing.scheme} is not a known scheme.`);
  }

  // Periods: start is explicit, or follows the previous Period.
  const periodEls = childrenNamed(mpdEl, "Period");
  if (!periodEls.length) problem(mpdEl, "The MPD has no Period.", "error");
  let previous;
  periodEls.forEach((el, index) => {
    let start = parseDuration(attr(el, "start"));
    if (start === undefined) {
      if (index === 0 && !isDynamic) start = 0;
      else if (previous?.start !== undefined && previous.duration !== undefined) start = previous.start + previous.duration;
      else if (index === 0) start = 0;
    }
    const period = { node: nodeByEl.get(el), kind: "Period", el, index, id: attr(el, "id"), start, duration: parseDuration(attr(el, "duration")), adaptationSets: [] };
    if (previous && previous.duration === undefined && start !== undefined && previous.start !== undefined) previous.duration = start - previous.start;
    mpd.periods.push(period);
    infoByEl.set(el, period);
    previous = period;
  });
  const last = mpd.periods.at(-1);
  if (last && last.duration === undefined && mpd.duration !== undefined && last.start !== undefined) last.duration = mpd.duration - last.start;
  for (const period of mpd.periods) period.end = period.start !== undefined && period.duration !== undefined ? period.start + period.duration : undefined;
  if (mpd.periods.length > 1) {
    const ids = mpd.periods.map((p) => p.id);
    if (ids.some((id) => id === undefined)) problem(mpdEl, "With more than one Period, each Period should have an id so players can track them across MPD updates.");
  }

  const mpdBase = resolveUrl(PLACEHOLDER, childNamed(mpdEl, "BaseURL")?.textContent.trim() ?? "");

  for (const period of mpd.periods) {
    const periodBase = resolveUrl(mpdBase, childNamed(period.el, "BaseURL")?.textContent.trim() ?? "");
    const repIds = new Map();
    childrenNamed(period.el, "AdaptationSet").forEach((asEl, asIndex) => {
      const set = buildAdaptationSet({ asEl, asIndex, period, mpd, periodBase, problem, nodeByEl, infoByEl, repIds });
      period.adaptationSets.push(set);
    });
    if (!period.adaptationSets.length) problem(period.el, "This Period has no AdaptationSet.");
  }

  // Mark nodes that have problems, for the tree.
  for (const p of problems) p.node.hasProblem = true;

  return {
    ...mpd,
    info: (node) => infoByEl.get(node.el),
    problemsFor: (node) => problems.filter((p) => p.node === node)
  };
}

function buildAdaptationSet({ asEl, asIndex, period, mpd, periodBase, problem, nodeByEl, infoByEl, repIds }) {
  const base = resolveUrl(periodBase, childNamed(asEl, "BaseURL")?.textContent.trim() ?? "");
  const set = {
    node: nodeByEl.get(asEl),
    kind: "AdaptationSet",
    el: asEl,
    period,
    id: attr(asEl, "id") ?? String(asIndex),
    hasId: attr(asEl, "id") !== undefined,
    lang: attr(asEl, "lang"),
    label: childrenNamed(asEl, "Label").map((l) => l.textContent.trim()).join(", ") || undefined,
    roles: childrenNamed(asEl, "Role").map((r) => attr(r, "value")).filter(Boolean),
    accessibility: childrenNamed(asEl, "Accessibility").map((a) => ({ scheme: attr(a, "schemeIdUri"), value: attr(a, "value") })),
    protection: childrenNamed(asEl, "ContentProtection").map(protectionSummary),
    representations: []
  };
  infoByEl.set(asEl, set);

  const repEls = childrenNamed(asEl, "Representation");
  if (!repEls.length) problem(asEl, "This AdaptationSet has no Representation.", "error");

  for (const repEl of repEls) {
    const rep = buildRepresentation({ repEl, set, period, mpd, base, problem, nodeByEl });
    set.representations.push(rep);
    infoByEl.set(repEl, rep);
    if (rep.id !== undefined) {
      if (repIds.has(rep.id)) problem(repEl, `Representation id "${rep.id}" is used more than once in this Period. Ids must be unique within a Period.`, "error");
      repIds.set(rep.id, rep);
    }
  }

  const reps = set.representations;
  set.contentType = contentTypeOf(attr(asEl, "mimeType") ?? reps[0]?.mimeType, attr(asEl, "codecs") ?? reps[0]?.codecs, attr(asEl, "contentType"));
  set.mimeType = attr(asEl, "mimeType") ?? (new Set(reps.map((r) => r.mimeType)).size === 1 ? reps[0]?.mimeType : undefined);
  const codecSet = [...new Set(reps.map((r) => r.codecs).filter(Boolean))];
  set.codecs = codecSet;
  set.protected = set.protection.length > 0 || reps.some((r) => r.protection.length > 0);

  // Switching between Representations needs their segments to line up.
  const switchable = reps.length > 1 && ["video", "audio"].includes(set.contentType);
  if (switchable) {
    const aligned = attr(asEl, "segmentAlignment") === "true" || attr(asEl, "subsegmentAlignment") === "true";
    if (!aligned) problem(asEl, "This AdaptationSet has several Representations but does not say segmentAlignment=\"true\" (or subsegmentAlignment for on-demand). Without it a player cannot assume segment boundaries line up, so quality switches may not be seamless.");
    const mimes = new Set(reps.map((r) => r.mimeType));
    if (mimes.size > 1) problem(asEl, `The Representations use different mimeTypes (${[...mimes].join(", ")}). Representations in one AdaptationSet should be switchable.`);
    const families = new Set(codecSet.map((c) => c.split(".")[0]));
    if (families.size > 1) problem(asEl, `The Representations use different codecs (${[...families].join(", ")}). Switching between them needs SourceBuffer.changeType().`, "info");
  }
  return set;
}

function buildRepresentation({ repEl, set, period, mpd, base, problem, nodeByEl }) {
  const asEl = set.el;
  const effective = COMMON_ATTRIBUTES.map((name) => {
    const own = attr(repEl, name);
    if (own !== undefined) return { name, value: own, from: "Representation" };
    const inherited = attr(asEl, name);
    if (inherited !== undefined) return { name, value: inherited, from: "AdaptationSet" };
    return null;
  }).filter(Boolean);
  const get = (name) => effective.find((e) => e.name === name)?.value;

  const inheritedElements = COMMON_ELEMENTS.flatMap((name) => {
    const own = childrenNamed(repEl, name);
    return (own.length ? own : childrenNamed(asEl, name)).map((el) => ({ name, el, from: own.length ? "Representation" : "AdaptationSet" }));
  });
  const channels = inheritedElements.find((e) => e.name === "AudioChannelConfiguration");

  const rep = {
    node: nodeByEl.get(repEl),
    kind: "Representation",
    el: repEl,
    set,
    period,
    id: attr(repEl, "id"),
    bandwidth: numberAttr(repEl, "bandwidth"),
    width: Number(get("width")) || undefined,
    height: Number(get("height")) || undefined,
    frameRate: get("frameRate"),
    fps: parseFrameRate(get("frameRate")),
    sar: get("sar"),
    mimeType: get("mimeType"),
    codecs: get("codecs"),
    audioSamplingRate: get("audioSamplingRate"),
    channels: channels ? channelText(attr(channels.el, "schemeIdUri"), attr(channels.el, "value")) : undefined,
    effective,
    inheritedElements,
    protection: [...childrenNamed(asEl, "ContentProtection"), ...childrenNamed(repEl, "ContentProtection")].map(protectionSummary)
  };
  rep.mse = rep.mimeType ? (rep.codecs ? `${rep.mimeType}; codecs="${rep.codecs}"` : rep.mimeType) : undefined;
  rep.baseUrl = resolveUrl(base, childNamed(repEl, "BaseURL")?.textContent.trim() ?? "");

  if (rep.id === undefined) problem(repEl, "Representation@id is required and missing.", "error");
  else if (/\s/.test(rep.id)) problem(repEl, `Representation id "${rep.id}" contains whitespace, which is not allowed.`, "error");
  if (rep.bandwidth === undefined) problem(repEl, "Representation@bandwidth is required and missing: players use it to choose a quality.", "error");
  if (!rep.mimeType) problem(repEl, "No mimeType on the Representation or its AdaptationSet.", "error");
  const contentType = contentTypeOf(rep.mimeType, rep.codecs, attr(asEl, "contentType"));
  if (!rep.codecs && ["video", "audio"].includes(contentType)) problem(repEl, "No codecs on the Representation or its AdaptationSet. MSE needs a codec string to create a SourceBuffer.");
  for (const codec of (rep.codecs ?? "").split(",").map((c) => c.trim()).filter(Boolean)) {
    const decoded = decodeCodec(codec);
    if (!decoded.ok) problem(repEl, `codecs="${codec}": ${decoded.warnings[0] ?? decoded.summary}`);
  }

  rep.addressing = resolveSegments(rep, { asEl, repEl, period, mpd, problem });
  return rep;
}

// ---------------------------------------------------------------------------
// Audio channels

const CICP_CHANNELS = { 1: "mono", 2: "stereo", 3: "3.0", 4: "4.0", 5: "5.0", 6: "5.1", 7: "7.1 (front)", 12: "7.1", 13: "22.2" };

// Dolby's channel mask (ETSI TS 102 366): 16 bits from the top, each a speaker
// location, some of them a left/right pair. The last two bits are LFE2 and LFE.
const DOLBY_PAIRS = [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0, 1, 0, 0];

export function channelText(scheme, value) {
  if (!value) return undefined;
  if (scheme === "urn:mpeg:dash:23003:3:audio_channel_configuration:2011") return `${value} channel${value === "1" ? "" : "s"}`;
  if (scheme === "urn:mpeg:mpegB:cicp:ChannelConfiguration") return CICP_CHANNELS[value] ? `${CICP_CHANNELS[value]} (CICP ${value})` : `CICP layout ${value}`;
  if (/dolby/.test(scheme ?? "") && /^[0-9a-f]{4}$/i.test(value)) {
    const mask = parseInt(value, 16);
    let count = 0;
    for (let bit = 0; bit < 16; bit += 1) if (mask & (0x8000 >> bit)) count += DOLBY_PAIRS[bit] ? 2 : 1;
    const lfe = (mask & 0x0002 ? 1 : 0) + (mask & 0x0001 ? 1 : 0);
    return `${count - lfe}.${lfe} (Dolby mask ${value})`;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Content protection

function protectionSummary(el) {
  const scheme = (attr(el, "schemeIdUri") ?? "").toLowerCase();
  const out = { el, scheme, value: attr(el, "value") };
  if (scheme === "urn:mpeg:dash:mp4protection:2011") {
    out.common = true;
    out.defaultKid = attr(el, "default_KID");
  }
  const m = /^urn:uuid:([0-9a-f-]{36})$/.exec(scheme);
  if (m) out.systemId = m[1];
  out.pssh = childNamed(el, "pssh")?.textContent.trim();
  out.pro = childNamed(el, "pro")?.textContent.trim();
  out.licenceUrl = (childNamed(el, "laurl") ?? childNamed(el, "Laurl"))?.textContent.trim();
  return out;
}

// ---------------------------------------------------------------------------
// Segments

// The segment information that applies to a Representation: the lowest level
// that has SegmentTemplate, SegmentList or SegmentBase, with attributes merged
// from the same element at higher levels.
function segmentElements(period, asEl, repEl) {
  const levels = [
    ["Period", period.el],
    ["AdaptationSet", asEl],
    ["Representation", repEl]
  ];
  let chosen;
  for (const [, el] of [...levels].reverse()) {
    chosen = ["SegmentTemplate", "SegmentList", "SegmentBase"].find((kind) => childNamed(el, kind));
    if (chosen) break;
  }
  if (!chosen) return undefined;
  const found = levels.map(([level, el]) => ({ level, el: childNamed(el, chosen) })).filter((f) => f.el);
  const attrs = {};
  const from = {};
  for (const { level, el } of found) {
    for (const a of el.attributes) {
      attrs[a.localName] = a.value;
      from[a.localName] = level;
    }
  }
  const lowestWith = (name) => [...found].reverse().find((f) => childNamed(f.el, name));
  return {
    kind: chosen,
    elements: found,
    attrs,
    from,
    timeline: lowestWith("SegmentTimeline") ? childNamed(lowestWith("SegmentTimeline").el, "SegmentTimeline") : undefined,
    initialization: lowestWith("Initialization") ? childNamed(lowestWith("Initialization").el, "Initialization") : undefined,
    index: lowestWith("RepresentationIndex") ? childNamed(lowestWith("RepresentationIndex").el, "RepresentationIndex") : undefined,
    urls: lowestWith("SegmentURL") ? childrenNamed(lowestWith("SegmentURL").el, "SegmentURL") : []
  };
}

function resolveSegments(rep, { asEl, repEl, period, mpd, problem }) {
  const info = segmentElements(period, asEl, repEl);
  const out = { mode: "single", segments: [], problems: [], truncated: false };
  const warn = (text, level = "warning") => {
    out.problems.push(text);
    problem(repEl, text, level);
  };
  const values = { RepresentationID: rep.id, Bandwidth: rep.bandwidth };

  if (!info) {
    out.mode = "single";
    out.label = "Single file (BaseURL only)";
    out.explanation = "There is no SegmentBase, SegmentList or SegmentTemplate, so the Representation is the one file at its BaseURL, fetched whole.";
    out.segments.push({ number: 1, start: 0, duration: period.duration, url: displayUrl(rep.baseUrl) });
    return out;
  }

  const a = info.attrs;
  const timescale = a.timescale !== undefined ? Number(a.timescale) : 1;
  const pto = a.presentationTimeOffset !== undefined ? Number(a.presentationTimeOffset) : 0;
  const startNumber = a.startNumber !== undefined ? Number(a.startNumber) : 1;
  const endNumber = a.endNumber !== undefined ? Number(a.endNumber) : undefined;
  const ato = a.availabilityTimeOffset === "INF" ? Infinity : Number(a.availabilityTimeOffset ?? 0);
  Object.assign(out, { info, timescale, pto, startNumber, availabilityTimeOffset: ato });
  if (!(timescale > 0)) warn(`timescale="${a.timescale}" is not a positive number.`, "error");
  const periodTicks = period.duration !== undefined ? period.duration * timescale : undefined;

  if (info.kind === "SegmentBase") {
    out.mode = "base";
    out.label = "SegmentBase (one file, indexed by sidx)";
    out.explanation = "The whole Representation is one file. The player fetches the initialization range and the index range (a sidx box listing each subsegment's size and duration), then requests subsegments with byte ranges.";
    out.initUrl = displayUrl(resolveUrl(rep.baseUrl, attr(info.initialization, "sourceURL") ?? ""));
    out.initRange = attr(info.initialization, "range");
    out.indexRange = a.indexRange;
    if (!a.indexRange && !info.index) warn("SegmentBase has no indexRange, so the player cannot find the sidx without searching the file.");
    out.segments.push({ number: 1, start: 0, duration: period.duration, url: displayUrl(rep.baseUrl), range: "whole file, read by subsegment" });
    return out;
  }

  if (info.kind === "SegmentList") {
    out.mode = "list";
    out.label = info.timeline ? "SegmentList with SegmentTimeline" : "SegmentList";
    out.explanation = "Every segment's URL (or byte range) is listed explicitly in SegmentURL elements.";
    if (info.initialization) {
      out.initUrl = displayUrl(resolveUrl(rep.baseUrl, attr(info.initialization, "sourceURL") ?? ""));
      out.initRange = attr(info.initialization, "range");
    }
    const durations = info.timeline ? expandTimeline(info.timeline, { timescale, pto, startNumber, periodTicks, mpd, period, warn }).segments : null;
    const d = Number(a.duration);
    info.urls.forEach((urlEl, i) => {
      const timed = durations?.[i];
      out.segments.push({
        number: startNumber + i,
        start: timed ? timed.start : d ? (i * d) / timescale : undefined,
        duration: timed ? timed.duration : d ? d / timescale : undefined,
        url: displayUrl(resolveUrl(rep.baseUrl, attr(urlEl, "media") ?? "")),
        range: attr(urlEl, "mediaRange")
      });
    });
    if (!info.urls.length) warn("The SegmentList has no SegmentURL elements.", "error");
    if (!d && !info.timeline && info.urls.length > 1) warn("The SegmentList has neither @duration nor a SegmentTimeline, so segment times are unknown.");
    out.nominalDuration = d ? d / timescale : undefined;
    return finish(out, mpd, warn);
  }

  // SegmentTemplate
  const media = a.media;
  if (a.initialization) out.initUrl = displayUrl(resolveUrl(rep.baseUrl, fillTemplate(a.initialization, values)));
  else if (info.initialization) out.initUrl = displayUrl(resolveUrl(rep.baseUrl, attr(info.initialization, "sourceURL") ?? ""));
  if (!media) {
    warn("The SegmentTemplate has no media attribute, so there are no segment URLs.", "error");
    return out;
  }
  const usesNumber = /\$Number(%0\d+[dxXo])?\$/.test(media);
  const usesTime = /\$Time(%0\d+[dxXo])?\$/.test(media);
  if (usesNumber && usesTime) warn("The media template uses both $Number$ and $Time$, which is not allowed.", "error");
  const unknown = [...media.matchAll(/\$([^$]*)\$/g)]
    .map((m) => m[1])
    .filter((id) => id && !/^(RepresentationID|Number|Time|Bandwidth|SubNumber)(%0\d+[dxXo])?$/.test(id));
  if (unknown.length) warn(`The media template has unknown identifiers: ${unknown.map((id) => `$${id}$`).join(", ")}.`, "error");

  if (info.timeline) {
    out.mode = usesTime ? "timeline-time" : "timeline-number";
    out.label = `SegmentTemplate with SegmentTimeline (${usesTime ? "$Time$" : "$Number$"})`;
    out.explanation = `Each S element lists segments by start time (t), duration (d) and repeat count (r). The URL is built from ${usesTime ? "each segment's start time, $Time$" : "the segment number, $Number$, counted from startNumber"}.`;
    if (!usesTime && !usesNumber) warn("The media template has neither $Time$ nor $Number$, so every segment has the same URL.", "error");
    const expanded = expandTimeline(info.timeline, { timescale, pto, startNumber, periodTicks, mpd, period, warn });
    out.truncated = expanded.truncated;
    out.segments = expanded.segments.map((s) => ({ ...s, url: displayUrl(resolveUrl(rep.baseUrl, fillTemplate(media, { ...values, Number: s.number, Time: s.t }))) }));
    out.timelineEnd = expanded.end;
    if (a.duration) out.nominalDuration = Number(a.duration) / timescale;
    return finish(out, mpd, warn);
  }

  out.mode = "number";
  out.label = "SegmentTemplate with @duration ($Number$)";
  out.explanation = "Every segment has the same nominal duration. The player works out the segment number from the time it wants (startNumber + floor(time / duration)) and fills it into the media template.";
  if (usesTime) warn("The media template uses $Time$ but there is no SegmentTimeline. $Time$ needs a SegmentTimeline.", "error");
  else if (!usesNumber) warn("The media template has no $Number$, so every segment would have the same URL.", "error");
  const d = Number(a.duration);
  if (!(d > 0)) {
    warn("The SegmentTemplate has neither a SegmentTimeline nor a duration, so the segments cannot be listed.", "error");
    return out;
  }
  const seg = d / timescale;
  out.nominalDuration = seg;

  let first = 0;
  let count;
  if (period.duration !== undefined) {
    count = Math.ceil(period.duration / seg - 1e-9);
  } else if (mpd.isDynamic && mpd.availabilityStartTime && period.start !== undefined) {
    // Live: the segments that exist now are those whose end has passed (less any
    // availabilityTimeOffset) and that are still inside the time shift buffer.
    const periodStartWall = mpd.availabilityStartTime.getTime() / 1000 + period.start;
    const elapsed = mpd.now - periodStartWall;
    const latest = Number.isFinite(ato) ? Math.floor((elapsed + ato) / seg) - 1 : Math.floor(elapsed / seg);
    const depth = mpd.timeShiftBufferDepth;
    const earliest = depth !== undefined ? Math.max(0, Math.floor((elapsed - depth) / seg)) : Math.max(0, latest - 999);
    first = earliest;
    count = latest - earliest + 1;
    out.live = {
      periodStartWall,
      elapsed,
      latestNumber: startNumber + latest,
      earliestNumber: startNumber + earliest,
      limited: depth === undefined
    };
    if (count <= 0) {
      out.live.notStarted = latest < 0;
      count = 0;
    }
  } else {
    warn("The Period has no known duration, so the number of segments is unknown. The first 100 are listed.");
    count = 100;
  }
  if (endNumber !== undefined) count = Math.min(count, endNumber - startNumber - first + 1);
  if (count > MAX_SEGMENTS) {
    out.truncated = true;
    count = MAX_SEGMENTS;
  }
  for (let i = 0; i < count; i += 1) {
    const k = first + i;
    const start = k * seg;
    const duration = period.duration !== undefined ? Math.min(seg, period.duration - start) : seg;
    const number = startNumber + k;
    out.segments.push({ number, start, duration, url: displayUrl(resolveUrl(rep.baseUrl, fillTemplate(media, { ...values, Number: number, Time: Math.round(k * d + pto) }))) });
  }
  return finish(out, mpd, warn);
}

// Expand S elements into segments. Times are presentation times in seconds from
// the start of the Period (t minus presentationTimeOffset, over timescale).
function expandTimeline(timelineEl, { timescale, pto, startNumber, periodTicks, mpd, period, warn }) {
  const sEls = childrenNamed(timelineEl, "S");
  const segments = [];
  let t;
  let number = startNumber;
  let truncated = false;
  const gaps = [];
  if (!sEls.length) warn("The SegmentTimeline has no S elements.", "error");

  for (let i = 0; i < sEls.length && !truncated; i += 1) {
    const s = sEls[i];
    const tAttr = numberAttr(s, "t");
    const d = numberAttr(s, "d");
    let r = numberAttr(s, "r") ?? 0;
    if (!(d > 0)) {
      warn(`S element ${i + 1} has no valid duration (d).`, "error");
      continue;
    }
    if (tAttr !== undefined) {
      if (t !== undefined && tAttr !== t) gaps.push({ at: number, from: t, to: tAttr });
      t = tAttr;
    } else if (t === undefined) {
      t = 0;
    }
    if (r < 0) {
      // Repeat until the next S@t, the end of the Period, or (live) now.
      const nextT = numberAttr(sEls[i + 1], "t");
      let end = nextT;
      if (end === undefined && periodTicks !== undefined) end = periodTicks + pto;
      if (end === undefined && mpd.isDynamic && mpd.availabilityStartTime && period.start !== undefined) {
        end = (mpd.now - mpd.availabilityStartTime.getTime() / 1000 - period.start) * timescale + pto;
      }
      if (end === undefined) {
        warn(`S element ${i + 1} has r="-1" but the end is unknown (no following S@t and no Period duration). Treated as r="0".`);
        r = 0;
      } else {
        r = Math.max(0, Math.ceil((end - t) / d) - 1);
      }
    }
    for (let k = 0; k <= r; k += 1) {
      if (segments.length >= MAX_SEGMENTS) {
        truncated = true;
        break;
      }
      segments.push({ number, t, start: (t - pto) / timescale, duration: d / timescale });
      number += 1;
      t += d;
    }
  }

  for (const gap of gaps.slice(0, 5)) {
    const seconds = (gap.to - gap.from) / timescale;
    warn(seconds > 0
      ? `Gap in the SegmentTimeline before segment ${gap.at}: ${formatSeconds(seconds)} with no segment (t jumps from ${gap.from} to ${gap.to}). Playback stalls at the gap unless the player skips it.`
      : `Overlap in the SegmentTimeline at segment ${gap.at}: S@t goes back by ${formatSeconds(-seconds)} (from ${gap.from} to ${gap.to}).`);
  }
  if (gaps.length > 5) warn(`${gaps.length - 5} more gaps or overlaps in the SegmentTimeline.`);
  return { segments, truncated, end: t };
}

function finish(out, mpd, warn) {
  const durations = out.segments.map((s) => s.duration).filter((d) => d !== undefined);
  if (durations.length) {
    out.minDuration = Math.min(...durations.slice(0, 20000));
    out.maxDuration = Math.max(...durations.slice(0, 20000));
    if (mpd.maxSegmentDuration !== undefined && out.maxDuration > mpd.maxSegmentDuration + 1e-6) {
      warn(`The longest segment (${formatSeconds(out.maxDuration)}) is longer than MPD@maxSegmentDuration (${formatSeconds(mpd.maxSegmentDuration)}).`);
    }
  }
  if (out.truncated) warn(`Only the first ${MAX_SEGMENTS.toLocaleString("en-US")} segments are listed.`, "info");
  return out;
}

function* walkNodes(node) {
  yield node;
  for (const child of node.children) yield* walkNodes(child);
}

export { walkNodes };
