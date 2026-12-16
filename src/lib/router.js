// Hash routes for the site:
//   #/                     home
//   #/learn                first lesson
//   #/learn/<lesson-slug>  a lesson
//   #/tools                tools index
//   #/tools/<tool-slug>    a tool; a tool may read a query after it, as in
//                          #/tools/codec-string?codecs=avc1.64001f
// Before the site had a top level, lessons lived at #/<lesson-slug>. Those links
// still work: they are rewritten to #/learn/<lesson-slug>.

export function parseRoute(hash, { lessonSlugs, toolSlugs }) {
  const parts = hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  const [top, slug] = parts;

  if (!top) return { page: "home" };
  if (top === "learn") {
    return lessonSlugs.includes(slug) ? { page: "learn", slug } : { page: "learn", slug: lessonSlugs[0], redirect: true };
  }
  if (top === "tools") {
    if (!slug) return { page: "tools" };
    return toolSlugs.includes(slug) ? { page: "tool", slug } : { page: "tools", redirect: true };
  }
  if (parts.length === 1 && lessonSlugs.includes(top)) return { page: "learn", slug: top, redirect: true };
  return { page: "home", redirect: true };
}

export function routeHref(route) {
  switch (route.page) {
    case "learn":
      return `#/learn/${route.slug}`;
    case "tools":
      return "#/tools";
    case "tool":
      return `#/tools/${route.slug}`;
    default:
      return "#/";
  }
}

export const lessonHref = (slug) => `#/learn/${slug}`;
export function toolHref(slug, params) {
  const query = params ? new URLSearchParams(params).toString() : "";
  return `#/tools/${slug}${query ? `?${query}` : ""}`;
}

// The query part of the current hash route, for tools that take one.
export function hashParams() {
  return new URLSearchParams(location.hash.split("?")[1] ?? "");
}
