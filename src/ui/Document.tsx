import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { ears } from "../ai/ears"
import { gemma } from "../ai/gemma"
import { changeDoc, clearSkipped, deck, discardPassages, dropPending, editCard, editPending, keep, removeCard, removeDoc, writeByHand, type Pending } from "../app/deck"
import { clearDictation, dictation, submitText, toggleDictation } from "../app/dictate"
import { useKeys } from "../app/keys"
import { retryWriting, writing } from "../app/writer"
import { formatCard, items, type Card } from "../lib/cards"
import { insert, type Kind } from "../lib/insert"
import { dueAt, span, type Reviews } from "../lib/schedule"
import { useStore } from "../lib/store"
import { CardEditor, CardView, fit, NOTATION, tabToAnswer } from "./CardView"
import { drag, nudge } from "./drag"
import { bring } from "./bring"
import { NeedsGemma } from "./NeedsGemma"
import { useKeepFocus } from "./focus"

/** One document: its cards in order, a line to write the next one on, and the bar that helps to write it. */
export function Document({ id }: { id: string }) {
  const { docs, folders, reviews, ...all } = useStore(deck)
  const [editing, setEditing] = useState<string | null>(null)
  const doc = docs.find(x => x.id === id)
  useKeys(key => (key === " " && doc ? toggleDictation(id) : false))
  if (!doc) return <p className="quiet lead">This document is gone. <a href="#cards">See the others</a>.</p>

  const cards = all.cards.filter(c => c.doc === id), pending = all.pending.filter(p => p.doc === id)
  const order = cards.map(c => c.id)
  const suggestions = pending.filter(p => "body" in p)
  const skipped = pending.filter(p => "skipped" in p)

  return (
    <div className="document">
      <div className="crumbs">
        <a href="#cards">All folders</a>
        <select value={doc.folder} aria-label="Folder" onChange={e => changeDoc(id, { folder: e.target.value })}>
          {folders.map(f => <option key={f.id} value={f.id}>{f.name || "Untitled folder"}</option>)}
        </select>
        {cards.length > 0 && <CopyAll cards={cards} />}
        <button onClick={() => { removeDoc(id); location.hash = "cards" }}>Delete</button>
      </div>
      <input className="title" value={doc.name} placeholder="Untitled" aria-label="Document name" autoFocus={!doc.name && dictation.get().status === "off"}
        onChange={e => changeDoc(id, { name: e.target.value })}
        onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); composer()?.focus() } else if (e.key === "Escape") e.currentTarget.blur() }} />

      {cards.length > 0 && (
        <Rows label="Cards">
          {cards.map(c => (
            <li key={c.id} id={`card-${c.id}`}>
              {editing === c.id
                ? <CardEditor body={c} onCancel={() => setEditing(null)} onSave={b => { editCard(c.id, b); setEditing(null) }} />
                : <>
                    {cards.length > 1 && <button className="grip" aria-label="Move card" title="Drag to move, or use the arrow keys" onPointerDown={e => drag(e, order, c.id)} onKeyDown={e => nudge(e, order, c.id)} />}
                    <div className="body"><CardView body={c} onChange={c.type === "cloze" ? b => editCard(c.id, b) : undefined} /></div>
                    <div className="side">
                      <span className="rest">{when(c, reviews)}</span>
                      <span className="actions"><button onClick={() => setEditing(c.id)}>Edit</button><button onClick={() => removeCard(c.id)}>Delete</button></span>
                    </div>
                  </>}
            </li>
          ))}
        </Rows>
      )}
      <Compose doc={id} count={cards.length} />
      <VoiceNeedsGemma doc={id} />
      <Transcript doc={id} />
      <Writing doc={id} suggested={suggestions.length} />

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
          <h2><span id="skipped">Left out</span><button onClick={() => clearSkipped(id)}>Clear</button></h2>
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
      <Bar doc={id} />
    </div>
  )
}

/** A list whose rows come and go without losing the keyboard's place. */
export function Rows({ label, children }: { label?: string; children: ReactNode }) {
  return <ul className="rows" aria-label={label} ref={useKeepFocus<HTMLUListElement>()} tabIndex={-1}>{children}</ul>
}

export function when(card: Card, reviews: Reviews): string {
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

/** From the first word on, since finding out only after a long talk would be a disappointment. */
function VoiceNeedsGemma({ doc }: { doc: string }) {
  const d = useStore(dictation), waiting = useStore(deck).passages.some(p => p.doc === doc)
  return waiting || (d.doc === doc && d.status !== "off") ? <NeedsGemma place="cards" /> : null
}

/** What is being said, for as long as it matters. */
function Transcript({ doc }: { doc: string }) {
  const d = useStore(dictation), e = useStore(ears)
  const section = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null)
  const here = d.doc === doc, words = here && (d.sent || d.settled || d.draft)
  const live = here && d.status !== "off"
  const height = useRef(0)
  useLayoutEffect(() => {
    if (!box.current) return
    box.current.scrollTop = box.current.scrollHeight
    // Each new line is brought out from behind the bar, but only then, so that you can look elsewhere while you talk.
    if (live && box.current.clientHeight > height.current) bring(section.current!)
    height.current = box.current.clientHeight
  }, [d.settled, d.draft, live])
  useLayoutEffect(() => { if (live) section.current!.scrollIntoView({ block: "nearest" }) }, [live, !words])
  return (
    <section ref={section} className="dictate" aria-label="Dictate">
      {(words || live) && (
        <div ref={box} className={words ? "transcript" : "transcript empty"}>
          {words
            ? <><span className="sent">{d.sent}</span> {d.settled} <span className="draft">{d.draft}</span></>
            : d.status !== "starting" ? "Listening"
            : e.status === "loading" ? `Loading speech recognition, ${Math.round(e.progress * 100)}%` : "Waiting for the microphone"}
        </div>
      )}
      {words && !live && <button onClick={clearDictation}>Clear</button>}
      {here && d.error && <p className="error" role="alert">{d.error}</p>}
    </section>
  )
}

const composer = () => document.querySelector<HTMLTextAreaElement>(".compose textarea")
const TOOLS: [Kind, string, string][] = [["card", "Flashcard", ">>"], ["list", "List", ">>>"], ["cloze", "Cloze", "{{ }}"]]

/** Always within reach at the bottom: talk, or turn what is being typed into a card. */
function Bar({ doc }: { doc: string }) {
  const d = useStore(dictation)
  const status = d.doc === doc ? d.status : "off"
  // Someone tabbing to a button has left the text it should work on.
  const from = useRef<HTMLTextAreaElement | null>(null)
  const use = (kind: Kind) => {
    const active = document.activeElement
    const box = active instanceof HTMLTextAreaElement ? active : from.current?.isConnected ? from.current : composer()
    if (!box) return
    const next = insert(kind, { text: box.value, start: box.selectionStart, end: box.selectionEnd })
    box.focus()
    if (next.text !== box.value) {
      // Typed in by the browser rather than set, so that undo works, and only where it differs, so that undo doesn't
      // leave everything selected.
      const old = box.value, most = Math.min(old.length, next.text.length)
      let head = 0, tail = 0
      while (head < most && old[head] === next.text[head]) head++
      while (tail < most - head && old.at(-1 - tail) === next.text.at(-1 - tail)) tail++
      box.setSelectionRange(head, old.length - tail)
      const typed = next.text.slice(head, next.text.length - tail)
      document.execCommand(typed ? "insertText" : "delete", false, typed)
    }
    box.setSelectionRange(next.start, next.end)
  }
  return (
    <div className="bar" role="toolbar" aria-label="Write cards" onMouseDown={e => e.preventDefault()}
      onFocus={e => { from.current = e.relatedTarget instanceof HTMLTextAreaElement ? e.relatedTarget : from.current }}>
      <button className="primary" onClick={() => toggleDictation(doc)} aria-disabled={status === "finishing"}>
        {status === "on" && <i className="live" />}{{ off: "Talk", starting: "Cancel", on: "Stop", finishing: "Finishing" }[status]}
      </button>
      {TOOLS.map(([kind, name, typed]) => <button key={kind} onClick={() => use(kind)} title={`Or type ${typed}`}>{name}<kbd>{typed}</kbd></button>)}
    </div>
  )
}

function Compose({ doc, count }: { doc: string; count: number }) {
  const [text, setText] = useState("")
  const box = useRef<HTMLTextAreaElement>(null)
  // The line being written stays in view as the cards above it grow.
  useLayoutEffect(() => { if (document.activeElement === box.current) box.current!.scrollIntoView({ block: "nearest" }) }, [count, text])
  useLayoutEffect(() => fit(box.current!), [text])
  const submit = () => {
    if (!text.trim()) return
    submitText(doc, text)
    setText("")
  }
  const list = text.includes(">>>")
  return (
    <form className="compose" onSubmit={e => { e.preventDefault(); submit() }}>
      <textarea ref={box} rows={1} value={text} placeholder="Write a card, or paste notes" aria-label="Type a card or notes" aria-describedby="notation"
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          // An empty last line ends a list.
          const finished = !list || /\n\s*[-*]?\s*$/.test(text)
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (finished || e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() }
          else if (e.key === "Escape") e.currentTarget.blur()
          else tabToAnswer(e)
        }} />
      <small id="notation">{list ? "One answer per line. Enter on an empty line to finish." : NOTATION}</small>
    </form>
  )
}

/** What is happening to words that are not cards yet. */
function Writing({ doc, suggested }: { doc: string; suggested: number }) {
  const passages = useStore(deck).passages.filter(p => p.doc === doc), g = useStore(gemma), w = useStore(writing)
  if (!passages.length) return <p className="unseen" role="status">{suggested ? `${suggested} suggested` : ""}</p>
  const waiting = passages.length === 1 ? "One passage is" : `${passages.length} passages are`
  let line
  if (w.error) line = <>{w.error} <button onClick={retryWriting}>Try again</button> or <button onClick={() => discardPassages(doc)}>discard them</button></>
  else if (g.status === "ready") line = <span className="pulse">Writing cards</span>
  else if (g.status === "unsupported") line = <>{waiting} saved, but this browser can't turn {passages.length === 1 ? "it" : "them"} into cards. <button onClick={() => writeByHand(doc)}>Write them by hand</button></>
  else line = <>{waiting} waiting for Gemma.</>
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
