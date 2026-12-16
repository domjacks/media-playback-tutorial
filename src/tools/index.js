import { Boxes } from "lucide-react";
import { BoxInspector } from "./box-inspector/BoxInspector.jsx";

// Every tool on the site. The Tools menu, the tools index and the home page read this list.
export const tools = [
  {
    slug: "box-inspector",
    title: "Box Inspector",
    summary: "Open an MP4 and click through its boxes to see what each one is for and what it contains.",
    Icon: Boxes,
    Component: BoxInspector
  }
];
