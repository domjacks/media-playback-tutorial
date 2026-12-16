import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Download, FolderOpen, LoaderCircle, TriangleAlert } from "lucide-react";
import { find, parseFile, pathOf } from "./parse.js";
import { decodeBox, summarise } from "./decode.js";
import { describe } from "./descriptions.js";
import { lessons } from "../../lessons/index.js";
import { lessonHref } from "../../lib/router.js";
import progressiveUrl from "./samples/progressive.mp4?url";
import fragmentedUrl from "./samples/fragmented.mp4?url";
import encryptedUrl from "./samples/encrypted.mp4?url";

const samples = [
  {
    id: "progressive",
    label: "Progressive",
    file: "progressive.mp4",
    url: progressiveUrl,
    about: "A normal MP4 with fast start: ftyp, a moov with full sample tables for a video and an audio track, then one mdat."
  },
  {
    id: "fragmented",
    label: "Fragmented",
    file: "fragmented.mp4",
    url: fragmentedUrl,
    about: "A fragmented MP4: a moov with mvex and empty sample tables, sidx indexes, then four one-second moof + mdat fragments."
  },
  {
    id: "encrypted",
    label: "Encrypted",
    file: "encrypted.mp4",
    url: encryptedUrl,
    about: "CENC-encrypted video with a pssh, an encv sample entry with sinf/tenc, and senc/saiz/saio in the fragment. Test key only."
  }
];

const PAGE = 200;

const lessonTitles = new Map(lessons.map((lesson) => [lesson.slug, lesson.title]));

function bytes(n) {
  const exact = `${n.toLocaleString("en-US")} bytes`;
  if (n < 1024 * 1024) return exact;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 2 : 1)} MB (${exact})`;
}

function nodeName(node) {
  if (node.type === "file") return node.name;
  if (node.type === "!err") return "Unreadable bytes";
  return describe(node.type)?.name ?? "";
}

// Show the moov and its tracks opened by default; everything else starts closed.
function defaultExpanded(root) {
  const open = new Set([root]);
  const moov = find(root, "moov");
  if (moov) {
    open.add(moov);
    for (const child of moov.children ?? []) if (child.type === "trak") open.add(child);
  }
  return open;
}

async function load(getBlob, name) {
  try {
    const root = await parseFile(await getBlob(), name);
    return { status: "ready", root };
  } catch (error) {
    return { status: "error", error: error.message, name };
  }
}

function fetchSample(sample) {
  return async () => {
    const response = await fetch(sample.url);
    if (!response.ok) throw new Error(`Could not load the sample file (HTTP ${response.status}).`);
    return response.blob();
  };
}

export function BoxInspector() {
  const [source, setSource] = useState({ kind: "sample", id: samples[0].id });
  const [state, setState] = useState({ status: "loading" });
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(() => new Set());
  const [dragging, setDragging] = useState(false);
  const loadId = useRef(0);
  const fileInput = useRef(null);

  // Parsing is async; a newer request (another sample or file) wins over an older one.
  function run(getBlob, name) {
    const id = ++loadId.current;
    load(getBlob, name).then((result) => {
      if (id !== loadId.current) return;
      setState(result);
      setSelected(result.root ?? null);
      setExpanded(result.root ? defaultExpanded(result.root) : new Set());
    });
  }

  useEffect(() => {
    run(fetchSample(samples[0]), samples[0].file);
  }, []);

  function openSample(sample) {
    setSource({ kind: "sample", id: sample.id });
    setState({ status: "loading" });
    run(fetchSample(sample), sample.file);
  }

  function openFile(file) {
    if (!file) return;
    setSource({ kind: "file", name: file.name });
    setState({ status: "loading" });
    run(async () => file, file.name);
  }

  function select(node) {
    setSelected(node);
    setExpanded((current) => {
      const next = new Set(current);
      for (const item of pathOf(node).slice(0, -1)) next.add(item);
      return next;
    });
  }

  function toggle(node) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(node)) next.delete(node);
      else next.add(node);
      return next;
    });
  }

  const activeSample = source.kind === "sample" ? samples.find((sample) => sample.id === source.id) : null;

  return (
    <div
      className={`box-inspector${dragging ? " is-dragging" : ""}`}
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
        <div className="bi-samples" role="group" aria-label="Sample files">
          <span className="bi-toolbar-label">Sample</span>
          {samples.map((sample) => (
            <button
              key={sample.id}
              type="button"
              aria-pressed={source.kind === "sample" && source.id === sample.id}
              onClick={() => openSample(sample)}
            >
              {sample.label}
            </button>
          ))}
        </div>
        <div className="bi-open">
          <button type="button" className="primary" onClick={() => fileInput.current?.click()}>
            <FolderOpen size={18} /> Open your own file
          </button>
          <input
            ref={fileInput}
            type="file"
            hidden
            onChange={(event) => {
              openFile(event.target.files[0]);
              event.target.value = "";
            }}
          />
          <span>or drop one here. Files are read in your browser and never uploaded.</span>
        </div>
      </div>

      {activeSample && (
        <p className="bi-source">
          {activeSample.about}{" "}
          <a href={activeSample.url} download={activeSample.file}><Download size={14} /> Download {activeSample.file}</a>
        </p>
      )}

      {dragging && <div className="bi-drop-hint" aria-hidden="true">Drop an MP4 file to inspect it</div>}

      {state.status === "loading" && (
        <p className="bi-status"><LoaderCircle size={18} className="bi-spin" /> Reading boxes…</p>
      )}
      {state.status === "error" && (
        <p className="bi-status bi-error" role="alert"><TriangleAlert size={18} /> {state.name}: {state.error}</p>
      )}
      {state.status === "ready" && selected && (
        <div className="bi-panes">
          <nav className="bi-tree" aria-label="Box tree">
            <TreeNode node={state.root} selected={selected} expanded={expanded} onSelect={select} onToggle={toggle} />
          </nav>
          <section className="bi-detail" aria-live="polite">
            {selected.type === "file" ? (
              <FileDetail root={selected} onSelect={select} />
            ) : (
              <BoxDetail key={`${selected.offset}-${selected.depth}`} node={selected} onSelect={select} />
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function TreeNode({ node, selected, expanded, onSelect, onToggle }) {
  const hasChildren = Boolean(node.children?.length);
  const open = expanded.has(node);
  const isSelected = node === selected;
  const rowRef = useRef(null);

  useEffect(() => {
    if (isSelected) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isSelected]);

  const label = node.type === "file" ? node.name : node.type === "!err" ? "????" : node.type;

  return (
    <li className="bi-tree-item">
      <div ref={rowRef} className={`bi-tree-row${isSelected ? " selected" : ""}${node.error ? " has-error" : ""}`}>
        {hasChildren ? (
          <button
            type="button"
            className="bi-tree-toggle"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
            onClick={() => onToggle(node)}
          >
            <ChevronRight size={14} />
          </button>
        ) : (
          <span className="bi-tree-toggle" />
        )}
        <button type="button" className="bi-tree-select" aria-current={isSelected ? "true" : undefined} onClick={() => onSelect(node)}>
          <code>{label}</code>
          <span className="bi-tree-name">{node.type === "file" ? "" : nodeName(node)}</span>
          {node.error && <TriangleAlert size={14} className="bi-tree-warn" aria-label="problem" />}
          <span className="bi-tree-size">{node.size.toLocaleString("en-US")}</span>
        </button>
      </div>
      {hasChildren && open && (
        <ul>
          {node.children.map((child) => (
            <TreeNode key={child.offset} node={child} selected={selected} expanded={expanded} onSelect={onSelect} onToggle={onToggle} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Breadcrumb({ node, onSelect }) {
  const path = pathOf(node);
  return (
    <ol className="bi-breadcrumb" aria-label="Box path">
      {path.map((item, i) => (
        <li key={`${item.offset}-${item.depth}`}>
          {i < path.length - 1 ? (
            <button type="button" onClick={() => onSelect(item)}>{item.type === "file" ? item.name : item.type}</button>
          ) : (
            <span aria-current="true">{item.type}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

function LessonLink({ slug }) {
  if (!slug || !lessonTitles.has(slug)) return null;
  return (
    <p className="bi-lesson">
      Covered in <a href={lessonHref(slug)}>{lessonTitles.get(slug)}</a>
    </p>
  );
}

function ChildList({ node, onSelect, title = "Contains" }) {
  if (!node.children?.length) return null;
  return (
    <div className="bi-children">
      <h3>{title}</h3>
      <ul>
        {node.children.map((child) => (
          <li key={child.offset}>
            <button type="button" onClick={() => onSelect(child)}>
              <code>{child.type === "!err" ? "????" : child.type}</code> {nodeName(child)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BoxDetail({ node, onSelect }) {
  const decoded = useMemo(() => decodeBox(node), [node]);
  const info = describe(node.type);

  return (
    <article className="bi-box">
      <Breadcrumb node={node} onSelect={onSelect} />
      <header>
        <h2><code>{node.type === "!err" ? "????" : node.type}</code> {nodeName(node)}</h2>
        <dl className="bi-meta">
          <div><dt>Offset</dt><dd>{node.offset.toLocaleString("en-US")}</dd></div>
          <div><dt>Size</dt><dd>{bytes(node.size)}</dd></div>
          {node.headerSize > 0 && <div><dt>Header</dt><dd>{node.headerSize} bytes{node.headerSize === 16 ? " (64-bit size)" : ""}</dd></div>}
          {decoded.version !== undefined && <div><dt>Version</dt><dd>{decoded.version}</dd></div>}
          {decoded.flags !== undefined && <div><dt>Flags</dt><dd>{decoded.flagNames ?? `0x${decoded.flags.toString(16).padStart(6, "0")}`}</dd></div>}
        </dl>
      </header>

      {info ? <p className="bi-about">{info.about}</p> : node.type !== "!err" && <p className="bi-about">There is no description for <code>{node.type}</code> yet. Its size and position are shown; its contents are not decoded.</p>}
      <LessonLink slug={info?.lesson} />
      {node.uuid && <p className="bi-about">Extended type: <code>{node.uuid}</code></p>}

      {node.error && <p className="bi-status bi-error"><TriangleAlert size={18} /> {node.error}</p>}
      {node.payloadNotRead && node.type !== "mdat" && !node.error && <p className="bi-note">The contents of this box are not read: players skip it.</p>}
      {decoded.error && <p className="bi-status bi-error"><TriangleAlert size={18} /> {decoded.error}</p>}

      {decoded.fields.length > 0 && (
        <table className="bi-fields">
          <thead>
            <tr><th scope="col">Field</th><th scope="col">Value</th><th scope="col">Meaning</th></tr>
          </thead>
          <tbody>
            {decoded.fields.map((field, i) => (
              <tr key={`${field.name}-${i}`}>
                <th scope="row"><code>{field.name}</code></th>
                <td className="bi-value">{field.value}</td>
                <td>{field.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <ChildList node={node} onSelect={onSelect} />
      {decoded.table && <EntryTable table={decoded.table} />}
    </article>
  );
}

function EntryTable({ table }) {
  const [limit, setLimit] = useState(PAGE);
  const { rows, error } = useMemo(() => table.rows(limit), [table, limit]);
  if (!table.count) return <p className="bi-note">No entries.</p>;
  return (
    <div className="bi-entries">
      <h3>Entries <span>{table.count.toLocaleString("en-US")}</span></h3>
      <div className="bi-table-scroll">
        <table>
          <thead>
            <tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="bi-status bi-error"><TriangleAlert size={18} /> {error}</p>}
      {!error && rows.length < table.count && (
        <button type="button" className="secondary" onClick={() => setLimit((n) => n + PAGE)}>
          Show {Math.min(PAGE, table.count - rows.length).toLocaleString("en-US")} more of {(table.count - rows.length).toLocaleString("en-US")} remaining
        </button>
      )}
    </div>
  );
}

function FileDetail({ root, onSelect }) {
  const summary = useMemo(() => summarise(root), [root]);
  return (
    <article className="bi-box">
      <header>
        <h2>{root.name}</h2>
        <dl className="bi-meta">
          <div><dt>Size</dt><dd>{bytes(root.size)}</dd></div>
          <div><dt>Top-level boxes</dt><dd>{root.children.length}</dd></div>
          {summary.duration && <div><dt>Duration</dt><dd>{summary.duration}</dd></div>}
          {summary.fragments > 0 && <div><dt>Fragments</dt><dd>{summary.fragments}</dd></div>}
        </dl>
      </header>
      <p className="bi-about">{summary.layout}</p>
      {summary.problems.map((problem) => (
        <p key={problem} className="bi-status bi-error"><TriangleAlert size={18} /> {problem}</p>
      ))}
      <p className="bi-note">Pick a box in the tree to see what it is for and what it contains.</p>

      {summary.tracks.length > 0 && (
        <div className="bi-entries">
          <h3>Tracks</h3>
          <div className="bi-table-scroll">
            <table>
              <thead>
                <tr><th scope="col">ID</th><th scope="col">Kind</th><th scope="col">Codec string</th><th scope="col">Format</th><th scope="col">Timescale</th><th scope="col">Duration</th>{summary.tracks.some((t) => t.encryption) && <th scope="col">Encryption</th>}</tr>
              </thead>
              <tbody>
                {summary.tracks.map((track) => (
                  <tr key={track.id}>
                    <td><button type="button" className="bi-link" onClick={() => onSelect(track.trak)}>{track.id}</button></td>
                    <td>{track.kind}</td>
                    <td><code>{track.codec}</code></td>
                    <td>{track.details}</td>
                    <td>{track.timescale?.toLocaleString("en-US")}</td>
                    <td>{track.duration}</td>
                    {summary.tracks.some((t) => t.encryption) && <td>{track.encryption}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <dl className="bi-facts">
        {summary.brands && <div><dt>Brands</dt><dd>{summary.brands.join(", ")}</dd></div>}
        {summary.pssh.length > 0 && <div><dt>DRM systems (pssh)</dt><dd>{summary.pssh.join(", ")}</dd></div>}
      </dl>

      <ChildList node={root} onSelect={onSelect} title="Top-level boxes" />
    </article>
  );
}
