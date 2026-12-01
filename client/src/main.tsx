// Client entry point: mounts the app into #root. The HTML page and bundler are set up in a later work item.
import { createRoot } from "react-dom/client";
import { App } from "./App";

const container = document.getElementById("root");
if (container === null) {
  throw new Error("Missing #root element in index.html");
}
createRoot(container).render(<App />);
