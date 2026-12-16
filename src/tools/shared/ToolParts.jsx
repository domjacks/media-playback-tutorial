import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Minus, TriangleAlert, X } from "lucide-react";
import { lessons } from "../../lessons/index.js";
import { lessonHref } from "../../lib/router.js";

const PAGE = 200;

const lessonTitles = new Map(lessons.map((lesson) => [lesson.slug, lesson.title]));

export function LessonLink({ slug, prefix = "Covered in" }) {
  if (!slug || !lessonTitles.has(slug)) return null;
  return (
    <p className="bi-lesson">
      {prefix} <a href={lessonHref(slug)}>{lessonTitles.get(slug)}</a>
    </p>
  );
}

// A collapsible tree for the tool panes. `describe(node)` returns
// { code, name, aside, warn } for a row; children come from node.children.
export function Tree({ root, label, selected, expanded, onSelect, onToggle, getKey, describe }) {
  return (
    <nav className="bi-tree" aria-label={label}>
      <TreeNode node={root} selected={selected} expanded={expanded} onSelect={onSelect} onToggle={onToggle} getKey={getKey} describe={describe} />
    </nav>
  );
}

function TreeNode({ node, selected, expanded, onSelect, onToggle, getKey, describe }) {
  const hasChildren = Boolean(node.children?.length);
  const open = expanded.has(node);
  const isSelected = node === selected;
  const rowRef = useRef(null);
  const row = describe(node);

  useEffect(() => {
    if (isSelected) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isSelected]);

  return (
    <li className="bi-tree-item">
      <div ref={rowRef} className={`bi-tree-row${isSelected ? " selected" : ""}${row.warn ? " has-error" : ""}`}>
        {hasChildren ? (
          <button
            type="button"
            className="bi-tree-toggle"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${row.code}`}
            onClick={() => onToggle(node)}
          >
            <ChevronRight size={14} />
          </button>
        ) : (
          <span className="bi-tree-toggle" />
        )}
        <button type="button" className="bi-tree-select" aria-current={isSelected ? "true" : undefined} onClick={() => onSelect(node)}>
          <code>{row.code}</code>
          <span className="bi-tree-name">{row.name}</span>
          {row.warn ? <TriangleAlert size={14} className="bi-tree-warn" aria-label="problem" /> : <span />}
          <span className="bi-tree-size">{row.aside}</span>
        </button>
      </div>
      {hasChildren && open && (
        <ul>
          {node.children.map((child) => (
            <TreeNode key={getKey(child)} node={child} selected={selected} expanded={expanded} onSelect={onSelect} onToggle={onToggle} getKey={getKey} describe={describe} />
          ))}
        </ul>
      )}
    </li>
  );
}

// Expanded/selected state for a Tree: selecting a node opens its ancestors.
export function revealPath(current, path) {
  const next = new Set(current);
  for (const item of path.slice(0, -1)) next.add(item);
  return next;
}

export function toggleIn(current, node) {
  const next = new Set(current);
  if (next.has(node)) next.delete(node);
  else next.add(node);
  return next;
}

export function Problem({ children }) {
  return (
    <p className="bi-status bi-error">
      <TriangleAlert size={18} /> {children}
    </p>
  );
}

// A long list shown 200 rows at a time. `table` is { columns, count, rows(limit) },
// where rows(limit) returns { rows, error }.
export function EntryTable({ table, title = "Entries" }) {
  const [limit, setLimit] = useState(PAGE);
  const { rows, error } = useMemo(() => table.rows(limit), [table, limit]);
  if (!table.count) return <p className="bi-note">No entries.</p>;
  return (
    <div className="bi-entries">
      <h3>{title} <span>{table.count.toLocaleString("en-US")}</span></h3>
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

export function Verdict({ value, yes = "Yes", no = "No" }) {
  if (value === undefined) return <span className="cs-verdict unknown"><Minus size={15} /> Not available</span>;
  return value ? (
    <span className="cs-verdict yes"><Check size={15} /> {yes}</span>
  ) : (
    <span className="cs-verdict no"><X size={15} /> {no}</span>
  );
}
