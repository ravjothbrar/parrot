/** What the bar under a document does to the text being typed. */
export type Kind = "card" | "list" | "cloze"
export type Typing = { text: string; start: number; end: number }

const at = (text: string, start: number, end = start): Typing => ({ text, start, end })
const ARROW = />>>?/

export function insert(kind: Kind, { text, start, end }: Typing): Typing {
  if (kind === "cloze") return blank(text, start, end)
  const arrow = ARROW.exec(text)
  if (kind === "card") {
    // A second press has nothing to add, so it goes to the answer.
    if (arrow) return at(text, text.length)
    // With nothing written yet, the question comes first.
    if (!text.trim()) return at(" >> ", 0)
    const next = `${text.trimEnd()} >> `
    return at(next, next.length)
  }
  if (arrow?.[0] === ">>>") {
    const next = /\n- $/.test(text) ? text : `${text.trimEnd()}\n- `
    return at(next, next.length)
  }
  const front = (arrow ? text.slice(0, arrow.index) : text).trimEnd(), back = arrow ? text.slice(arrow.index + 2).trim() : ""
  const next = `${front} >>>\n- ${back ? `${back}\n- ` : ""}`
  return front ? at(next, next.length) : at(next, 0)
}

/** Blanks the selection, or the word at the caret. Doing it again shows it again. */
function blank(text: string, start: number, end: number): Typing {
  for (const m of text.matchAll(/\{\{(.*?)\}\}/g)) {
    if (start >= m.index && end <= m.index + m[0].length) {
      return at(text.slice(0, m.index) + m[1] + text.slice(m.index + m[0].length), m.index, m.index + m[1]!.length)
    }
  }
  if (start === end) {
    start -= /[\p{L}\p{N}'’-]*$/u.exec(text.slice(0, start))![0].length
    end += /^[\p{L}\p{N}'’-]*/u.exec(text.slice(end))![0].length
  } else {
    const chosen = text.slice(start, end)
    start += chosen.length - chosen.trimStart().length
    end -= chosen.length - chosen.trimEnd().length
    if (end < start) end = start
  }
  const inner = text.slice(start, end).replace(/\{\{|\}\}/g, "")
  const next = `${text.slice(0, start)}{{${inner}}}${text.slice(end)}`
  const caret = start + 2 + inner.length + (inner ? 2 : 0)
  return at(next, caret)
}

/** Where Tab goes: from the question to its answer. Null leaves Tab alone. */
export function nextField({ text, start }: Typing): number | null {
  const arrow = ARROW.exec(text)
  return arrow && start <= arrow.index ? text.length : null
}
