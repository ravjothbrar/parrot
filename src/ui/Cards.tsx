import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { ears } from "../ai/ears"
import { gemma, loadGemma, MODEL_GB } from "../ai/gemma"
import { addCards, clearSkipped, deck, discardPassages, dropPending, editCard, editPending, keep, removeCard, writeByHand, SAMPLE, type Pending } from "../app/deck"
import { clearDictation, dictation, submitText, toggleDictation } from "../app/dictate"
import { useKeys } from "../app/keys"
import { retryWriting, writing } from "../app/writer"
import { formatCard, items, type Card } from "../lib/cards"
import { dueAt, span, type Reviews } from "../lib/schedule"
import { useStore } from "../lib/store"
import { useKeepFocus } from "./focus"
import { CardEditor, CardView, fit, NOTATION } from "./CardView"

export function Cards() {
  const { cards, pending, reviews } = useStore(deck)
  const [editing, setEditing] = useState<string | null>(null)
  useKeys(key => (key === " " ? toggleDictation() : false))
  const suggestions = pending.filter(p => "body" in p)
  const skipped = pending.filter(p => "skipped" in p)

  return (
    <>
      <Dictate />
      <Compose />
      <Writing />

      {suggestions.length > 0 && (
        <section aria-labelledby="suggested">
          <h2><span id="suggested">Suggested</span>
            <button onClick={() => keep(suggestions.map(p => p.id))}>Keep {suggestions.length > 1 ? `all ${suggestions.length}` : "it"}</button>
          </h2>
          <Rows>
            {suggestions.map(p => <Suggestion key={p.id} pending={p} editing={editing === p.id} setEditing={setEditing} />)}
          </Rows>
        </section>
      )}

      {skipped.length > 0 && (
        <section aria-labelledby="skipped">
          <h2><span id="skipped">Left out</span><button onClick={clearSkipped}>Clear</button></h2>
          <Rows>
            {skipped.map(p => (
              <li key={p.id}>
                {editing === p.id
                  ? <CardEditor body={p.skipped} onCancel={() => setEditing(null)} onSave={b => { editPending(p.id, b); setEditing(null) }} />
                  : <><div className="body"><p>{p.skipped}</p></div><div className="side"><button onClick={() => setEditing(p.id)}>Make a card</button></div></>}
              </li>
            ))}
          </Rows>
        </section>
      )}

      <section aria-labelledby="deck">
        <h2><span id="deck">Deck</span>{cards.length > 0 && <CopyAll cards={cards} />}</h2>
        {cards.length === 0
          ? <p className="quiet rowless">Cards you keep will be here. <button onClick={() => addCards(SAMPLE)}>Add a sample deck</button></p>
          : <Rows>
              {cards.toReversed().map(c => (
                <li key={c.id}>
                  {editing === c.id
                    ? <CardEditor body={c} onCancel={() => setEditing(null)} onSave={b => { editCard(c.id, b); setEditing(null) }} />
                    : <>
                        <div className="body"><CardView body={c} onChange={c.type === "cloze" ? b => editCard(c.id, b) : undefined} /></div>
                        <div className="side">
                          <span className="rest">{when(c, reviews)}</span>
                          <span className="actions"><button onClick={() => setEditing(c.id)}>Edit</button><button onClick={() => removeCard(c.id)}>Delete</button></span>
                        </div>
                      </>}
                </li>
              ))}
            </Rows>}
      </section>
    </>
  )
}

/** A list whose rows come and go without losing the keyboard's place. */
function Rows({ children }: { children: ReactNode }) {
  return <ul className="rows" ref={useKeepFocus<HTMLUListElement>()} tabIndex={-1}>{children}</ul>
}

function when(card: Card, reviews: Reviews): string {
  const times = items(card).map(i => dueAt(reviews, i.key))
  if (times.every(t => t === null)) return "New"
  const next = Math.min(...times.map(t => t ?? 0))
  return next <= Date.now() ? "Due" : span(next - Date.now())
}

function Suggestion({ pending: p, editing, setEditing }: { pending: Extract<Pending, { body: unknown }>; editing: boolean; setEditing: (id: string | null) => void }) {
  if (editing) return <li><CardEditor body={p.body} onCancel={() => setEditing(null)} onSave={b => { editPending(p.id, b); setEditing(null) }} /></li>
  return (
    <li className="arriving">
      <div className="body"><CardView body={p.body} onChange={b => editPending(p.id, b)} /></div>
      <div className="side">
        <button onClick={() => setEditing(p.id)}>Edit</button>
        <button onClick={() => dropPending(p.id)}>Drop</button>
        <button className="strong" onClick={() => keep([p.id])}>Keep</button>
      </div>
    </li>
  )
}

function Dictate() {
  const d = useStore(dictation), e = useStore(ears)
  const box = useRef<HTMLDivElement>(null)
  const words = d.sent || d.settled || d.draft
  useLayoutEffect(() => { box.current!.scrollTop = box.current!.scrollHeight }, [d.settled, d.draft])
  const label = { off: words ? "Talk again" : "Start talking", starting: "Cancel", on: "Stop", finishing: "Finishing" }[d.status]
  const hint = d.status === "starting"
    ? e.status === "loading" ? `Loading speech recognition, ${Math.round(e.progress * 100)}%` : "Waiting for the microphone"
    : d.status === "on" ? "Pause whenever you like." : "or press space"

  return (
    <section className="dictate" aria-label="Dictate">
      <div ref={box} className={words ? "transcript" : "transcript empty"} aria-live="off">
        {words
          ? <><span className="sent">{d.sent}</span> {d.settled} <span className="draft">{d.draft}</span></>
          : d.status === "on" ? "Listening" : "Think out loud. Get flashcards."}
      </div>
      {d.error && <p className="error" role="alert">{d.error}</p>}
      <div className="controls">
        <button className="primary" onClick={toggleDictation} aria-disabled={d.status === "finishing"}>{d.status === "on" && <i className="live" />}{label}</button>
        <span className={d.status === "off" ? "keys" : undefined}>{hint}</span>
        {d.status === "off" && words && <button onClick={clearDictation}>Clear</button>}
      </div>
    </section>
  )
}

function Compose() {
  const [text, setText] = useState("")
  const box = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => fit(box.current!), [text])
  const submit = () => {
    if (!text.trim()) return
    submitText(text)
    setText("")
  }
  const list = text.includes(">>>")
  return (
    <form className="compose" onSubmit={e => { e.preventDefault(); submit() }}>
      <textarea ref={box} rows={1} value={text} placeholder="Or type a card, or paste your notes" aria-label="Type a card or notes" aria-describedby="notation"
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          // An empty last line ends a list.
          const finished = !list || /\n\s*[-*]?\s*$/.test(text)
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (finished || e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() }
          else if (e.key === "Escape") e.currentTarget.blur()
        }} />
      <small id="notation">{list ? "One answer per line. Enter on an empty line to finish." : NOTATION}</small>
    </form>
  )
}

/** What is happening to words that are not cards yet. */
function Writing() {
  const { passages, pending } = useStore(deck), g = useStore(gemma), w = useStore(writing)
  const suggested = pending.filter(p => "body" in p).length
  if (!passages.length) return <p className="unseen" role="status">{suggested ? `${suggested} suggested` : ""}</p>
  const waiting = passages.length === 1 ? "One passage is" : `${passages.length} passages are`
  let line
  if (w.error) line = <>{w.error} <button onClick={retryWriting}>Try again</button> or <button onClick={discardPassages}>discard them</button></>
  else if (g.status === "ready") line = <span className="pulse">Writing cards</span>
  else if (g.status === "failed") line = <>{waiting} waiting. {g.reason} <button onClick={loadGemma}>Try again</button></>
  else if (g.status === "absent") line = <>{waiting} waiting for the language model. <button onClick={loadGemma}>Download it once, {MODEL_GB} GB</button></>
  else if (g.status === "unsupported") line = <>{waiting} saved, but this browser can't turn {passages.length === 1 ? "it" : "them"} into cards. <button onClick={writeByHand}>Write them by hand</button></>
  else line = <>{waiting} waiting for the language model.</>
  return <p className="writing" role="status">{line}</p>
}

function CopyAll({ cards }: { cards: Card[] }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(cards.map(formatCard).join("\n\n"))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return <button onClick={() => void copy()}>{copied ? "Copied" : "Copy as text"}</button>
}
