// What each MPD element is for, and what its attributes mean. Keyed by local
// name, so prefixed elements such as cenc:pssh are found as "pssh".

export const ELEMENTS = {
  MPD: {
    name: "Media Presentation Description",
    about: "The root of the manifest. It says whether the presentation is on demand (static) or live (dynamic), how long it is, the DASH profiles it follows, and holds the Periods.",
    lesson: "dash-theory"
  },
  Period: {
    name: "Period",
    about: "A stretch of the presentation with a fixed set of content: a programme, or an ad break. Within a Period the tracks and qualities on offer do not change. Multi-period manifests switch content at Period boundaries.",
    lesson: "dash-theory"
  },
  AdaptationSet: {
    name: "Adaptation Set",
    about: "One component of the content, such as the video, the English audio or the French subtitles. Its Representations are alternative encodings of the same thing, and a player switches between them for adaptive bitrate.",
    lesson: "dash-theory"
  },
  Representation: {
    name: "Representation",
    about: "One encoding of an AdaptationSet: a particular bitrate, resolution and codec. A player picks one at a time per AdaptationSet and fetches its segments.",
    lesson: "dash-theory"
  },
  SubRepresentation: {
    name: "Sub-Representation",
    about: "A part of a Representation that can be extracted on its own, such as a lower frame rate layer used for trick play.",
    lesson: "dash-theory"
  },
  ContentComponent: {
    name: "Content Component",
    about: "Describes one component (for example the video or audio) when a Representation multiplexes several in the same segments.",
    lesson: "dash-theory"
  },
  BaseURL: {
    name: "Base URL",
    about: "A URL that segment URLs below it are resolved against. BaseURLs chain: one on a Representation resolves against the AdaptationSet's, then the Period's, then the MPD's, then the manifest's own address. Several at one level are alternatives, for example two CDNs.",
    lesson: "dash-vod"
  },
  Location: {
    name: "Location",
    about: "Where to fetch the next version of this manifest. Live players use it for MPD refreshes, instead of the address they first loaded.",
    lesson: "dash-live-timing"
  },
  PatchLocation: {
    name: "Patch Location",
    about: "Where to fetch an MPD patch: a small XML diff that updates a live manifest without downloading all of it again.",
    lesson: "dash-live-timing"
  },
  UTCTiming: {
    name: "UTC Timing",
    about: "Tells the player how to find the correct time, for example a URL that returns the current time. Live players need a clock in step with the packager to work out which segments exist.",
    lesson: "dash-live-timing"
  },
  ProgramInformation: { name: "Programme Information", about: "Descriptive information about the presentation: title, source and copyright." },
  Title: { name: "Title", about: "The title of the presentation." },
  Source: { name: "Source", about: "Where the content comes from." },
  Copyright: { name: "Copyright", about: "The copyright notice for the content." },
  SegmentTemplate: {
    name: "Segment Template",
    about: "Builds segment URLs from a pattern, such as $RepresentationID$/$Number$.m4s. Either every segment has the same @duration, or a SegmentTimeline lists them. Attributes set at a higher level (Period or AdaptationSet) are inherited and can be overridden lower down.",
    lesson: "dash-theory"
  },
  SegmentTimeline: {
    name: "Segment Timeline",
    about: "An explicit list of segment start times and durations, for segments that are not all the same length. Each S element is a run of segments with the same duration.",
    lesson: "dash-live-timing"
  },
  S: {
    name: "Segment run",
    about: "A run of segments in a SegmentTimeline: t is the start time of the first, d the duration of each, and r how many more follow (r=\"2\" means three segments). r=\"-1\" repeats until the next S, the end of the Period, or for live, now. Times are in the template's timescale units.",
    lesson: "dash-live-timing"
  },
  SegmentBase: {
    name: "Segment Base",
    about: "The Representation is one file. indexRange gives the bytes of its segment index (the sidx box), which lists the size and duration of each subsegment so the player can request them by byte range.",
    lesson: "dash-theory"
  },
  SegmentList: {
    name: "Segment List",
    about: "Lists every segment's URL (or byte range) explicitly in SegmentURL elements.",
    lesson: "dash-theory"
  },
  SegmentURL: { name: "Segment URL", about: "One segment in a SegmentList: a URL in media and/or a byte range in mediaRange.", lesson: "dash-theory" },
  Initialization: {
    name: "Initialization",
    about: "Where the initialization segment is: a URL in sourceURL and/or a byte range. The initialization segment holds the moov box, which a decoder needs before any media segment.",
    lesson: "dash-theory"
  },
  RepresentationIndex: { name: "Representation Index", about: "Where the segment index for the whole Representation is.", lesson: "dash-theory" },
  ContentProtection: {
    name: "Content Protection",
    about: "Says the content is encrypted and how. One with the mp4protection scheme gives the encryption scheme (cenc or cbcs) and the default key ID. Others name a DRM system by its system ID and may carry its PSSH data, which a player passes to EME to request a licence.",
    lesson: "drm-theory"
  },
  pssh: {
    name: "PSSH box (base64)",
    about: "A complete pssh box, base64-encoded: the DRM system's own data for requesting a licence. Putting it in the manifest means the player can start the licence request before it has the initialization segment.",
    lesson: "drm-theory"
  },
  pro: {
    name: "PlayReady Object (base64)",
    about: "PlayReady's header data, base64-encoded: a PlayReady Object containing an XML header with the key ID and usually the licence server URL.",
    lesson: "drm-theory"
  },
  laurl: { name: "Licence URL", about: "The licence server URL for this DRM system.", lesson: "drm-theory" },
  Laurl: { name: "Licence URL", about: "The licence server URL for this DRM system.", lesson: "drm-theory" },
  Role: {
    name: "Role",
    about: "What this AdaptationSet is for: main, alternate, commentary, dub, subtitle, caption, description and so on. Players use it to pick default tracks and to label track menus.",
    lesson: "subtitle-theory"
  },
  Accessibility: {
    name: "Accessibility",
    about: "Accessibility features, such as audio description for blind and partially sighted viewers, or subtitles for deaf and hard of hearing viewers.",
    lesson: "subtitle-theory"
  },
  Rating: { name: "Rating", about: "A content rating (age classification)." },
  Viewpoint: { name: "Viewpoint", about: "A camera angle or viewpoint, for multi-angle content." },
  Label: { name: "Label", about: "A human-readable name for the AdaptationSet or Representation, for track menus." },
  GroupLabel: { name: "Group Label", about: "A human-readable name for a group of AdaptationSets." },
  AudioChannelConfiguration: {
    name: "Audio Channel Configuration",
    about: "How many audio channels there are, or which speaker layout, in a scheme named by schemeIdUri.",
    lesson: "audio-fundamentals"
  },
  EssentialProperty: {
    name: "Essential Property",
    about: "A property the player must understand to use this element. A player that does not recognise the scheme must ignore the AdaptationSet or Representation, for example thumbnail tracks or trick-play streams.",
    lesson: "dash-theory"
  },
  SupplementalProperty: {
    name: "Supplemental Property",
    about: "A property that a player may use but can safely ignore, such as colour signalling or adaptation set switching hints.",
    lesson: "dash-theory"
  },
  FramePacking: { name: "Frame Packing", about: "How stereoscopic 3D frames are packed (side by side, top and bottom)." },
  InbandEventStream: {
    name: "In-band Event Stream",
    about: "Says the segments carry events of this scheme in emsg boxes, for example MPD update signals or SCTE-35 ad markers. A player that understands the scheme reads them as it plays.",
    lesson: "live-theory"
  },
  EventStream: {
    name: "Event Stream",
    about: "Timed events written in the manifest itself, such as ad break markers. Each Event has a presentation time and duration in the stream's timescale.",
    lesson: "live-theory"
  },
  Event: { name: "Event", about: "One timed event: presentationTime and duration are in the EventStream's timescale, relative to the start of the Period (less any presentationTimeOffset).", lesson: "live-theory" },
  ServiceDescription: {
    name: "Service Description",
    about: "How the service wants to be played, mainly for low-latency live: the target latency and how far the player may speed up or slow down playback to hold it.",
    lesson: "low-latency-theory"
  },
  Latency: { name: "Latency", about: "Target, minimum and maximum latency in milliseconds: how far behind the live edge the player should play.", lesson: "low-latency-theory" },
  PlaybackRate: { name: "Playback Rate", about: "The slowest and fastest playback rates the player may use to hold the target latency.", lesson: "low-latency-theory" },
  OperatingQuality: { name: "Operating Quality", about: "The quality range the service wants the player to stay within.", lesson: "low-latency-theory" },
  OperatingBandwidth: { name: "Operating Bandwidth", about: "The bandwidth range the service wants the player to stay within.", lesson: "low-latency-theory" },
  ProducerReferenceTime: {
    name: "Producer Reference Time",
    about: "Ties a media time to the wall-clock time it was produced, so a player can measure its real latency.",
    lesson: "low-latency-theory"
  },
  Resync: { name: "Resync", about: "Says where in a segment a player can start decoding without waiting for the segment start, for low-latency chunked segments.", lesson: "low-latency-theory" },
  Preselection: { name: "Preselection", about: "A ready-made combination of components, for example next-generation audio with a particular language and dialogue level." },
  ContentSteering: { name: "Content Steering", about: "Where to fetch steering instructions that tell the player which CDN (BaseURL serviceLocation) to use.", lesson: "http-delivery" },
  LeapSecondInformation: { name: "Leap Second Information", about: "Information about upcoming leap seconds, for live wall-clock calculations." },
  Metrics: { name: "Metrics", about: "Asks the player to report playback metrics (DASH Metrics, ISO/IEC 23009-1 Annex D)." },
  AssetIdentifier: { name: "Asset Identifier", about: "Identifies the asset this Period belongs to, so a player can tell when consecutive Periods carry the same programme around an ad break." }
};

// Attribute notes. Looked up as "Element@name" first, then "@name".
export const ATTRIBUTES = {
  "MPD@type": "static is on demand: everything exists already. dynamic is live: segments appear over time and the MPD may be refreshed.",
  "MPD@profiles": "The DASH profiles (sets of rules) the manifest follows.",
  "MPD@mediaPresentationDuration": "How long the whole presentation is.",
  "MPD@minBufferTime": "With minBufferTime of buffer and bandwidth at least each Representation's @bandwidth, playback will not stall. Players use it as a hint for their starting buffer.",
  "MPD@maxSegmentDuration": "The longest any segment in the presentation can be.",
  "MPD@availabilityStartTime": "The wall-clock time that presentation time 0 of the first Period corresponds to. Live players add segment times to it to work out when each segment becomes available.",
  "MPD@availabilityEndTime": "After this time no segment is available any more.",
  "MPD@publishTime": "When this version of the MPD was generated. A refreshed MPD has a later publishTime.",
  "MPD@minimumUpdatePeriod": "How often the player should re-fetch the MPD for updates. Absent means the MPD will not change.",
  "MPD@timeShiftBufferDepth": "How far back from the live edge segments stay available: the length of the DVR window.",
  "MPD@suggestedPresentationDelay": "How far behind the live edge the provider suggests playing, so that all players are roughly in step.",
  "MPD@id": "An identifier for the presentation.",
  "Period@id": "Identifies the Period, so a player can match it across MPD refreshes.",
  "Period@start": "When the Period starts, relative to the start of the presentation (or to availabilityStartTime for live).",
  "Period@duration": "How long the Period lasts. If absent, it lasts until the next Period starts or the presentation ends.",
  "Period@bitstreamSwitching": "Whether segments of different Representations can be appended to one decoder without a new initialization segment.",
  "AdaptationSet@id": "Identifies the AdaptationSet within the Period.",
  "AdaptationSet@contentType": "What kind of content: video, audio, text or image.",
  "AdaptationSet@lang": "The language, as a BCP 47 tag such as en or pt-BR.",
  "AdaptationSet@segmentAlignment": "true means segment boundaries line up across Representations, so the player can switch quality at any segment boundary without overlap.",
  "AdaptationSet@subsegmentAlignment": "The same as segmentAlignment, for the subsegments of on-demand (SegmentBase) Representations.",
  "AdaptationSet@subsegmentStartsWithSAP": "Every subsegment starts with a stream access point (a keyframe) of this type.",
  "AdaptationSet@bitstreamSwitching": "Whether segments of different Representations can be appended to one decoder without a new initialization segment.",
  "AdaptationSet@group": "AdaptationSets in the same group are alternatives: a player plays at most one of them.",
  "AdaptationSet@par": "The picture aspect ratio of the video as displayed.",
  "AdaptationSet@maxWidth": "The largest width of any Representation in the set.",
  "AdaptationSet@maxHeight": "The largest height of any Representation in the set.",
  "AdaptationSet@maxFrameRate": "The highest frame rate of any Representation in the set.",
  "AdaptationSet@minBandwidth": "The lowest bandwidth of any Representation in the set.",
  "AdaptationSet@maxBandwidth": "The highest bandwidth of any Representation in the set.",
  "AdaptationSet@selectionPriority": "Higher numbers are preferred when a player chooses between otherwise equal AdaptationSets.",
  "Representation@id": "Identifies the Representation within the Period. It fills $RepresentationID$ in templates.",
  "Representation@bandwidth": "The bitrate a connection needs to play this Representation without stalling (with minBufferTime of buffer). ABR algorithms compare it with the measured throughput. It fills $Bandwidth$ in templates.",
  "Representation@qualityRanking": "Lower numbers are better quality, for Representations whose bandwidth alone does not order them.",
  "Representation@dependencyId": "Representations this one depends on, for layered (scalable) coding.",
  "@mimeType": "The container MIME type. With codecs, it makes the type a player passes to MediaSource.isTypeSupported and addSourceBuffer.",
  "@codecs": "The RFC 6381 codec string. It says exactly which codec, profile and level the decoder needs.",
  "@width": "The width of the video in pixels.",
  "@height": "The height of the video in pixels.",
  "@sar": "The sample (pixel) aspect ratio. 1:1 means square pixels.",
  "@frameRate": "The frame rate, written as a number or a fraction such as 30000/1001.",
  "@audioSamplingRate": "The audio sample rate in Hz.",
  "@scanType": "progressive or interlaced.",
  "@startWithSAP": "Every segment starts with a stream access point of this type. 1 or 2 means a keyframe that a decoder can start from, which segment-by-segment switching needs.",
  "@maximumSAPPeriod": "The longest gap between stream access points, in seconds.",
  "@codingDependency": "false means every sample is a keyframe (no inter-frame dependencies).",
  "@profiles": "The profiles this element follows, if they differ from the MPD's.",
  "@segmentProfiles": "The segment formats used, such as CMAF brands.",
  "SegmentTemplate@media": "The pattern for media segment URLs. $RepresentationID$, $Number$, $Time$ and $Bandwidth$ are replaced; $Number%05d$ pads the number to five digits.",
  "SegmentTemplate@initialization": "The pattern for the initialization segment URL.",
  "@timescale": "How many ticks make one second, for the times and durations on this element.",
  "SegmentTemplate@duration": "The duration of every segment, in timescale ticks.",
  "SegmentList@duration": "The duration of every segment, in timescale ticks.",
  "@startNumber": "The number of the first segment, for $Number$. Defaults to 1.",
  "@endNumber": "The number of the last segment.",
  "@presentationTimeOffset": "The media time (in timescale ticks) that corresponds to the start of the Period. Players subtract it from segment times.",
  "@availabilityTimeOffset": "How many seconds before its nominal availability time a segment can be requested. Low-latency live uses it with chunked transfer to fetch a segment while it is still being produced.",
  "@availabilityTimeComplete": "false means segments are delivered progressively (chunked) while they are produced.",
  "@indexRange": "The byte range of the segment index (sidx box) in the file.",
  "@indexRangeExact": "true means indexRange covers exactly the sidx box.",
  "Initialization@range": "The byte range of the initialization segment (ftyp and moov).",
  "Initialization@sourceURL": "The URL of the initialization segment, if it is a separate file.",
  "SegmentURL@media": "The URL of this segment.",
  "SegmentURL@mediaRange": "The byte range of this segment within the file.",
  "S@t": "The start time of the first segment in this run, in timescale ticks.",
  "S@d": "The duration of each segment in this run, in timescale ticks.",
  "S@r": "How many more segments follow with the same duration: r=\"0\" (or absent) is one segment, r=\"2\" is three. -1 repeats until the next S, the end of the Period, or now.",
  "S@n": "The segment number of the first segment in this run.",
  "@schemeIdUri": "The scheme that says how to read value.",
  "@value": "The value, read according to schemeIdUri.",
  "ContentProtection@default_KID": "The key ID that encrypts this content, unless a sample group says otherwise. It is also in the tenc box of the initialization segment.",
  "ContentProtection@robustness": "The robustness level the DRM system needs, such as a hardware-backed decoder.",
  "UTCTiming@value": "Where to get the time, read according to the scheme.",
  "EventStream@timescale": "Ticks per second for the events' presentationTime and duration.",
  "Event@presentationTime": "When the event starts, in the EventStream's timescale, from the start of the Period.",
  "Event@duration": "How long the event lasts, in the EventStream's timescale.",
  "Event@id": "Identifies the event, so a player does not act on it twice.",
  "Latency@target": "The latency to aim for, in milliseconds.",
  "Latency@min": "The lowest acceptable latency, in milliseconds.",
  "Latency@max": "The highest acceptable latency, in milliseconds.",
  "Latency@referenceId": "The ProducerReferenceTime this latency is measured against.",
  "PlaybackRate@min": "The slowest playback rate the player may use.",
  "PlaybackRate@max": "The fastest playback rate the player may use.",
  "BaseURL@serviceLocation": "Names this location (for example a CDN), for content steering.",
  "BaseURL@byteRange": "A template for expressing byte ranges in the URL instead of a Range header."
};

export function elementInfo(name) {
  return ELEMENTS[name];
}

export function attributeNote(element, name) {
  return ATTRIBUTES[`${element}@${name}`] ?? ATTRIBUTES[`@${name}`];
}

// Known schemeIdUri values for descriptor elements, and how to read their value.
export const SCHEMES = {
  "urn:mpeg:dash:role:2011": "DASH roles",
  "urn:tva:metadata:cs:AudioPurposeCS:2007": "TV-Anytime audio purpose",
  "urn:mpeg:dash:23003:3:audio_channel_configuration:2011": "channel count",
  "urn:mpeg:mpegB:cicp:ChannelConfiguration": "CICP channel layout",
  "tag:dolby.com,2014:dash:audio_channel_configuration:2011": "Dolby channel mask",
  "urn:dolby:dash:audio_channel_configuration:2011": "Dolby channel mask",
  "urn:mpeg:dash:mp4protection:2011": "Common Encryption (ISO/IEC 23001-7)",
  "urn:mpeg:mpegB:cicp:ColourPrimaries": "colour primaries (CICP)",
  "urn:mpeg:mpegB:cicp:TransferCharacteristics": "transfer characteristics (CICP)",
  "urn:mpeg:mpegB:cicp:MatrixCoefficients": "matrix coefficients (CICP)",
  "urn:mpeg:dash:adaptation-set-switching:2016": "seamless switching to other AdaptationSets",
  "http://dashif.org/guidelines/trickmode": "trick-play (fast forward) track for an AdaptationSet",
  "http://dashif.org/thumbnail_tile": "thumbnail tiles (columns x rows per image)",
  "http://dashif.org/guidelines/thumbnail_tile": "thumbnail tiles (columns x rows per image)",
  "urn:mpeg:dash:period-continuity:2015": "continues the Period with this id seamlessly",
  "urn:mpeg:dash:period-connectivity:2015": "connects to the Period with this id",
  "urn:mpeg:dash:event:2012": "MPD events (value 1: MPD validity expiration, refresh the manifest)",
  "urn:scte:scte35:2013:xml": "SCTE-35 ad markers (XML)",
  "urn:scte:scte35:2013:bin": "SCTE-35 ad markers (binary)",
  "urn:scte:scte35:2014:xml+bin": "SCTE-35 ad markers (XML with binary)",
  "https://aomedia.org/emsg/ID3": "ID3 timed metadata",
  "http://dashif.org/guidelines/last-segment-number": "the number of the last segment",
  "urn:dvb:dash:fontdownload:2014": "downloadable subtitle font (DVB)",
  "tag:dolby.com,2018:dash:EC3_ExtensionType:2018": "Dolby E-AC-3 extension (JOC means Atmos)"
};

export const ROLES = {
  main: "the main content",
  alternate: "an alternative to the main content",
  supplementary: "supplementary content",
  commentary: "commentary",
  dub: "a dubbed (translated) audio track",
  description: "audio description, or textual description of video",
  caption: "captions (dialogue and sounds, for deaf and hard of hearing viewers)",
  subtitle: "subtitles (dialogue)",
  sign: "sign language",
  emergency: "emergency information",
  "forced-subtitle": "forced subtitles (for foreign-language parts only)",
  "enhanced-audio-intelligibility": "audio with clearer dialogue",
  karaoke: "karaoke",
  metadata: "metadata",
  easyreader: "simplified subtitles"
};

export const AUDIO_PURPOSE = {
  1: "audio description for the visually impaired",
  2: "for the hard of hearing",
  3: "supplemental commentary",
  4: "director's commentary",
  5: "educational notes",
  6: "main programme audio",
  7: "clean feed"
};
