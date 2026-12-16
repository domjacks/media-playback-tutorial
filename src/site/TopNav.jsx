import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Play } from "lucide-react";
import { tools } from "../tools/index.js";
import { toolHref } from "../lib/router.js";
import { siteName } from "./site.js";

export function TopNav({ route }) {
  const section = route.page === "tool" || route.page === "tools" ? "tools" : route.page;

  return (
    <header className="top-nav">
      <a className="brand" href="#/">
        <span className="brand-mark"><Play size={18} fill="currentColor" /></span>
        <span className="brand-name">{siteName}</span>
      </a>
      <nav className="top-nav-links" aria-label="Site">
        <a href="#/" aria-current={section === "home" ? "page" : undefined}>Home</a>
        <a href="#/learn" aria-current={section === "learn" ? "page" : undefined}>Learn</a>
        <ToolsMenu active={section === "tools"} currentTool={route.page === "tool" ? route.slug : null} />
      </nav>
    </header>
  );
}

function ToolsMenu({ active, currentTool }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  // Close on navigation (including Back), on a click or focus outside the menu, and on Escape.
  const navKey = `${active}:${currentTool}`;
  const [seenNavKey, setSeenNavKey] = useState(navKey);
  if (seenNavKey !== navKey) {
    setSeenNavKey(navKey);
    if (open) setOpen(false);
  }

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("focusin", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("focusin", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="tools-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={active ? "active" : undefined}
        aria-expanded={open}
        aria-controls="tools-menu-list"
        onClick={() => setOpen((value) => !value)}
      >
        Tools <ChevronDown size={16} className="tools-menu-chevron" />
      </button>
      {open && (
        <ul id="tools-menu-list" className="tools-menu-list">
          {tools.map(({ slug, title, summary, Icon }) => (
            <li key={slug}>
              <a
                href={toolHref(slug)}
                aria-current={slug === currentTool ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                <Icon size={18} />
                <span>
                  <strong>{title}</strong>
                  <small>{summary}</small>
                </span>
              </a>
            </li>
          ))}
          <li className="tools-menu-all">
            <a href="#/tools" onClick={() => setOpen(false)}>All tools</a>
          </li>
        </ul>
      )}
    </div>
  );
}
