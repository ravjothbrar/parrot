import { useEffect, useLayoutEffect, useState } from "react"
import { saveError, undo, undoRemoval } from "../app/deck"
import { dictation, stopDictation } from "../app/dictate"
import { stopTutor } from "../app/tutoring"
import { useStore } from "../lib/store"
import { Document } from "./Document"
import { Library } from "./Library"
import { ModelStatus } from "./ModelStatus"
import { Parrot } from "./Parrot"
import { Practise } from "./Practise"
import { Tutor } from "./Tutor"

const TABS = { cards: ["Cards", Library], practise: ["Practise", Practise], tutor: ["Tutor", Tutor] } as const
export type Tab = keyof typeof TABS
/** The address after #: a tab, and in Cards perhaps an open document and a card to show in it, as in #cards/1a2b3c4d/5e6f7a8b. */
function current(): { tab: Tab; doc: string; card: string } {
  const [tab = "", doc = "", card = ""] = location.hash.slice(1).split("/")
  return tab in TABS ? { tab: tab as Tab, doc, card } : { tab: "cards", doc: "", card: "" }
}

export function App() {
  const [{ tab, doc, card }, setPlace] = useState(current)
  useEffect(() => {
    const follow = () => setPlace(current())
    addEventListener("hashchange", follow)
    return () => removeEventListener("hashchange", follow)
  }, [])
  useLayoutEffect(() => {
    const found = card && document.getElementById(`card-${card}`)
    if (!found) { scrollTo(0, 0); return }
    found.scrollIntoView({ block: "center" })
    found.classList.add("found")
  }, [tab, doc, card])
  // The microphone never stays on in a place you have left.
  useEffect(() => { if (!doc || dictation.get().doc !== doc) stopDictation(); if (tab !== "tutor") stopTutor() }, [tab, doc])
  // After a mouse click the keyboard goes back to the page, so space keeps meaning the same thing. Tabbing is unaffected.
  useEffect(() => {
    const release = (e: MouseEvent) => { if (e.detail) (e.target as HTMLElement).closest<HTMLElement>("button, a")?.blur() }
    addEventListener("click", release)
    return () => removeEventListener("click", release)
  }, [])
  const Page = TABS[tab][1]

  return (
    <div className="page">
      <header>
        <h1>Parrot</h1>
        <Parrot tab={tab} />
      </header>
      <div className="sidebar">
        <nav aria-label="Sections">
          {Object.entries(TABS).map(([id, [name]]) => (
            <a key={id} href={`#${id}`} aria-current={id === tab ? "page" : undefined}>{name}</a>
          ))}
        </nav>
        <ModelStatus />
      </div>
      <main key={`${tab}/${doc}`}>{tab === "cards" && doc ? <Document id={doc} /> : <Page />}</main>
      <footer>Made by <a href="https://ravjothbrar.com/">Ravjoth Brar</a></footer>
      <Notice />
    </div>
  )
}

function Notice() {
  const removed = useStore(undo)
  const full = useStore(saveError)
  return (
    <div className="notice" role="status">
      {full ? <span>This browser is out of space, so new changes aren't saved.</span>
        : removed && <><span>{removed.label}</span><button onClick={undoRemoval}>Undo</button></>}
    </div>
  )
}
