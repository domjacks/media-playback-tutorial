import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { lessons } from "./lessons/index.js";
import { tools } from "./tools/index.js";
import { parseRoute, routeHref } from "./lib/router.js";
import { siteName } from "./site/site.js";
import { TopNav } from "./site/TopNav.jsx";
import { Home } from "./pages/Home.jsx";
import { Learn } from "./pages/Learn.jsx";
import { ToolPage, ToolsIndex } from "./pages/Tools.jsx";
import "./styles.css";

const slugs = { lessonSlugs: lessons.map((lesson) => lesson.slug), toolSlugs: tools.map((tool) => tool.slug) };
const currentRoute = () => parseRoute(location.hash, slugs);

function pageTitle(route) {
  if (route.page === "learn") return `${lessons.find((lesson) => lesson.slug === route.slug).title} · ${siteName}`;
  if (route.page === "tool") return `${tools.find((tool) => tool.slug === route.slug).title} · ${siteName}`;
  if (route.page === "tools") return `Tools · ${siteName}`;
  return siteName;
}

function App() {
  const [route, setRoute] = useState(currentRoute);
  const href = routeHref(route);

  useEffect(() => {
    const onHashChange = () => setRoute(currentRoute());
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  }, []);

  // Rewrite old or incomplete URLs (#/mse-basics, #/learn) to their canonical form.
  useEffect(() => {
    if (route.redirect && location.hash !== href) history.replaceState(null, "", href);
  }, [route.redirect, href]);

  const title = pageTitle(route);
  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [href]);

  return (
    <>
      <TopNav route={route} />
      {route.page === "home" && <Home />}
      {route.page === "learn" && <Learn slug={route.slug} />}
      {route.page === "tools" && <ToolsIndex />}
      {route.page === "tool" && <ToolPage slug={route.slug} />}
      <footer className="site-footer">Created by Dom Jackson</footer>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
