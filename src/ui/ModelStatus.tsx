import { gemma, loadGemma, MODEL_GB } from "../ai/gemma"
import { useStore } from "../lib/store"

/** The one large download, always in the same place, and never started without being asked for. */
export function ModelStatus() {
  const g = useStore(gemma)
  return (
    <aside className="model" aria-label="Language model">
      <span>Gemma 4 E2B</span>
      <Detail g={g} />
    </aside>
  )
}

function Detail({ g }: { g: ReturnType<typeof gemma.get> }) {
  switch (g.status) {
    case "ready": return <small>Running on this device</small>
    case "warming": return <small>Warming up</small>
    case "loading": return <small>{g.cached ? "Opening" : `${(g.progress * Number(MODEL_GB)).toFixed(1)} of ${MODEL_GB} GB`}</small>
    case "absent": return <button onClick={loadGemma}>Download once, {MODEL_GB} GB</button>
    case "failed": return <><small>{g.reason}</small><button onClick={loadGemma}>Try again</button></>
    case "unsupported": return <small>{g.reason}</small>
    default: return <small>Checking</small>
  }
}
