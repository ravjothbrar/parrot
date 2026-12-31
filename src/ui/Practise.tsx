import { useEffect, useMemo, useRef, useState } from "react"
import { ears } from "../ai/ears"
import { addSample, deck, rate, scope, scoped } from "../app/deck"
import { useKeys } from "../app/keys"
import { checkTyped, doneSpeaking, marking, sayAnswer, stopMarking } from "../app/marking"
import { parts, type Item } from "../lib/cards"
import { GRADE_NAMES, GRADES, nextDue, preview, queue, Rating, span, type Grade } from "../lib/schedule"
import { useStore } from "../lib/store"
import { Line } from "./CardView"
import { NeedsGemma } from "./NeedsGemma"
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
  return <><Scope /><NeedsGemma place="practise" /><Review key={visit(item)} visit={visit(item)} item={item} left={left.length} /></>
}

function Review({ item, left, visit }: { item: Item; left: number; visit: string }) {
  const { card } = item
  const steps = card.type === "multi" ? card.lines.length : 1
  const [shown, setShown] = useState(0)
  const all = useStore(marking), e = useStore(ears)
  const m = all.visit === visit ? all : null, phase = m?.phase ?? "idle"
  // Once you have answered, there is nothing left to hide.
  const answered = phase === "checking" || phase === "done"
  const open = answered || shown >= steps
  const suggested = m?.mark?.grade
  const { reviews } = useStore(deck)
  const due = useMemo(() => preview(reviews, item.key), [reviews, item.key])
  const controls = useKeepFocus<HTMLDivElement>()
  const reveal = () => setShown(s => s + 1)
  const grade = (g: Grade) => rate(item.key, g)
  const speak = () => void sayAnswer(visit, item)
  useEffect(() => stopMarking, [])

  useKeys(key => {
    const go = key === " " || key === "Enter"
    if (phase === "starting" || phase === "listening") return key === "Escape" ? stopMarking() : go ? (phase === "listening" ? doneSpeaking() : stopMarking()) : false
    if (key >= "1" && key <= "4" && open) return grade(GRADES[Number(key) - 1]!)
    // While your words are being compared, a hasty press must not grade the card.
    if (go) return phase === "checking" ? undefined : open ? grade(suggested ?? Rating.Good) : reveal()
    if (key === "s" && !open) return speak()
    return false
  })
  return (
    <div className="review">
      <div role="status"><Face item={item} shown={answered ? Infinity : shown} /></div>
      {(phase === "starting" || phase === "listening" || answered) && (
        <div className="mark" role="status">
          {m!.said && <p className="said">{answered ? `You said: ${m!.said}` : m!.said}</p>}
          {phase === "starting" && <p className="quiet pulse">{e.status === "loading" ? `Loading speech recognition, ${Math.round(e.progress * 100)}%` : "Waiting for the microphone"}</p>}
          {phase === "listening" && !m!.said && <p className="quiet pulse">Listening</p>}
          {phase === "checking" && <p className="quiet pulse">Comparing with the card</p>}
          {m!.mark && <p className="reply">{m!.mark.note || m!.mark.title}</p>}
        </div>
      )}
      <div className={suggested ? "controls grades marked" : open ? "controls grades" : "controls"} ref={controls} tabIndex={-1}>
        {open
          ? <>{GRADES.map((g, i) => (
              <button key={g} className={g === suggested ? "grade suggested" : "grade"} onClick={() => grade(g)} aria-keyshortcuts={g === suggested ? `${i + 1} Space` : `${i + 1}`}>{GRADE_NAMES[g]}<small>{span(due[g] - Date.now())}</small></button>
            ))}{suggested && <span className="keys">Space to confirm</span>}</>
          : phase === "starting" || phase === "listening"
          ? <>{phase === "listening" && <button className="primary" onClick={doneSpeaking}><i className="live" />Done</button>}<button onClick={stopMarking}>Cancel</button></>
          : <><button className="primary" onClick={reveal}>{steps > 1 ? (shown ? "Next line" : "Show first line") : "Show answer"}</button>
              {steps > 1 && <button onClick={() => setShown(steps)}>Show all</button>}<span className="keys">or press space</span></>}
      </div>
      {!open && phase === "idle" && <Answer onSpeak={speak} onType={said => void checkTyped(visit, item, said)} />}
      {m?.error && <p className="error" role="alert">{m.error}</p>}
      <p className="quiet count">{left} left</p>
    </div>
  )
}

/** Your own answer, to be compared with the card. */
function Answer({ onSpeak, onType }: { onSpeak: () => void; onType: (said: string) => void }) {
  const [text, setText] = useState("")
  return (
    <form className="compose own" onSubmit={e => { e.preventDefault(); if (text.trim()) { (document.activeElement as HTMLElement | null)?.blur(); onType(text.trim()) } }}>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Type your answer to have it graded" aria-label="Your answer" autoComplete="off" onKeyDown={e => { if (e.key === "Escape") e.currentTarget.blur() }} />
      <button type="button" onClick={onSpeak} title="Or press S">Say it</button>
    </form>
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
