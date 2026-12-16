// What each box is for, in plain words. `lesson` links to the lesson that covers it.

export const descriptions = {
  ftyp: {
    name: "File Type",
    about: "Always first. Names the specifications the file follows (its brands) so a player can decide whether it understands the file before reading further.",
    lesson: "media-files-containers"
  },
  styp: {
    name: "Segment Type",
    about: "The ftyp of a media segment. DASH and HLS segments start with it to say which segment format they follow.",
    lesson: "fragmented-mp4-cmaf"
  },
  moov: {
    name: "Movie",
    about: "The metadata for the whole presentation: the tracks, their codecs and timescales, and (in a progressive file) the sample tables that say where every frame is. A player cannot start until it has read this box.",
    lesson: "media-files-containers"
  },
  mvhd: {
    name: "Movie Header",
    about: "Presentation-wide settings: the movie timescale, the overall duration and the next free track ID. tkhd and elst durations are in this timescale.",
    lesson: "media-files-containers"
  },
  trak: {
    name: "Track",
    about: "One stream: video, audio, subtitles or metadata. Everything about the track lives inside, from its header to its sample tables.",
    lesson: "media-files-containers"
  },
  tkhd: {
    name: "Track Header",
    about: "Identifies the track (track_ID) and gives its presentation size and duration in the movie timescale. The flags say whether the track is enabled.",
    lesson: "media-files-containers"
  },
  tref: {
    name: "Track Reference",
    about: "Links this track to others, for example a subtitle or chapter track to the video it describes."
  },
  edts: {
    name: "Edit Box",
    about: "Holds the edit list, which maps the track's media timeline onto the presentation timeline.",
    lesson: "fragmented-mp4-cmaf"
  },
  elst: {
    name: "Edit List",
    about: "Says which part of the media to play and when. A common use is skipping encoder delay: B-frame reordering or AAC priming means the first samples should not be shown, so media_time starts a little after zero.",
    lesson: "fragmented-mp4-cmaf"
  },
  mdia: {
    name: "Media",
    about: "The track's media: its timescale (mdhd), its kind (hdlr) and how to find and decode its samples (minf).",
    lesson: "media-files-containers"
  },
  mdhd: {
    name: "Media Header",
    about: "The track's own timescale and duration. Every sample timestamp in the track, including stts, ctts, tfdt and trun values, counts in this timescale.",
    lesson: "fragmented-mp4-cmaf"
  },
  hdlr: {
    name: "Handler Reference",
    about: "Says what kind of track this is (vide, soun, subt, …). The player uses it to pick a decoder and a renderer.",
    lesson: "media-files-containers"
  },
  minf: {
    name: "Media Information",
    about: "Groups the media-type header (vmhd or smhd), where the data lives (dinf) and the sample tables (stbl)."
  },
  vmhd: { name: "Video Media Header", about: "Marks the track as video. Its fields are legacy compositing settings that players ignore." },
  smhd: { name: "Sound Media Header", about: "Marks the track as audio. The balance field is almost always 0 (centre)." },
  sthd: { name: "Subtitle Media Header", about: "Marks the track as subtitles, such as WebVTT or TTML in MP4.", lesson: "subtitle-theory" },
  nmhd: { name: "Null Media Header", about: "The media header for track types with no specific one, such as timed metadata." },
  dinf: { name: "Data Information", about: "Says where the media data is. In practice: in this same file." },
  dref: { name: "Data Reference", about: "A list of places the samples can come from. Sample entries point at one by index; nearly always a single self-contained url entry." },
  "url ": { name: "Data Entry URL", about: "One data location. Flag 1 means the data is in this file, so there is no URL." },
  stbl: {
    name: "Sample Table",
    about: "The index of every sample: its codec setup (stsd), timing (stts, ctts), size (stsz), position (stsc, stco) and which samples are keyframes (stss). In a fragmented file these tables are empty and trun does this job.",
    lesson: "demuxing-samples"
  },
  stsd: {
    name: "Sample Description",
    about: "The codec setup for the track's samples. Each entry (avc1, mp4a, encv, …) holds what a decoder needs before it sees the first frame.",
    lesson: "media-files-containers"
  },
  avc1: {
    name: "AVC Sample Entry",
    about: "H.264 video. Gives the coded size and contains avcC with the parameter sets. avc1 means SPS and PPS are only here; avc3 allows them in the stream too.",
    lesson: "codecs-compression"
  },
  avc3: { name: "AVC Sample Entry (in-band)", about: "H.264 video where parameter sets may also appear in the stream, which allows resolution changes without a new init segment.", lesson: "codecs-compression" },
  hvc1: { name: "HEVC Sample Entry", about: "H.265 video with parameter sets only in hvcC. Apple players require hvc1 rather than hev1.", lesson: "codecs-compression" },
  hev1: { name: "HEVC Sample Entry (in-band)", about: "H.265 video where parameter sets may also be in the stream.", lesson: "codecs-compression" },
  av01: { name: "AV1 Sample Entry", about: "AV1 video. Configuration is in av1C.", lesson: "codecs-compression" },
  vp09: { name: "VP9 Sample Entry", about: "VP9 video. Configuration, including colour, is in vpcC.", lesson: "codecs-compression" },
  mp4a: {
    name: "MPEG-4 Audio Sample Entry",
    about: "AAC (or other MPEG audio). The channel count and rate here are informational; the decoder configuration that matters is in esds.",
    lesson: "audio-fundamentals"
  },
  Opus: { name: "Opus Sample Entry", about: "Opus audio. Its configuration is in dOps.", lesson: "audio-fundamentals" },
  "ac-3": { name: "AC-3 Sample Entry", about: "Dolby Digital audio.", lesson: "audio-fundamentals" },
  "ec-3": { name: "E-AC-3 Sample Entry", about: "Dolby Digital Plus audio.", lesson: "audio-fundamentals" },
  fLaC: { name: "FLAC Sample Entry", about: "FLAC lossless audio." },
  encv: {
    name: "Encrypted Video Sample Entry",
    about: "Video whose samples are encrypted. The original format (e.g. avc1) is kept in sinf/frma, so a player without the key cannot mistake it for clear video.",
    lesson: "drm-theory"
  },
  enca: { name: "Encrypted Audio Sample Entry", about: "Audio whose samples are encrypted; the original format is in sinf/frma.", lesson: "drm-theory" },
  avcC: {
    name: "AVC Decoder Configuration",
    about: "The H.264 decoder setup: profile, level and the SPS and PPS parameter sets. The avc1.PPCCLL codec string comes from its first three bytes.",
    lesson: "media-files-containers"
  },
  hvcC: { name: "HEVC Decoder Configuration", about: "The H.265 decoder setup: profile, tier, level, bit depth and the VPS, SPS and PPS.", lesson: "media-files-containers" },
  av1C: { name: "AV1 Codec Configuration", about: "AV1 profile, level, tier and bit depth.", lesson: "media-files-containers" },
  vpcC: { name: "VP Codec Configuration", about: "VP9 profile, level, bit depth and colour description.", lesson: "media-files-containers" },
  esds: {
    name: "Elementary Stream Descriptor",
    about: "MPEG-4 descriptors for the audio stream. The part that matters is the AudioSpecificConfig: the AAC object type, sample rate and channels the decoder needs.",
    lesson: "media-files-containers"
  },
  dOps: { name: "Opus Specific", about: "Opus decoder setup, including pre-skip: samples to drop from the start, like AAC priming." },
  pasp: { name: "Pixel Aspect Ratio", about: "The shape of each pixel. 1:1 is square; anything else means the picture is stretched for display.", lesson: "video-fundamentals" },
  btrt: { name: "Bit Rate", about: "The stream's buffer size, maximum and average bitrate, as declared by the muxer." },
  colr: {
    name: "Colour Information",
    about: "How to interpret the pixel values: colour primaries, transfer function (SDR, PQ or HLG) and matrix. Missing or wrong colr is a common reason for washed-out or oversaturated playback.",
    lesson: "video-fundamentals"
  },
  clli: { name: "Content Light Level", about: "HDR metadata: the brightest pixel (MaxCLL) and brightest frame average (MaxFALL), used for tone mapping.", lesson: "video-fundamentals" },
  mdcv: { name: "Mastering Display Colour Volume", about: "HDR metadata describing the display the content was graded on.", lesson: "video-fundamentals" },
  stts: {
    name: "Decoding Time to Sample",
    about: "Each sample's duration, run-length encoded. Adding them up gives every sample's decode time.",
    lesson: "inspect-media-timing"
  },
  ctts: {
    name: "Composition Time to Sample",
    about: "The offset from decode time to presentation time for each sample. It exists because B-frames are decoded before frames that are shown earlier.",
    lesson: "inspect-media-timing"
  },
  stss: {
    name: "Sync Sample",
    about: "Which samples are keyframes. A player seeks to one of these and decodes forward. Audio tracks usually omit it because every sample is a sync sample.",
    lesson: "demuxing-samples"
  },
  stsc: {
    name: "Sample to Chunk",
    about: "How samples are grouped into chunks (runs of consecutive samples in mdat). Together with stco and stsz it gives each sample's byte position.",
    lesson: "demuxing-samples"
  },
  stsz: { name: "Sample Size", about: "The size in bytes of every sample.", lesson: "demuxing-samples" },
  stco: { name: "Chunk Offset", about: "The file position of every chunk. Moving the moov (fast start) means rewriting all of these.", lesson: "demuxing-samples" },
  co64: { name: "Chunk Offset (64-bit)", about: "stco for files larger than 4 GB.", lesson: "demuxing-samples" },
  sdtp: { name: "Sample Dependency Type", about: "Per-sample flags saying which samples depend on others, so a player can drop disposable frames when it falls behind." },
  sgpd: { name: "Sample Group Description", about: "Describes groups of samples that share a property, such as AAC roll recovery or per-sample encryption settings. sbgp says which samples are in which group." },
  sbgp: { name: "Sample to Group", about: "Assigns runs of samples to the groups described in sgpd." },
  mvex: {
    name: "Movie Extends",
    about: "Its presence says the file is fragmented: samples arrive in moof boxes rather than being listed in moov. Holds the per-track defaults (trex).",
    lesson: "fragmented-mp4-cmaf"
  },
  mehd: { name: "Movie Extends Header", about: "The total duration across all fragments, when the muxer knows it.", lesson: "fragmented-mp4-cmaf" },
  trex: {
    name: "Track Extends",
    about: "Default sample duration, size and flags for one track's fragments, used whenever tfhd and trun leave a value out.",
    lesson: "fragmented-mp4-cmaf"
  },
  moof: {
    name: "Movie Fragment",
    about: "Metadata for one fragment: which samples follow in the next mdat, with their timing, sizes and flags. A moof plus its mdat is what an MSE player appends.",
    lesson: "fragmented-mp4-cmaf"
  },
  mfhd: { name: "Movie Fragment Header", about: "The fragment's sequence number, which counts up across the file.", lesson: "fragmented-mp4-cmaf" },
  traf: { name: "Track Fragment", about: "One track's samples within this fragment.", lesson: "fragmented-mp4-cmaf" },
  tfhd: {
    name: "Track Fragment Header",
    about: "Which track the fragment belongs to, plus defaults for its samples. default-base-is-moof means trun data offsets count from the start of the moof, which is what DASH and CMAF use.",
    lesson: "fragmented-mp4-cmaf"
  },
  tfdt: {
    name: "Track Fragment Decode Time",
    about: "The decode time of the fragment's first sample, in the track timescale. MSE places the fragment on the timeline from this value, so a wrong tfdt means gaps or overlaps.",
    lesson: "fragmented-mp4-cmaf"
  },
  trun: {
    name: "Track Fragment Run",
    about: "The sample table for a fragment: each sample's duration, size, flags and composition offset, plus where the samples start in mdat. The table below works out decode and presentation times from tfdt.",
    lesson: "fragmented-mp4-cmaf"
  },
  mdat: {
    name: "Media Data",
    about: "The encoded audio and video samples, back to back. It has no structure of its own: the moov sample tables or the preceding moof's trun say where each sample is.",
    lesson: "media-files-containers"
  },
  sidx: {
    name: "Segment Index",
    about: "An index of the subsegments that follow: their byte ranges, durations and whether they start with a keyframe. DASH players read it to make byte-range requests (SegmentBase).",
    lesson: "dash-theory"
  },
  mfra: { name: "Movie Fragment Random Access", about: "An index of keyframes in a fragmented file, placed at the end. Used by some desktop players for seeking; streaming players ignore it." },
  tfra: { name: "Track Fragment Random Access", about: "For one track: the time of each random access point and the file offset of the moof that holds it." },
  mfro: { name: "Movie Fragment Random Access Offset", about: "The size of mfra, so a reader can find it by reading the last bytes of the file." },
  emsg: { name: "Event Message", about: "An event carried in the segment, such as an ad marker (SCTE-35) or an instruction to refresh the manifest." },
  prft: { name: "Producer Reference Time", about: "Pairs a wall-clock time with a media time, so live and low-latency players can measure latency.", lesson: "low-latency-theory" },
  pssh: {
    name: "Protection System Specific Header",
    about: "Data for one DRM system (Widevine, PlayReady, FairPlay, ClearKey). The browser passes it to the CDM in the encrypted event's initData, which turns it into a license request.",
    lesson: "drm-theory"
  },
  sinf: { name: "Protection Scheme Information", about: "Says how the track is protected: the original format (frma), the scheme (schm) and its details (schi).", lesson: "drm-theory" },
  frma: { name: "Original Format", about: "The sample entry type before encryption, e.g. avc1 under encv.", lesson: "drm-theory" },
  schm: { name: "Scheme Type", about: "The encryption scheme: cenc (AES-CTR) or cbcs (AES-CBC with patterns) are the common ones. Players and CDMs must support the scheme as well as the DRM system.", lesson: "drm-theory" },
  schi: { name: "Scheme Information", about: "Scheme-specific details; for Common Encryption, the tenc box.", lesson: "drm-theory" },
  tenc: {
    name: "Track Encryption",
    about: "The track's default key ID (KID), IV size and encryption pattern. The KID is what the license request asks a key for.",
    lesson: "drm-theory"
  },
  senc: {
    name: "Sample Encryption",
    about: "Per-sample IVs and, with subsample encryption, which byte ranges are left clear (NAL headers) and which are encrypted.",
    lesson: "drm-practical"
  },
  saiz: { name: "Sample Auxiliary Information Sizes", about: "The size of each sample's encryption data in senc.", lesson: "drm-practical" },
  saio: { name: "Sample Auxiliary Information Offsets", about: "Where the encryption data (senc entries) starts, so a parser can find it without knowing senc.", lesson: "drm-practical" },
  udta: { name: "User Data", about: "Free-form metadata such as the title, the encoder name or chapter info. Players do not need it to play." },
  meta: { name: "Metadata", about: "A metadata container; its hdlr says what kind of metadata (mdir is iTunes-style tags)." },
  ilst: { name: "Item List", about: "iTunes-style metadata items: ©nam is the title, ©too the encoding tool." },
  data: { name: "Metadata Value", about: "The value of one metadata item." },
  "©nam": { name: "Title", about: "The title metadata item." },
  "©too": { name: "Encoding Tool", about: "The software that wrote the file." },
  free: { name: "Free Space", about: "Padding a player skips. Muxers reserve it so the moov can grow without moving the media data." },
  skip: { name: "Free Space", about: "Padding a player skips, like free." },
  uuid: { name: "User Extension", about: "A vendor-specific box identified by a 16-byte UUID instead of a four-character type." }
};

export function describe(type) {
  return descriptions[type];
}
