import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent } from "react"
import { formatCard, isWord, nested, parseCard, toggleBlank, words, type CardBody } from "../lib/cards"
import { nextField } from "../lib/insert"

/** A card at rest: the prompt in black, what you have to recall in grey, or the other way round for blanks. */
export function CardView({ body, onChange }: { body: CardBody; onChange?: (body: CardBody) => void }) {
  if (body.type === "single") return <p><b>{body.front}</b> {body.back}</p>
  if (body.type === "multi") {
    return <><p><b>{body.front}</b></p><ul className="branch">{body.lines.map((l, i) => <Line key={i} line={l} />)}</ul></>
  }
  return (
    <p className="cloze">
      {words(body.text).map((part, i) => {
        if (!isWord(part)) return part.text
        if (!onChange) return part.blank ? <mark key={i}>{part.text}</mark> : part.text
        const toggle = () => {
          const text = toggleBlank(body.text, i)
          if (text.includes("{{")) onChange({ type: "cloze", text })
        }
        return (
          <button key={i} tabIndex={-1} className={part.blank ? "word blank" : "word"} aria-pressed={part.blank} onClick={toggle}
            title={part.blank ? "Show this in the question" : "Blank this out"}>{part.text}</button>
        )
      })}
    </p>
  )
}

/** One answer of a list, set in under the one it belongs to. */
export function Line({ line, ...rest }: { line: string } & HTMLAttributes<HTMLLIElement>) {
  const { depth, text } = nested(line)
  return <li {...rest} style={depth ? { marginLeft: depth * 20 } : undefined}>{text}</li>
}

export const NOTATION = "question >> answer,  question >>> for a list,  {{blank}} for a gap"

/** Edits a card as text. Enter saves, except inside a list, where it starts the next line. */
export function CardEditor({ body, onSave, onCancel }: { body: CardBody | string; onSave: (b: CardBody) => void; onCancel: () => void }) {
  const [original] = useState(() => (typeof body === "string" ? body : formatCard(body)))
  const [text, setText] = useState(original)
  const [invalid, setInvalid] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const left = useRef(false)
  const leaving = useRef(0)
  useLayoutEffect(() => {
    const el = box.current!
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  useLayoutEffect(() => fit(box.current!), [text])

  const save = () => {
    if (left.current) return
    const parsed = parseCard(text)
    if (!parsed) return setInvalid(true)
    left.current = true
    onSave(parsed)
  }
  const leave = () => {
    leaving.current = 0
    if (left.current) return
    if (text.trim() !== original.trim()) return save()
    left.current = true
    onCancel()
  }
  // Leaving waits a moment, so the row doesn't collapse under the click that caused it. Closing the tab doesn't wait.
  const latest = useRef(leave)
  latest.current = leave
  useEffect(() => () => { if (leaving.current) { clearTimeout(leaving.current); latest.current() } }, [])
  return (
    <div className="editor">
      <textarea ref={box} value={text} rows={1} aria-label="Edit card" aria-invalid={invalid}
        onChange={e => { setText(e.target.value); setInvalid(false) }} onFocus={() => { clearTimeout(leaving.current); leaving.current = 0 }}
        onBlur={() => { leaving.current = window.setTimeout(() => latest.current(), 150) }}
        onKeyDown={e => {
          if (e.key === "Escape") { left.current = true; onCancel() }
          else if (e.key === "Enter" && !e.shiftKey && (e.metaKey || e.ctrlKey || !text.includes(">>>"))) { e.preventDefault(); save() }
          else tabToAnswer(e)
        }} />
      <small>{invalid ? `Write it as ${NOTATION}` : text.includes(">>>") ? "Enter for a new line. Click away to save, Esc to cancel." : "Enter to save, Esc to cancel."}</small>
    </div>
  )
}

/** Tab goes from a question to its answer. Anywhere else it leaves the box, as usual. */
export function tabToAnswer(e: KeyboardEvent<HTMLTextAreaElement>) {
  const box = e.currentTarget
  const to = e.key === "Tab" && !e.shiftKey ? nextField({ text: box.value, start: box.selectionEnd, end: box.selectionEnd }) : null
  if (to === null) return
  e.preventDefault()
  box.setSelectionRange(to, to)
}

/** Grows a text box to fit its words. */
export function fit(el: HTMLTextAreaElement) {
  el.style.height = "0"
  el.style.height = `${el.scrollHeight}px`
}
