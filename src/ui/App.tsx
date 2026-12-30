import { useEffect, useState } from "react"
import { saveError, undo, undoRemoval } from "../app/deck"
import { stopDictation } from "../app/dictate"
import { stopTutor } from "../app/tutoring"
import { useStore } from "../lib/store"
import { Cards } from "./Cards"
import { ModelStatus } from "./ModelStatus"
import { Parrot } from "./Parrot"
import { Practise } from "./Practise"
import { Tutor } from "./Tutor"

const TABS = { cards: ["Cards", Cards], practise: ["Practise", Practise], tutor: ["Tutor", Tutor] } as const
export type Tab = keyof typeof TABS
const current = (): Tab => (location.hash.slice(1) in TABS ? (location.hash.slice(1) as Tab) : "cards")

export function App() {
  const [tab, setTab] = useState(current)
  useEffect(() => {
    const follow = () => setTab(current())
    addEventListener("hashchange", follow)
    return () => removeEventListener("hashchange", follow)
  }, [])
  // The microphone never stays on in a tab you have left.
  useEffect(() => { if (tab !== "cards") stopDictation(); if (tab !== "tutor") stopTutor() }, [tab])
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
      <main key={tab}><Page /></main>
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
