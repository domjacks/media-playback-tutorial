import React from "react";
import { ArrowRight, GraduationCap, Wrench } from "lucide-react";
import { lessons, sections } from "../lessons/index.js";
import { tools } from "../tools/index.js";
import { lessonHref, toolHref } from "../lib/router.js";
import { courseName, siteName } from "../site/site.js";

export function Home() {
  return (
    <main className="site-page home">
      <header className="home-hero">
        <div className="lesson-kicker">{siteName}</div>
        <h1>How media playback works, and tools to look inside it.</h1>
        <p>
          This site covers the parts of media playback that are usually hidden: codecs and containers, MP4 boxes,
          Media Source Extensions, DASH and HLS, live streaming, DRM, subtitles and quality of experience. Work through
          the course to build a player from scratch, or use the tools to inspect real media.
        </p>
        <div className="hero-actions">
          <a className="primary" href="#/learn"><GraduationCap size={18} /> Start learning</a>
          <a className="secondary" href="#/tools"><Wrench size={18} /> Browse tools</a>
        </div>
      </header>

      <section className="home-section" aria-labelledby="home-learn">
        <div className="home-section-head">
          <h2 id="home-learn">Learn</h2>
          <a href="#/learn">Open the course <ArrowRight size={16} /></a>
        </div>
        <p>
          <strong>{courseName}</strong> is a hands-on course of {lessons.length} lessons in {sections.length} sections.
          Theory lessons explain how each piece works; practical lessons have you build it, from inspecting files
          with ffmpeg to a working adaptive player.
        </p>
        <ol className="home-course-sections">
          {sections.map((section) => (
            <li key={section.title}>
              <a href={lessonHref(section.lessons[0].slug)}>
                <strong>{section.title}</strong>
                <small>{section.lessons.length} {section.lessons.length === 1 ? "lesson" : "lessons"}</small>
              </a>
            </li>
          ))}
        </ol>
      </section>

      <section className="home-section" aria-labelledby="home-tools">
        <div className="home-section-head">
          <h2 id="home-tools">Tools</h2>
          <a href="#/tools">All tools <ArrowRight size={16} /></a>
        </div>
        <p>Browser tools for looking inside media. Files you open are read on your own machine and are not uploaded.</p>
        <ToolCards />
      </section>
    </main>
  );
}

export function ToolCards() {
  return (
    <ul className="tool-cards">
      {tools.map(({ slug, title, summary, Icon }) => (
        <li key={slug}>
          <a href={toolHref(slug)}>
            <span className="tool-card-icon"><Icon size={22} /></span>
            <strong>{title}</strong>
            <span>{summary}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
