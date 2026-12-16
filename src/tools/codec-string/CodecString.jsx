import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, FileVideo, LoaderCircle, Minus, X } from "lucide-react";
import { decodeCodec, defaultMime, mimeFor, parseCodecInput } from "./codecs.js";
import { canPlayType, decodingInfo, mseSupport } from "../shared/support.js";
import { LessonLink, Problem, Verdict } from "../shared/ToolParts.jsx";
import { hashParams, toolHref } from "../../lib/router.js";
import { parseFile } from "../box-inspector/parse.js";
import { summarise } from "../box-inspector/decode.js";

const SLUG = "codec-string";
const DEFAULT_INPUT = 'video/mp4; codecs="avc1.64001f, mp4a.40.2"';

const examples = [
  { label: "H.264 High 3.1", value: "avc1.64001f" },
  { label: "H.264 Constrained Baseline", value: "avc1.42E01E" },
  { label: "HEVC Main 10", value: "hvc1.2.4.L153.B0" },
  { label: "AV1 HDR10", value: "av01.0.12M.10.0.110.09.16.09.0" },
  { label: "VP9 HDR", value: "vp09.02.40.10.01.09.16.09.00" },
  { label: "Dolby Vision 8", value: "dvh1.08.07" },
  { label: "AAC-LC", value: "mp4a.40.2" },
  { label: "HE-AAC", value: "mp4a.40.5" },
  { label: "E-AC-3", value: "ec-3" },
  { label: "Opus", value: "opus" },
  { label: "IMSC1 subtitles", value: "stpp.ttml.im1t" },
  { label: "Full MIME type", value: DEFAULT_INPUT }
];

function initialInput() {
  return hashParams().get("codecs") ?? DEFAULT_INPUT;
}

function codecsFromFile(file) {
  return parseFile(file, file.name).then((root) => {
    const tracks = summarise(root).tracks.filter((track) => track.codec && track.codec !== "unknown");
    if (!tracks.length) throw new Error("No tracks with a codec were found. Is this an MP4 file?");
    const container = tracks.some((track) => track.kind === "video track") ? "video/mp4" : "audio/mp4";
    return mimeFor(container, tracks.map((track) => track.codec));
  });
}

export function CodecString() {
  const [text, setText] = useState(initialInput);
  const [fileState, setFileState] = useState(null);
  const fileInput = useRef(null);

  // Keep the address shareable, and follow it when the user goes back or forward.
  function update(value) {
    setText(value);
    history.replaceState(null, "", toolHref(SLUG, value.trim() ? { codecs: value.trim() } : undefined));
  }

  useEffect(() => {
    const onHashChange = () => {
      if (location.hash.startsWith(`#/tools/${SLUG}`)) setText(initialInput());
    };
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  }, []);

  function openFile(file) {
    if (!file) return;
    setFileState({ status: "loading", name: file.name });
    codecsFromFile(file).then(
      (value) => {
        update(value);
        setFileState({ status: "ready", name: file.name });
      },
      (error) => setFileState({ status: "error", name: file.name, error: error.message })
    );
  }

  const { mime, codecs } = useMemo(() => parseCodecInput(text), [text]);
  const decoded = useMemo(() => codecs.map((codec) => decodeCodec(codec)), [codecs]);
  const combined = mime && decoded.length > 0 ? mimeFor(mime, codecs) : decoded.length > 1 ? mimeFor(defaultMime(decoded.find((d) => d.kind === "video") ?? decoded[0]), codecs) : null;

  return (
    <div className="codec-tool">
      <label className="cs-input">
        <span>Codec string, list or MIME type</span>
        <input
          type="text"
          value={text}
          spellCheck="false"
          autoCapitalize="off"
          autoComplete="off"
          placeholder='avc1.64001f, or video/mp4; codecs="avc1.64001f, mp4a.40.2"'
          onChange={(event) => update(event.target.value)}
        />
      </label>

      <div className="cs-actions">
        <div className="bi-samples cs-examples" role="group" aria-label="Examples">
          <span className="bi-toolbar-label">Examples</span>
          {examples.map((example) => (
            <button key={example.value} type="button" aria-pressed={text === example.value} onClick={() => update(example.value)}>
              {example.label}
            </button>
          ))}
        </div>
        <div className="bi-open">
          <button type="button" className="secondary" onClick={() => fileInput.current?.click()}>
            <FileVideo size={18} /> Read codecs from an MP4
          </button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept="video/mp4,audio/mp4,.mp4,.m4a,.m4v,.m4s,.mov,.cmfv,.cmfa"
            onChange={(event) => {
              openFile(event.target.files[0]);
              event.target.value = "";
            }}
          />
        </div>
      </div>

      {fileState?.status === "loading" && <p className="bi-status"><LoaderCircle size={18} className="bi-spin" /> Reading {fileState.name}…</p>}
      {fileState?.status === "ready" && <p className="bi-note">Codec strings read from {fileState.name}, built from the sample entries in its moov. The file stays on your machine.</p>}
      {fileState?.status === "error" && <Problem>{fileState.name}: {fileState.error}</Problem>}

      {decoded.length === 0 && !mime && <p className="bi-note cs-empty">Type or paste a codec string above, or pick an example.</p>}
      {decoded.length === 0 && mime && <Problem>{mime} has no codecs parameter. MSE needs one, as in {mime}; codecs="…".</Problem>}

      {combined && (
        <section className="cs-combined" aria-label="The whole type">
          <h2>The whole type</h2>
          <p><code>{combined}</code></p>
          <SupportRow key={combined} type={combined} kind={decoded.some((d) => d.kind === "video") ? "video" : "audio"} />
          <p className="bi-note">A SourceBuffer is usually created per track, so players also test each codec on its own, as below.</p>
        </section>
      )}

      {decoded.map((item, i) => (
        <CodecCard key={`${i}-${item.input}`} decoded={item} container={mime} />
      ))}
    </div>
  );
}

// The type to test one codec with: the container the user gave, but as audio/…
// for an audio codec, which is what an audio SourceBuffer would be created with.
function singleType(decoded, container) {
  if (decoded.kind === "text") return null;
  let base = container ?? defaultMime(decoded);
  if (decoded.kind === "audio") base = base.replace(/^video\//, "audio/");
  return mimeFor(base, [decoded.input]);
}

function CodecCard({ decoded, container }) {
  const type = singleType(decoded, container);
  return (
    <article className="cs-codec bi-box">
      <header>
        <p className="cs-string" aria-label={`Codec string ${decoded.input}`}>
          {decoded.parts.map((part, i) => (
            <React.Fragment key={i}>
              {part.sep && <span className="cs-sep">{part.sep}</span>}
              <span className={`cs-part cs-c${i % 6}${part.label === "?" ? " cs-bad" : ""}`}>{part.text}</span>
            </React.Fragment>
          ))}
        </p>
        <div className="cs-family">
          <span>{decoded.family}</span>
          {decoded.kind && <span className="cs-kind">{decoded.kind}</span>}
        </div>
        <h2>{decoded.summary}</h2>
      </header>

      {decoded.warnings.map((warning) => <Problem key={warning}>{warning}</Problem>)}

      <table className="bi-fields cs-parts">
        <thead>
          <tr><th scope="col">Part</th><th scope="col">Field</th><th scope="col">Meaning</th></tr>
        </thead>
        <tbody>
          {decoded.parts.map((part, i) => (
            <tr key={i}>
              <th scope="row"><code className={`cs-part cs-c${i % 6}${part.label === "?" ? " cs-bad" : ""}`}>{part.text}</code></th>
              <td>{part.label}</td>
              <td>{part.meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {decoded.notes.length > 0 && (
        <ul className="cs-notes">
          {decoded.notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}

      {type && decoded.ok && (
        <div className="cs-support">
          <h3>In this browser</h3>
          <p className="bi-note"><code>{type}</code></p>
          <SupportRow key={type} type={type} kind={decoded.kind} probe={decoded.probe} />
        </div>
      )}

      <LessonLink slug={decoded.lesson} prefix="Codec strings are covered in" />
      {decoded.colourLesson && <LessonLink slug={decoded.colourLesson} prefix="Colour signalling is covered in" />}
    </article>
  );
}

function probeText(probe) {
  if (probe?.video) {
    const v = probe.video;
    return `${v.width}×${v.height}, ${v.framerate} fps, ${(v.bitrate / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })} Mbit/s`;
  }
  if (probe?.audio) return `${probe.audio.channels} channels, ${probe.audio.samplerate / 1000} kHz, ${probe.audio.bitrate / 1000} kbit/s`;
  return "";
}

// Remounted (by key) whenever the type changes, so the async answer always matches it.
function SupportRow({ type, kind, probe }) {
  const mse = useMemo(() => mseSupport(type), [type]);
  const play = useMemo(() => canPlayType(type, kind), [type, kind]);
  const [caps, setCaps] = useState(probe ? { status: "loading" } : null);

  useEffect(() => {
    if (!probe) return;
    let live = true;
    decodingInfo(type, probe).then((info) => {
      if (live) setCaps({ status: "ready", info });
    });
    return () => {
      live = false;
    };
  }, [type, probe]);

  return (
    <dl className="cs-checks">
      <div>
        <dt>MediaSource.isTypeSupported</dt>
        <dd><Verdict value={mse} yes="Supported" no="Not supported" /></dd>
      </div>
      <div>
        <dt>canPlayType</dt>
        <dd>{play === undefined ? <Verdict value={undefined} /> : play ? <span className={`cs-verdict ${play === "probably" ? "yes" : "maybe"}`}>{play === "probably" ? <Check size={15} /> : <Minus size={15} />} “{play}”</span> : <Verdict value={false} no="“” (no)" />}</dd>
      </div>
      {caps && (
        <div>
          <dt>MediaCapabilities</dt>
          <dd>
            {caps.status === "loading" && <span className="cs-verdict unknown"><LoaderCircle size={15} className="bi-spin" /> Asking…</span>}
            {caps.status === "ready" && !caps.info && <Verdict value={undefined} />}
            {caps.status === "ready" && caps.info?.error && <span className="cs-verdict no"><X size={15} /> {caps.info.error}</span>}
            {caps.status === "ready" && caps.info && !caps.info.error && (
              <>
                <Verdict value={caps.info.supported} yes="Supported" no="Not supported" />
                {caps.info.supported && (
                  <>
                    {" "}<Verdict value={caps.info.smooth} yes="smooth" no="not smooth" />
                    {" "}<Verdict value={caps.info.powerEfficient} yes="power efficient" no="not power efficient" />
                  </>
                )}
                <small>Asked about {probeText(probe)}{probe.video ? ", the level’s example size" : ""}. Power efficient usually means a hardware decoder.</small>
              </>
            )}
          </dd>
        </div>
      )}
    </dl>
  );
}
