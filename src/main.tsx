import "@fontsource-variable/figtree/index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { checkGemma } from "./ai/gemma"
import { loadAhead } from "./app/ahead"
import { startWriter } from "./app/writer"
import { App } from "./ui/App"
import { Mishap } from "./ui/Mishap"
import "./ui/style.css"

startWriter()
void checkGemma()
loadAhead()
createRoot(document.getElementById("root")!).render(<StrictMode><Mishap><App /></Mishap></StrictMode>)

// Keeps the site and the speech model on the device, so that later visits work offline.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(({ active }) => {
    // What this first page load fetched before the worker existed.
    const loaded = performance.getEntriesByType("resource").map(r => r.name).filter(u => u.startsWith(location.origin))
    active?.postMessage([location.href.split("#")[0], ...loaded])
  }).catch(() => {})
}
