// What this browser says about a MIME type with codecs. Each check returns
// undefined when the browser does not have that API at all.

// iOS Safari only has ManagedMediaSource; everything else has MediaSource.
export function mediaSourceClass() {
  return globalThis.MediaSource ?? globalThis.ManagedMediaSource;
}

export function mseSupport(type) {
  const MS = mediaSourceClass();
  if (!MS?.isTypeSupported) return undefined;
  try {
    return MS.isTypeSupported(type);
  } catch {
    return false;
  }
}

export function canPlayType(type, kind = "video") {
  if (typeof document === "undefined") return undefined;
  const element = document.createElement(kind === "audio" ? "audio" : "video");
  return element.canPlayType(type);
}

// MediaCapabilities.decodingInfo for MSE playback. `probe` is { video } or { audio }
// with the resolution, frame rate and bitrate to ask about.
export async function decodingInfo(type, probe) {
  if (!navigator.mediaCapabilities?.decodingInfo || !probe) return undefined;
  const config = { type: "media-source" };
  if (probe.video) config.video = { contentType: type, ...probe.video };
  if (probe.audio) config.audio = { contentType: type, ...probe.audio };
  try {
    const info = await navigator.mediaCapabilities.decodingInfo(config);
    return { supported: info.supported, smooth: info.smooth, powerEfficient: info.powerEfficient };
  } catch (error) {
    return { error: error.message };
  }
}
