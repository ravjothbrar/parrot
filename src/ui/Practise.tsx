import { useEffect, useMemo, useRef, useState } from "react"
import { addSample, deck, rate, scope, scoped } from "../app/deck"
import { useKeys } from "../app/keys"
import { parts, type Item } from "../lib/cards"
import { GRADE_NAMES, GRADES, nextDue, preview, queue, Rating, span, type Grade } from "../lib/schedule"
import { useStore } from "../lib/store"
import { Line } from "./CardView"
import { useKeepFocus } from "./focus"
import { Scope } from "./Scope"

export function Practise() {
  const d = useStore(deck), chosen = useStore(scope)
  const { reviews } = d
  const cards = useMemo(() => scoped(d, chosen), [d, chosen])
  const [now, setNow] = useState(Date.now)
  // Cards in short learning steps become due while the page is open.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  const left = useMemo(() => queue(cards, reviews, Math.max(now, Date.now())), [cards, reviews, now])
  // A card that falls due while you are answering another one waits its turn.
  const held = useRef("")
  const visit = (i: Item) => `${i.key}:${reviews[i.key]?.reps ?? 0}`
  const item = left.find(i => visit(i) === held.current) ?? left[0]
  held.current = item ? visit(item) : ""

  if (!d.cards.length) return <p className="quiet lead">Nothing to practise yet. <a href="#cards">Make some cards</a> or <button onClick={addSample}>add a sample deck</button>.</p>
  if (!item) {
    const next = nextDue(cards, reviews)
    return <><Scope /><p className="question">{cards.length ? "Done for now." : "No cards here yet."}</p><p className="quiet">{next && `Next card in ${span(next - Date.now())}. `}<a href="#tutor">Talk it through with the tutor</a></p></>
  }
  return <><Scope /><Review key={visit(item)} item={item} left={left.length} /></>
}

function Review({ item, left }: { item: Item; left: number }) {
  const { card } = item
  const steps = card.type === "multi" ? card.lines.length : 1
  const [shown, setShown] = useState(0)
  const open = shown >= steps
  const { reviews } = useStore(deck)
  const due = useMemo(() => preview(reviews, item.key), [reviews, item.key])
  const controls = useKeepFocus<HTMLDivElement>()
  const reveal = () => setShown(s => s + 1)
  const grade = (g: Grade) => rate(item.key, g)

  useKeys(key => {
    if (key === " " || key === "Enter") return open ? grade(Rating.Good) : reveal()
    if (key >= "1" && key <= "4" && open) return grade(GRADES[Number(key) - 1]!)
    return false
  })
  return (
    <div className="review">
      <div role="status"><Face item={item} shown={shown} /></div>
      <div className="controls" ref={controls} tabIndex={-1}>
        {open
          ? GRADES.map((g, i) => (
              <button key={g} className="grade" onClick={() => grade(g)} aria-keyshortcuts={`${i + 1}`}>{GRADE_NAMES[g]}<small>{span(due[g] - Date.now())}</small></button>
            ))
          : <><button className="primary" onClick={reveal}>{steps > 1 ? (shown ? "Next line" : "Show first line") : "Show answer"}</button>
              {steps > 1 && <button onClick={() => setShown(steps)}>Show all</button>}<span className="keys">or press space</span></>}
      </div>
      <p className="quiet count">{left} left</p>
    </div>
  )
}

/** The question, and as much of the answer as has been revealed. */
export function Face({ item: { card, term }, shown }: { item: Item; shown: number }) {
  if (card.type === "cloze") {
    return (
      <p className="question">
        {parts(card.text).map((p, i) => (p.blank && p.text === term
          ? <span key={i} className={shown ? "gap open" : "gap"} role={shown ? undefined : "img"} aria-label={shown ? undefined : "blank"}><span aria-hidden={!shown}>{p.text}</span></span>
          : <span key={i}>{p.text}</span>))}
      </p>
    )
  }
  return (
    <>
      <p className="question">{card.front}</p>
      {card.type === "single"
        ? <p className={shown ? "answer" : "answer hidden"} aria-hidden={!shown}>{card.back}</p>
        : <ul className="answer branch">{card.lines.map((l, i) => <Line key={i} line={l} className={i < shown ? "" : "hidden"} aria-hidden={i >= shown} />)}</ul>}
    </>
  )
}
