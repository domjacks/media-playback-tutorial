import React, { useMemo, useRef, useState } from "react";
import { ClipboardPaste, Download, FolderOpen, TriangleAlert } from "lucide-react";
import { PROFILES, UTC_SCHEMES, formatBitrate, formatClock, formatFps, formatSeconds, parseMpd } from "./mpd.js";
import { attributeNote, elementInfo } from "./descriptions.js";
import { formatDate, readValue } from "./annotate.js";
import { decodePlayReadyObject, decodePssh, normaliseKid, systemName } from "../shared/drm.js";
import { mseSupport } from "../shared/support.js";
import { EntryTable, LessonLink, Problem, Tree, Verdict, revealPath, toggleIn } from "../shared/ToolParts.jsx";
import { toolHref } from "../../lib/router.js";
import onDemandText from "./samples/on-demand.mpd?raw";
import liveText from "./samples/live.mpd?raw";
import protectedText from "./samples/protected.mpd?raw";

const samples = [
  {
    id: "on-demand",
    label: "On demand",
    file: "on-demand.mpd",
    text: onDemandText,
    about: "A static MPD with a five-step H.264 ladder, two AAC audio Representations, IMSC1 subtitles and a thumbnail track, all addressed with one SegmentTemplate per AdaptationSet using $Number$."
  },
  {
    id: "live",
    label: "Live",
    file: "live.mpd",
    text: liveText,
    about: "A dynamic MPD: a one-minute window of a live channel using SegmentTimeline and $Time$, with UTCTiming, a ServiceDescription and an SCTE-35 event. The audio timeline has a deliberate gap for the checks to find."
  },
  {
    id: "protected",
    label: "Protected",
    file: "protected.mpd",
    text: protectedText,
    about: "A static on-demand MPD with SegmentBase byte-range addressing, HEVC HDR10 and H.264 SDR video, Widevine and PlayReady ContentProtection with a test key, several audio languages, audio description and sidecar WebVTT subtitles."
  }
];

const MAX_BYTES = 50 * 1024 * 1024;

function load(text, name) {
  try {
    return { status: "ready", doc: parseMpd(text, name) };
  } catch (error) {
    return { status: "error", error: error.message, name };
  }
}

function defaultExpanded(root) {
  const open = new Set([root]);
  for (const period of root.children.filter((n) => n.name === "Period")) {
    open.add(period);
    for (const set of period.children.filter((n) => n.name === "AdaptationSet")) open.add(set);
  }
  return open;
}

function pathOf(node) {
  const path = [];
  for (let n = node; n; n = n.parent) path.unshift(n);
  return path;
}

const text = (node) => node.el.textContent.trim();
const truncate = (s, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// A short description of an element for the tree and the chips.
function hint(node, model) {
  const el = node.el;
  const a = (name) => el.getAttribute(name);
  switch (node.name) {
    case "MPD":
      return model.isDynamic ? "live (dynamic)" : "on demand (static)";
    case "Period":
      return [a("id") && `id ${a("id")}`, a("start") && `start ${formatSeconds(model.info(node)?.start)}`].filter(Boolean).join(", ");
    case "AdaptationSet": {
      const set = model.info(node);
      return [set.contentType, set.lang, set.label].filter(Boolean).join(" · ");
    }
    case "Representation": {
      const rep = model.info(node);
      if (rep.width && rep.height) return `${rep.width}×${rep.height}`;
      return rep.channels ?? rep.id ?? "";
    }
    case "ContentProtection": {
      const scheme = (a("schemeIdUri") ?? "").toLowerCase();
      if (scheme === "urn:mpeg:dash:mp4protection:2011") return `Common Encryption${a("value") ? ` (${a("value")})` : ""}`;
      return systemName(scheme.replace(/^urn:uuid:/, "")) ?? a("value") ?? "unknown system";
    }
    case "Role":
      return truncate(readValue(node, "value", a("value") ?? "", model) ?? a("value") ?? "");
    case "Accessibility":
    case "AudioChannelConfiguration":
    case "EssentialProperty":
    case "SupplementalProperty":
      return truncate([a("value"), readValue(node, "value", a("value") ?? "", model)].filter(Boolean).join(": "));
    case "SegmentTemplate":
      return truncate(a("media") ?? a("initialization") ?? "");
    case "S":
      return [a("t") && `t=${a("t")}`, `d=${a("d")}`, a("r") && `r=${a("r")}`].filter(Boolean).join(" ");
    case "UTCTiming":
      return truncate(a("value") ?? "");
    case "Event":
      return a("id") ? `id ${a("id")}` : "";
    case "BaseURL":
    case "Label":
    case "Title":
    case "Location":
    case "laurl":
    case "Laurl":
      return truncate(text(node));
    case "pssh":
    case "pro":
      return "base64";
    default:
      return "";
  }
}

export function DashViewer() {
  const [source, setSource] = useState({ kind: "sample", id: samples[0].id });
  const [state, setState] = useState(() => load(samples[0].text, samples[0].file));
  const [selected, setSelected] = useState(() => state.doc?.root ?? null);
  const [expanded, setExpanded] = useState(() => (state.doc ? defaultExpanded(state.doc.root) : new Set()));
  const [dragging, setDragging] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const loadId = useRef(0);
  const fileInput = useRef(null);

  function show(result) {
    setState(result);
    setSelected(result.doc?.root ?? null);
    setExpanded(result.doc ? defaultExpanded(result.doc.root) : new Set());
  }

  function openSample(sample) {
    loadId.current += 1;
    setSource({ kind: "sample", id: sample.id });
    setPasting(false);
    show(load(sample.text, sample.file));
  }

  function openFile(file) {
    if (!file) return;
    const id = ++loadId.current;
    setSource({ kind: "file", name: file.name });
    setPasting(false);
    if (file.size > MAX_BYTES) {
      show({ status: "error", name: file.name, error: "This file is over 50 MB, which is far larger than any MPD. Is it a media file?" });
      return;
    }
    file.text().then(
      (content) => {
        if (id === loadId.current) show(load(content, file.name));
      },
      (error) => {
        if (id === loadId.current) show({ status: "error", name: file.name, error: error.message });
      }
    );
  }

  function openPasted() {
    loadId.current += 1;
    setSource({ kind: "paste" });
    setPasting(false);
    show(load(pasteText, "Pasted manifest"));
  }

  function select(node) {
    setSelected(node);
    setExpanded((current) => revealPath(current, pathOf(node)));
  }

  const activeSample = source.kind === "sample" ? samples.find((sample) => sample.id === source.id) : null;
  const doc = state.doc;

  return (
    <div
      className={`box-inspector dash-viewer${dragging ? " is-dragging" : ""}`}
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        openFile(event.dataTransfer.files[0]);
      }}
    >
      <div className="bi-toolbar">
        <div className="bi-samples" role="group" aria-label="Sample manifests">
          <span className="bi-toolbar-label">Sample</span>
          {samples.map((sample) => (
            <button key={sample.id} type="button" aria-pressed={source.kind === "sample" && source.id === sample.id} onClick={() => openSample(sample)}>
              {sample.label}
            </button>
          ))}
        </div>
        <div className="bi-open">
          <button type="button" className="primary" onClick={() => fileInput.current?.click()}>
            <FolderOpen size={18} /> Open a manifest
          </button>
          <button type="button" className="secondary" aria-expanded={pasting} onClick={() => setPasting((open) => !open)}>
            <ClipboardPaste size={18} /> Paste one
          </button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept=".mpd,.xml,application/dash+xml,application/xml,text/xml"
            onChange={(event) => {
              openFile(event.target.files[0]);
              event.target.value = "";
            }}
          />
          <span>or drop a .mpd file here. Manifests are read in your browser and never uploaded.</span>
        </div>
      </div>

      {pasting && (
        <div className="dv-paste">
          <label htmlFor="dv-paste-text">Paste the MPD's XML</label>
          <textarea
            id="dv-paste-text"
            value={pasteText}
            rows={10}
            spellCheck="false"
            placeholder={'<?xml version="1.0"?>\n<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" …>'}
            onChange={(event) => setPasteText(event.target.value)}
          />
          <p className="bi-note">Relative segment URLs are shown relative, because a pasted manifest has no address of its own.</p>
          <div className="dv-paste-actions">
            <button type="button" className="primary" disabled={!pasteText.trim()} onClick={openPasted}>View manifest</button>
            <button type="button" className="secondary" onClick={() => setPasting(false)}>Cancel</button>
          </div>
        </div>
      )}

      {activeSample && (
        <p className="bi-source">
          {activeSample.about}{" "}
          <a href={`data:application/dash+xml;charset=utf-8,${encodeURIComponent(activeSample.text)}`} download={activeSample.file}>
            <Download size={14} /> Download {activeSample.file}
          </a>
        </p>
      )}

      {dragging && <div className="bi-drop-hint" aria-hidden="true">Drop an MPD file to view it</div>}

      {state.status === "error" && (
        <p className="bi-status bi-error" role="alert"><TriangleAlert size={18} /> {state.name}: {state.error}</p>
      )}
      {state.status === "ready" && selected && (
        <div className="bi-panes">
          <Tree
            root={doc.root}
            label="Manifest elements"
            selected={selected}
            expanded={expanded}
            onSelect={select}
            onToggle={(node) => setExpanded((current) => toggleIn(current, node))}
            getKey={(node) => node.id}
            describe={(node) => ({
              code: node.tag,
              name: hint(node, doc.model),
              warn: Boolean(node.hasProblem),
              aside: node.name === "Representation" ? formatBitrate(doc.model.info(node)?.bandwidth) : ""
            })}
          />
          <section className="bi-detail" aria-live="polite">
            <ElementDetail key={selected.id} doc={doc} node={selected} onSelect={select} />
          </section>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Breadcrumb({ node, onSelect }) {
  const path = pathOf(node);
  return (
    <ol className="bi-breadcrumb" aria-label="Element path">
      {path.map((item, i) => {
        const id = item.el.getAttribute("id");
        const label = `${item.tag}${id && item.parent ? ` ${id}` : ""}`;
        return (
          <li key={item.id}>
            {i < path.length - 1 ? <button type="button" onClick={() => onSelect(item)}>{label}</button> : <span aria-current="true">{label}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function ElementDetail({ doc, node, onSelect }) {
  const { model } = doc;
  const info = elementInfo(node.name);
  const problems = model.problemsFor(node);
  const resolved = model.info(node);
  const isRoot = node === doc.root;

  return (
    <article className="bi-box">
      <Breadcrumb node={node} onSelect={onSelect} />
      <header>
        <h2><code>{node.tag}</code> {info?.name ?? ""}</h2>
        {isRoot && <p className="dv-file">{doc.name}{model.title ? ` · ${model.title}` : ""}</p>}
      </header>
      {info ? <p className="bi-about">{info.about}</p> : <p className="bi-about">There is no description for <code>{node.tag}</code> yet. Its attributes are listed below.</p>}
      <LessonLink slug={info?.lesson} />

      {problems.map((p, i) => (
        <Problem key={i}>{p.text}</Problem>
      ))}

      {isRoot && <Overview doc={doc} onSelect={onSelect} />}
      {resolved?.kind === "Period" && <PeriodSummary period={resolved} onSelect={onSelect} />}
      {resolved?.kind === "AdaptationSet" && <AdaptationSetSummary set={resolved} onSelect={onSelect} />}

      <Attributes node={node} model={model} />
      {node.children.length === 0 && text(node) && !["pssh", "pro"].includes(node.name) && (
        <p className="dv-text"><span>Text</span> <code>{text(node)}</code></p>
      )}

      {resolved?.kind === "Representation" && <RepresentationDetail rep={resolved} model={model} />}
      {node.name === "ContentProtection" && <ProtectionDetail node={node} />}
      {node.name === "pssh" && <PsshDetail base64={text(node)} />}
      {node.name === "pro" && <PlayReadyDetail base64={text(node)} />}
      {node.name === "SegmentTimeline" && <TimelineDetail node={node} />}

      <ChildChips node={node} model={model} onSelect={onSelect} />
      <RawXml node={node} />
    </article>
  );
}

function Attributes({ node, model }) {
  const attributes = [...node.el.attributes].filter((a) => a.name !== "xmlns" && !a.name.startsWith("xmlns:") && a.prefix !== "xsi");
  if (!attributes.length) return null;
  return (
    <div className="dv-section">
      <h3>Attributes</h3>
      <table className="bi-fields">
        <thead>
          <tr><th scope="col">Attribute</th><th scope="col">Value</th><th scope="col">Meaning</th></tr>
        </thead>
        <tbody>
          {attributes.map((a) => {
            const reading = readValue(node, a.localName, a.value, model);
            const note = attributeNote(node.name, a.localName);
            return (
              <tr key={a.name}>
                <th scope="row"><code>{a.name}</code></th>
                <td className="bi-value">{a.value}</td>
                <td>
                  {reading && <strong className="dv-reading">{reading}</strong>}
                  {reading && note && <br />}
                  {note}
                  {a.localName === "codecs" && <CodecLink codecs={a.value} mime={a.ownerElement?.getAttribute("mimeType")} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CodecLink({ codecs, mime }) {
  const value = mime ? `${mime}; codecs="${codecs}"` : codecs;
  return (
    <>
      {" "}
      <a className="dv-codec-link" href={toolHref("codec-string", { codecs: value })}>Decode in the Codec String Decoder</a>
    </>
  );
}

function ChildChips({ node, model, onSelect }) {
  if (!node.children.length) return null;
  const shown = node.children.slice(0, 200);
  return (
    <div className="bi-children">
      <h3>Contains <span>{node.children.length.toLocaleString("en-US")}</span></h3>
      <ul>
        {shown.map((child) => {
          const h = hint(child, model);
          return (
            <li key={child.id}>
              <button type="button" onClick={() => onSelect(child)}>
                <code>{child.tag}</code> {h || elementInfo(child.name)?.name || ""}
              </button>
            </li>
          );
        })}
      </ul>
      {node.children.length > shown.length && <p className="bi-note">The first {shown.length} are shown; the rest are in the tree.</p>}
    </div>
  );
}

function RawXml({ node }) {
  const [open, setOpen] = useState(false);
  const xml = useMemo(() => {
    if (!open) return "";
    const raw = new XMLSerializer().serializeToString(node.el).replace(/ xmlns(:\w+)?="[^"]*"/g, "");
    return raw.length > 200000 ? `${raw.slice(0, 200000)}\n…` : raw;
  }, [open, node]);
  return (
    <details className="dv-raw" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>XML for this element</summary>
      {open && <pre><code>{xml}</code></pre>}
    </details>
  );
}

// ---------------------------------------------------------------------------
// Summaries

function Fact({ label, children }) {
  if (children === undefined || children === null || children === "") return null;
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

function Overview({ doc, onSelect }) {
  const { model } = doc;
  const protections = [];
  for (const period of model.periods) {
    for (const set of period.adaptationSets) {
      for (const p of set.protection) protections.push({ set, p });
      for (const rep of set.representations) for (const p of rep.protection.filter((x) => !set.protection.some((y) => y.el === x.el))) protections.push({ set, rep, p });
    }
  }
  const counts = { error: 0, warning: 0, info: 0 };
  for (const p of model.problems) counts[p.level] += 1;

  return (
    <div className="dv-overview">
      <dl className="bi-meta dv-facts">
        <Fact label="Type">{model.isDynamic ? "Live (dynamic)" : "On demand (static)"}</Fact>
        <Fact label="Duration">{model.duration !== undefined ? formatSeconds(model.duration) : undefined}</Fact>
        <Fact label="Periods">{model.periods.length}</Fact>
        <Fact label="Min buffer">{model.minBufferTime !== undefined ? formatSeconds(model.minBufferTime) : undefined}</Fact>
        <Fact label="Max segment">{model.maxSegmentDuration !== undefined ? formatSeconds(model.maxSegmentDuration) : undefined}</Fact>
        {model.isDynamic && (
          <>
            <Fact label="Time shift buffer">{model.timeShiftBufferDepth !== undefined ? formatSeconds(model.timeShiftBufferDepth) : "unlimited"}</Fact>
            <Fact label="Refresh every">{model.minimumUpdatePeriod !== undefined ? formatSeconds(model.minimumUpdatePeriod) : "never"}</Fact>
            <Fact label="Suggested delay">{model.suggestedPresentationDelay !== undefined ? formatSeconds(model.suggestedPresentationDelay) : undefined}</Fact>
          </>
        )}
      </dl>
      <dl className="bi-facts dv-facts-wide">
        <Fact label="Profiles">{model.profiles.map((p) => PROFILES[p] ?? p).join(", ")}</Fact>
        {model.isDynamic && <Fact label="Availability start">{formatDate(model.availabilityStartTime)}</Fact>}
        {model.publishTime && <Fact label="Published">{formatDate(model.publishTime)}</Fact>}
        {model.utcTimings.length > 0 && <Fact label="Clock sync">{model.utcTimings.map((t) => `${UTC_SCHEMES[t.scheme] ?? t.scheme}: ${t.value}`).join("; ")}</Fact>}
      </dl>

      <div className="dv-section">
        <h3>Checks <span>{model.problems.length ? [counts.error && `${counts.error} error${counts.error > 1 ? "s" : ""}`, counts.warning && `${counts.warning} warning${counts.warning > 1 ? "s" : ""}`, counts.info && `${counts.info} note${counts.info > 1 ? "s" : ""}`].filter(Boolean).join(", ") : "nothing found"}</span></h3>
        {model.problems.length === 0 ? (
          <p className="bi-note">No problems found by the checks this tool runs. It does not validate against the full DASH schema.</p>
        ) : (
          <ul className="dv-problems">
            {model.problems.slice(0, 100).map((p, i) => (
              <li key={i} className={`dv-${p.level}`}>
                <span className="dv-level">{p.level}</span>
                <button type="button" className="bi-link" onClick={() => onSelect(p.node)}>{p.node.tag}{p.node.el.getAttribute("id") ? ` ${p.node.el.getAttribute("id")}` : ""}</button>{" "}
                {p.text}
              </li>
            ))}
            {model.problems.length > 100 && <li>{model.problems.length - 100} more.</li>}
          </ul>
        )}
      </div>

      {model.periods.map((period) => (
        <div key={period.node.id} className="dv-section">
          <h3>
            <button type="button" className="bi-link" onClick={() => onSelect(period.node)}>Period{period.id ? ` ${period.id}` : ` ${period.index + 1}`}</button>
            <span>{periodTiming(period)}</span>
          </h3>
          {period.adaptationSets.map((set) => <SetBlock key={set.node.id} set={set} onSelect={onSelect} />)}
        </div>
      ))}

      {protections.length > 0 && (
        <div className="dv-section">
          <h3>Content protection</h3>
          <div className="bi-table-scroll bi-entries">
            <table>
              <thead><tr><th scope="col">AdaptationSet</th><th scope="col">System</th><th scope="col">Value</th><th scope="col">Key ID</th><th scope="col">Data</th></tr></thead>
              <tbody>
                {protections.map(({ set, rep, p }, i) => (
                  <tr key={i}>
                    <td><button type="button" className="bi-link" onClick={() => onSelect(rep?.node ?? set.node)}>{set.id}{rep ? ` / ${rep.id}` : ""}</button></td>
                    <td><button type="button" className="bi-link" onClick={() => onSelect(findNode(set.node, p.el) ?? set.node)}>{p.common ? "Common Encryption" : systemName(p.systemId) ?? p.scheme}</button></td>
                    <td>{p.value}</td>
                    <td>{p.defaultKid ? normaliseKid(p.defaultKid) : ""}</td>
                    <td>{[p.pssh && "PSSH", p.pro && "PlayReady Object", p.licenceUrl && "licence URL"].filter(Boolean).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function findNode(from, el) {
  if (from.el === el) return from;
  for (const child of from.children) {
    const found = findNode(child, el);
    if (found) return found;
  }
  return undefined;
}

function periodTiming(period) {
  if (period.start === undefined) return "start unknown";
  if (period.end === undefined) return `from ${formatClock(period.start)}`;
  return `${formatClock(period.start)} to ${formatClock(period.end)} (${formatSeconds(period.duration)})`;
}

function PeriodSummary({ period, onSelect }) {
  return (
    <div className="dv-section">
      <dl className="bi-meta dv-facts">
        <Fact label="Start">{period.start !== undefined ? formatSeconds(period.start) : "unknown"}</Fact>
        <Fact label="Duration">{period.duration !== undefined ? formatSeconds(period.duration) : "until further notice"}</Fact>
        <Fact label="AdaptationSets">{period.adaptationSets.length}</Fact>
      </dl>
      {period.adaptationSets.map((set) => <SetBlock key={set.node.id} set={set} onSelect={onSelect} />)}
    </div>
  );
}

function AdaptationSetSummary({ set, onSelect }) {
  return (
    <div className="dv-section">
      <dl className="bi-meta dv-facts">
        <Fact label="Content">{set.contentType}</Fact>
        <Fact label="Language">{set.lang}</Fact>
        <Fact label="Roles">{set.roles.join(", ")}</Fact>
        <Fact label="Representations">{set.representations.length}</Fact>
        <Fact label="Protected">{set.protected ? "yes" : undefined}</Fact>
      </dl>
      <h3>Representations</h3>
      <Ladder set={set} onSelect={onSelect} />
    </div>
  );
}

function SetBlock({ set, onSelect }) {
  const bits = [set.contentType, set.lang, set.label, set.roles.join(", "), set.protected && "protected"].filter(Boolean);
  return (
    <div className="dv-set">
      <h4>
        <button type="button" className="bi-link" onClick={() => onSelect(set.node)}>AdaptationSet {set.id}</button>
        <span>{bits.join(" · ")}</span>
      </h4>
      <Ladder set={set} onSelect={onSelect} />
    </div>
  );
}

function Ladder({ set, onSelect }) {
  const reps = [...set.representations].sort((a, b) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0));
  const max = Math.max(...reps.map((r) => r.bandwidth ?? 0), 1);
  const video = set.contentType === "video" || set.contentType === "image" || reps.some((r) => r.width);
  const audio = set.contentType === "audio";
  // Only audio and video go through a SourceBuffer; text and thumbnails are drawn by the player.
  const playable = set.contentType === "video" || audio;
  return (
    <div className="bi-table-scroll bi-entries dv-ladder">
      <table>
        <thead>
          <tr>
            <th scope="col">Representation</th>
            {video && <th scope="col">Resolution</th>}
            {video && <th scope="col">Frame rate</th>}
            {audio && <th scope="col">Channels</th>}
            {audio && <th scope="col">Sample rate</th>}
            <th scope="col">Bandwidth</th>
            <th scope="col">Codecs</th>
            {playable && <th scope="col" title="MediaSource.isTypeSupported in this browser">MSE here</th>}
            <th scope="col">Segments</th>
          </tr>
        </thead>
        <tbody>
          {reps.map((rep) => (
            <tr key={rep.node.id}>
              <td><button type="button" className="bi-link" onClick={() => onSelect(rep.node)}>{rep.id ?? "(no id)"}</button></td>
              {video && <td>{rep.width && rep.height ? `${rep.width}×${rep.height}` : ""}</td>}
              {video && <td>{formatFps(rep.fps)}</td>}
              {audio && <td>{rep.channels}</td>}
              {audio && <td>{rep.audioSamplingRate ? `${Number(rep.audioSamplingRate) / 1000} kHz` : ""}</td>}
              <td className="dv-bitrate">
                <span className="dv-bar" style={{ width: `${Math.max(2, ((rep.bandwidth ?? 0) / max) * 100)}%` }} aria-hidden="true" />
                <span>{formatBitrate(rep.bandwidth)}</span>
              </td>
              <td>{rep.codecs ? <a href={toolHref("codec-string", { codecs: rep.mse ?? rep.codecs })}><code>{rep.codecs}</code></a> : playable ? <span className="dv-missing">none</span> : ""}</td>
              {playable && <td>{rep.mse ? <Verdict value={mseSupport(rep.mse)} yes="yes" no="no" /> : ""}</td>}
              <td>{segmentSummary(rep.addressing)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function segmentSummary(a) {
  if (a.mode === "base") return "byte ranges (sidx)";
  if (a.mode === "single") return "one file";
  const n = a.segments.length;
  const each = a.nominalDuration ?? (a.minDuration === a.maxDuration ? a.minDuration : undefined);
  return `${n.toLocaleString("en-US")}${a.truncated ? "+" : ""}${each !== undefined ? ` × ${formatSeconds(each)}` : ""}`;
}

// ---------------------------------------------------------------------------
// Representation

function RepresentationDetail({ rep, model }) {
  const support = rep.mse ? mseSupport(rep.mse) : undefined;
  return (
    <>
      <div className="dv-section">
        <h3>What a player sees</h3>
        <p className="bi-note">The values below combine this Representation's own attributes with those it inherits from its AdaptationSet.</p>
        <table className="bi-fields">
          <thead><tr><th scope="col">Attribute</th><th scope="col">Value</th><th scope="col">Set on</th></tr></thead>
          <tbody>
            {rep.effective.map((e) => (
              <tr key={e.name}>
                <th scope="row"><code>{e.name}</code></th>
                <td className="bi-value">{e.value}</td>
                <td>{e.from}</td>
              </tr>
            ))}
            {rep.inheritedElements.map((e, i) => (
              <tr key={`el-${i}`}>
                <th scope="row"><code>{e.name}</code></th>
                <td className="bi-value">{e.el.getAttribute("value") ?? ""}</td>
                <td>{e.from}</td>
              </tr>
            ))}
            <tr>
              <th scope="row"><code>BaseURL</code></th>
              <td className="bi-value">{displayBase(rep.baseUrl)}</td>
              <td>resolved through MPD, Period, AdaptationSet and Representation</td>
            </tr>
          </tbody>
        </table>
        {rep.mse && (
          <dl className="cs-checks dv-mse">
            <div>
              <dt>MSE type</dt>
              <dd><code>{rep.mse}</code></dd>
            </div>
            {rep.codecs && (
              <div>
                <dt>MediaSource.isTypeSupported here</dt>
                <dd>
                  <Verdict value={support} yes="Supported" no="Not supported" />{" "}
                  <a className="dv-codec-link" href={toolHref("codec-string", { codecs: rep.mse })}>Decode the codec string</a>
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>
      <Segments rep={rep} model={model} />
    </>
  );
}

function displayBase(url) {
  const shown = url.replace(/^https:\/\/manifest\.invalid\/__mpd__\//, "").replace(/^https:\/\/manifest\.invalid/, "");
  return shown || "(the manifest's own location)";
}

// Wall-clock time of a point on a live Period's timeline.
function wallClock(model, period, seconds) {
  return new Date(model.availabilityStartTime.getTime() + (period.start + seconds) * 1000).toISOString().replace(".000Z", "Z");
}

function Segments({ rep, model }) {
  const a = rep.addressing;
  const wall = Boolean(model.isDynamic && model.availabilityStartTime && rep.period.start !== undefined);
  const wallTime = (seconds) => wallClock(model, rep.period, seconds);

  const table = useMemo(() => {
    const hasRange = a.segments.some((s) => s.range);
    const hasT = a.mode === "timeline-time" || a.mode === "timeline-number";
    const columns = ["Number", "Start", "Duration"];
    if (hasT) columns.push("t");
    if (wall) columns.push("Wall clock");
    columns.push("URL");
    if (hasRange) columns.push("Byte range");
    return {
      columns,
      count: a.segments.length,
      rows: (limit) => ({
        rows: a.segments.slice(0, limit).map((s) => {
          const row = [s.number, s.start !== undefined ? formatClock(s.start) : "", s.duration !== undefined ? formatSeconds(s.duration) : ""];
          if (hasT) row.push(s.t);
          if (wall) row.push(s.start !== undefined ? wallClock(model, rep.period, s.start) : "");
          row.push(s.url);
          if (hasRange) row.push(s.range ?? "");
          return row;
        })
      })
    };
  }, [a, wall, model, rep.period]);

  return (
    <div className="dv-section">
      <h3>Segments <span>{a.label}</span></h3>
      <p className="bi-note dv-explain">{a.explanation}</p>
      <dl className="bi-facts dv-facts-wide">
        {a.timescale !== undefined && <Fact label="Timescale">{`${a.timescale.toLocaleString("en-US")} ticks/s`}</Fact>}
        {a.nominalDuration !== undefined && <Fact label="Segment duration">{formatSeconds(a.nominalDuration)}</Fact>}
        {a.minDuration !== undefined && a.minDuration !== a.maxDuration && <Fact label="Shortest / longest">{`${formatSeconds(a.minDuration)} / ${formatSeconds(a.maxDuration)}`}</Fact>}
        {a.startNumber !== undefined && a.mode !== "base" && <Fact label="startNumber">{a.startNumber}</Fact>}
        {a.pto ? <Fact label="presentationTimeOffset">{`${a.pto} (${formatSeconds(a.pto / a.timescale)})`}</Fact> : null}
        {a.availabilityTimeOffset ? <Fact label="availabilityTimeOffset">{`${a.availabilityTimeOffset} s`}</Fact> : null}
        <Fact label="Initialization">{a.initUrl ? `${a.initUrl}${a.initRange ? ` (bytes ${a.initRange})` : ""}` : a.mode === "base" || a.mode === "single" ? undefined : "none (self-initialising segments)"}</Fact>
        <Fact label="Index (sidx)">{a.indexRange ? `bytes ${a.indexRange}` : undefined}</Fact>
      </dl>
      {a.live && (
        <p className="bi-note dv-explain">
          {a.live.notStarted
            ? "By this device's clock the Period has not started yet, so no segments are available."
            : `By this device's clock (${new Date(model.now * 1000).toISOString().replace(/\.\d+Z$/, "Z")}), segments ${a.live.earliestNumber.toLocaleString("en-US")} to ${a.live.latestNumber.toLocaleString("en-US")} are available${a.live.limited ? " (the last 1,000 are listed: there is no timeShiftBufferDepth)" : ", which is the time shift buffer"}. The newest segment is the one whose end time has passed. These numbers move on as time passes: reopen the manifest to recompute them.`}
        </p>
      )}
      {model.isDynamic && a.timelineEnd !== undefined && wall && (
        <p className="bi-note dv-explain">
          The timeline ends at {wallTime((a.timelineEnd - (a.pto ?? 0)) / a.timescale)} wall-clock time{model.publishTime ? `; the MPD was published at ${model.publishTime.toISOString().replace(".000Z", "Z")}` : ""}. A live player refreshes the MPD to learn about newer segments.
        </p>
      )}
      {a.mode === "base" && (
        <p className="bi-note dv-explain">To see the subsegments, the player reads the sidx box at the index range. Download the file and open it in the <a href={toolHref("box-inspector")}>Box Inspector</a> to look at its sidx.</p>
      )}
      {a.segments.length > 0 && <EntryTable table={table} title="Segment list" />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// DRM

function ProtectionDetail({ node }) {
  const scheme = (node.el.getAttribute("schemeIdUri") ?? "").toLowerCase();
  const uuid = /^urn:uuid:(.+)$/.exec(scheme)?.[1];
  const kid = [...node.el.attributes].find((a) => a.localName === "default_KID")?.value;
  return (
    <div className="dv-section">
      <h3>Reading</h3>
      <dl className="bi-facts dv-facts-wide">
        {scheme === "urn:mpeg:dash:mp4protection:2011" && <Fact label="Meaning">The content is encrypted with Common Encryption{node.el.getAttribute("value") ? `, scheme ${node.el.getAttribute("value")}` : ""}. Any DRM system that supports this scheme can decrypt it with the right key.</Fact>}
        {uuid && <Fact label="DRM system">{systemName(uuid) ? `${systemName(uuid)} (${uuid})` : `Unknown system ${uuid}`}</Fact>}
        {kid && <Fact label="Default key ID">{normaliseKid(kid)}</Fact>}
      </dl>
      {uuid && !node.children.some((c) => c.name === "pssh" || c.name === "pro") && (
        <p className="bi-note">No PSSH data here. The player will use the pssh box from the initialization segment instead, which it only sees after fetching it.</p>
      )}
    </div>
  );
}

function PsshDetail({ base64 }) {
  const pssh = useMemo(() => decodePssh(base64), [base64]);
  if (pssh.error) return <Problem>{pssh.error}</Problem>;
  return (
    <div className="dv-section">
      <h3>Decoded pssh box</h3>
      {pssh.warning && <Problem>{pssh.warning}</Problem>}
      <table className="bi-fields">
        <tbody>
          <tr><th scope="row">Size</th><td className="bi-value">{pssh.size} bytes</td><td /></tr>
          <tr><th scope="row">Version</th><td className="bi-value">{pssh.version}</td><td>{pssh.version > 0 ? "version 1 lists key IDs in the box itself" : "version 0: key IDs, if any, are inside the system's data"}</td></tr>
          <tr><th scope="row">SystemID</th><td className="bi-value">{pssh.systemId}</td><td>{pssh.system ?? "unknown DRM system"}</td></tr>
          {pssh.kids.map((kid) => <tr key={kid}><th scope="row">KID</th><td className="bi-value">{kid}</td><td>key ID listed in the box</td></tr>)}
          <tr><th scope="row">Data</th><td className="bi-value">{pssh.dataSize} bytes</td><td>the DRM system's own data, passed to the licence server</td></tr>
          {pssh.widevine && (
            <>
              {pssh.widevine.kids.map((kid) => <tr key={`wv-${kid}`}><th scope="row">Widevine key_id</th><td className="bi-value">{kid}</td><td>key ID in the Widevine data</td></tr>)}
              {pssh.widevine.provider && <tr><th scope="row">Widevine provider</th><td className="bi-value">{pssh.widevine.provider}</td><td /></tr>}
              {pssh.widevine.contentId && <tr><th scope="row">Widevine content_id</th><td className="bi-value">{pssh.widevine.contentId}</td><td /></tr>}
              {pssh.widevine.protectionScheme && <tr><th scope="row">Widevine protection_scheme</th><td className="bi-value">{pssh.widevine.protectionScheme}</td><td /></tr>}
              {pssh.widevine.error && <tr><th scope="row">Widevine data</th><td colSpan={2}>{pssh.widevine.error}</td></tr>}
            </>
          )}
        </tbody>
      </table>
      {pssh.playready && <PlayReadyHeader pro={pssh.playready} />}
    </div>
  );
}

function PlayReadyDetail({ base64 }) {
  const pro = useMemo(() => decodePlayReadyObject(base64), [base64]);
  return (
    <div className="dv-section">
      <h3>Decoded PlayReady Object</h3>
      <PlayReadyHeader pro={pro} />
    </div>
  );
}

function PlayReadyHeader({ pro }) {
  if (pro.error) return <Problem>{pro.error}</Problem>;
  return (
    <>
      <dl className="bi-facts dv-facts-wide">
        <Fact label="Header version">{pro.version}</Fact>
        <Fact label="Key IDs">{pro.kids.join(", ")}</Fact>
        <Fact label="Licence URL">{pro.licenceUrl}</Fact>
      </dl>
      <p className="bi-note">PlayReady writes key IDs as base64 GUIDs with the first three groups byte-swapped; they are shown here in the usual UUID form.</p>
      <pre className="dv-xml"><code>{pro.xml}</code></pre>
    </>
  );
}

// ---------------------------------------------------------------------------

function TimelineDetail({ node }) {
  const runs = node.children.filter((c) => c.name === "S");
  const total = runs.reduce((sum, s) => sum + Math.max(0, Number(s.el.getAttribute("r") ?? 0)) + 1, 0);
  return (
    <div className="dv-section">
      <p className="bi-note">
        {runs.length.toLocaleString("en-US")} S element{runs.length === 1 ? "" : "s"} describing {total.toLocaleString("en-US")} segment{total === 1 ? "" : "s"}
        {runs.some((s) => Number(s.el.getAttribute("r")) < 0) ? " plus the open-ended repeats (r=\"-1\")" : ""}. Select a Representation that uses this timeline to see every segment with its URL.
      </p>
    </div>
  );
}
