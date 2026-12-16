import { Boxes, ListTree, Tags } from "lucide-react";
import { BoxInspector } from "./box-inspector/BoxInspector.jsx";
import { CodecString } from "./codec-string/CodecString.jsx";
import { DashViewer } from "./dash-viewer/DashViewer.jsx";

// Every tool on the site. The Tools menu, the tools index and the home page read this list.
export const tools = [
  {
    slug: "box-inspector",
    title: "Box Inspector",
    summary: "Open an MP4 and click through its boxes to see what each one is for and what it contains.",
    Icon: Boxes,
    Component: BoxInspector
  },
  {
    slug: "codec-string",
    title: "Codec String Decoder",
    summary: "Paste a codec string such as avc1.64001f or a full MIME type to see what each part means and whether this browser can play it.",
    Icon: Tags,
    Component: CodecString
  },
  {
    slug: "dash-viewer",
    title: "DASH Manifest Viewer",
    summary: "Open or paste an MPD to see its Periods, quality ladders, segment URLs and DRM signalling, with checks for common mistakes.",
    Icon: ListTree,
    Component: DashViewer
  }
];
