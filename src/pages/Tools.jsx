import React from "react";
import { tools } from "../tools/index.js";
import { ToolCards } from "./Home.jsx";

export function ToolsIndex() {
  return (
    <main className="site-page">
      <header className="page-head">
        <div className="lesson-kicker">Tools</div>
        <h1>Tools</h1>
        <p>Browser tools for looking inside media. Files you open are read on your own machine and are not uploaded.</p>
      </header>
      <ToolCards />
    </main>
  );
}

export function ToolPage({ slug }) {
  const tool = tools.find((item) => item.slug === slug);
  const { Component } = tool;
  return (
    <main className="site-page tool-page">
      <header className="page-head">
        <div className="lesson-kicker"><tool.Icon size={18} /> Tools</div>
        <h1>{tool.title}</h1>
        <p>{tool.summary}</p>
      </header>
      <Component />
    </main>
  );
}
