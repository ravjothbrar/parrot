import { gemma, loadGemma, MODEL_GB } from "../ai/gemma"
import { createStore, useStore } from "../lib/store"

/** What Gemma adds in each place, and what happens there without it. */
const WHY = {
  cards: ["Download Gemma to turn what you say into flashcards.", "Until then your words are saved here, but no cards are made from them."],
  practise: ["Download Gemma to have your answers graded.", "Until then they are only checked for key words."],
  tutor: ["Download Gemma for a tutor that understands you.", "Until then your answers are only checked for key words, and it can't give hints or explain."],
} as const
type Place = keyof typeof WHY

/** Put away for this visit. The download stays on offer in the sidebar. */
const dismissed = createStore<Place[]>([])

/** Says so when something works far better with Gemma, and offers to download it. Nothing is shown once it is there. */
export function NeedsGemma({ place }: { place: Place }) {
  const g = useStore(gemma), away = useStore(dismissed).includes(place)
  const [why, without] = WHY[place]
  if (g.status === "loading" && !g.cached) {
    return <div className="needs" role="note"><p><b>Gemma is downloading, {(g.progress * Number(MODEL_GB)).toFixed(1)} of {MODEL_GB} GB.</b> You can carry on meanwhile. {without}</p></div>
  }
  if (away || (g.status !== "absent" && g.status !== "failed" && g.status !== "unsupported")) return null
  return (
    <div className="needs" role="note">
      {g.status === "unsupported"
        ? <p><b>Gemma can't run in this browser.</b> {g.reason}</p>
        : <p><b>{why}</b> {g.status === "failed" ? g.reason : `It is free, runs on this device and downloads once. ${without}`}</p>}
      <div>
        {g.status !== "unsupported" && <button className="primary" onClick={loadGemma}>{g.status === "failed" ? "Try again" : `Download, ${MODEL_GB} GB`}</button>}
        <button onClick={() => dismissed.set(d => [...d, place])}>{g.status === "unsupported" ? "OK" : "Not now"}</button>
      </div>
    </div>
  )
}
