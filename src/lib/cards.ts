/**
 * Cards and the plain-text notation they are typed, edited and copied in:
 *
 *   What is the powerhouse of the cell? >> The mitochondrion     single line
 *
 *   What are the stages of mitosis? >>>                          multi-line
 *   - Prophase
 *   - Metaphase
 *     - Lined up on the equator                                   a point under the one above
 *
 *   {{Osmosis}} is the movement of water across a membrane.      cloze
 */
export type CardBody =
  // A line that belongs under the one above it starts with one tab per level.
  | { type: "single"; front: string; back: string }
  | { type: "multi"; front: string; lines: string[] }
  | { type: "cloze"; text: string }

export type Card = CardBody & { id: string; created: number }

/** One thing to recall. A cloze card has one per distinct blank, each on its own schedule. */
export type Item = { key: string; card: Card; term?: string }

/** Whether something read from storage can be shown as a card. */
export function isCard(x: unknown): x is CardBody {
  const c = (x ?? {}) as Record<string, unknown>
  const text = (v: unknown) => typeof v === "string"
  if (c.type === "cloze") return text(c.text)
  if (!text(c.front)) return false
  return c.type === "single" ? text(c.back) : c.type === "multi" && Array.isArray(c.lines) && c.lines.every(text)
}

const BLANK = /\{\{(.+?)\}\}/g
const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/
const tidy = (s: string) => s.replace(/\s+/g, " ").trim()
export const stripBlanks = (s: string) => s.replace(BLANK, "$1")

/** How deep an answer sits under the others, and its words. */
export function nested(line: string): { depth: number; text: string } {
  const depth = line.match(/^\t*/)![0].length
  return { depth, text: line.slice(depth) }
}

/** Answers without their bullets, with indentation turned into levels. Only bulleted lines can sit under another. */
function outlined(answers: string[]): string[] {
  const open: number[] = []
  return answers.flatMap(a => {
    const text = tidy(stripBlanks(a.replace(BULLET, "")))
    if (!text) return []
    const at = BULLET.test(a) ? a.replaceAll("\t", "    ").search(/\S/) : 0
    // One space more or less is a slip, not a level.
    while (open.length && open.at(-1)! > at - 2) open.pop()
    open.push(at)
    return "\t".repeat(open.length - 1) + text
  })
}

/** A front plus its answers, as whichever type fits: one answer is never a list. */
export function answerCard(front: string, answers: string[]): CardBody | null {
  const f = tidy(stripBlanks(front))
  const lines = outlined(answers)
  if (!f || !lines.length) return null
  return lines.length === 1 ? { type: "single", front: f, back: lines[0]! } : { type: "multi", front: f, lines }
}

export function clozeCard(text: string): CardBody | null {
  const t = tidy(text).replace(/\{\{\s*(.*?)\s*\}\}/g, (_, inner: string) => (inner ? `{{${inner}}}` : ""))
  return terms(t).length ? { type: "cloze", text: t } : null
}

export function parseCard(source: string): CardBody | null {
  const [first = "", ...rest] = source.trim().split("\n")
  const arrow = first.match(/^(.*?)\s*>>>?\s*(.*)$/)
  if (arrow) return answerCard(arrow[1]!, [arrow[2]!, ...rest])
  return clozeCard(source)
}

/**
 * Reads pasted text and files: cards, as "Copy as text" writes them or simply one per line, and whatever else is there
 * as notes.
 */
export function parseNotes(text: string): { cards: CardBody[]; notes: string[] } {
  const cards: CardBody[] = [], notes: string[] = []
  const take = (lines: string[]) => {
    const block = lines.join("\n").replaceAll(MARK, "").trim()
    if (!block) return
    const card = parseCard(block)
    if (card) cards.push(card)
    else notes.push(block)
  }
  const isCardLine = (l: string) => l.includes(">>") || terms(l).length > 0
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split("\n").map(l => l.replace(/^#+\s+/, "").replaceAll("\t", "    "))
    const outline = lines.some(l => BULLET.test(l))
    if (!outline && !lines.some(l => l.includes(">>"))) {
      // Several sentences with blanks, one under the other, are several cards.
      if (lines.every(l => terms(l).length)) lines.forEach(l => take([l]))
      else take(lines)
      continue
    }
    let group: string[] = []
    for (const line of lines) {
      if (!group.length || !belongs(line, group[0]!, outline)) { take(group); group = [] }
      group.push(!group.length && isCardLine(line) ? line.replace(BULLET, m => " ".repeat(m.search(/\S/)) + MARK) : line)
    }
    take(group)
  }
  return { cards, notes }
}

/** Stands in for the bullet of a card's first line while its answers are being collected. */
const MARK = "\u2060"
const indent = (l: string) => l.search(/\S/)

/** Whether a line continues what `head` began. Answers are indented under their question, or follow one that has none yet. */
function belongs(line: string, head: string, outline: boolean): boolean {
  if (line.includes(">>")) return false
  if (head.includes(">>")) return indent(line) > indent(head) || (!head.includes(MARK) && /(>>>|>>\s*$)/.test(head))
  if (terms(line).length) return false
  return !terms(head).length || !outline
}

export function formatCard(card: CardBody): string {
  if (card.type === "single") return `${card.front} >> ${card.back}`
  if (card.type === "multi") return `${card.front} >>>\n${card.lines.map(l => { const { depth, text } = nested(l); return `${"  ".repeat(depth)}- ${text}` }).join("\n")}`
  return card.text
}

/** Distinct blanks, in reading order. */
export function terms(text: string): string[] {
  return [...new Set([...text.matchAll(BLANK)].map(m => m[1]!))]
}

export function items(card: Card): Item[] {
  if (card.type !== "cloze") return [{ key: card.id, card }]
  return terms(card.text).map(term => ({ key: `${card.id}:${term}`, card, term }))
}

export type Part = { text: string; blank: boolean }

/** Splits a cloze sentence into plain text and blanks. */
export function parts(text: string): Part[] {
  return text.split(/(\{\{.+?\}\})/).filter(Boolean).map(s =>
    s.startsWith("{{") ? { text: s.slice(2, -2), blank: true } : { text: s, blank: false })
}

/** Splits further into the words a reader can click to blank or unblank. */
export function words(text: string): Part[] {
  return parts(text).flatMap(p =>
    p.blank ? [p] : (p.text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*[\p{L}\p{N}]|[\p{L}\p{N}]|[^\p{L}\p{N}]+/gu) ?? []).map(text => ({ text, blank: false })))
}

export const isWord = (p: Part) => p.blank || /[\p{L}\p{N}]/u.test(p.text)

/** Blanks or unblanks the nth piece of words(text). Neighbouring blanks join: Calvin + cycle is one term. */
export function toggleBlank(text: string, index: number): string {
  const all = words(text)
  if (!all[index] || !isWord(all[index])) return text
  return all
    .map((p, i) => ((i === index ? !p.blank : p.blank) ? `{{${p.text}}}` : p.text))
    .join("")
    .replace(/\}\}([ -])\{\{/g, "$1")
}

/** What the reader is asked, and what counts as the answer. */
export function prompt({ card, term }: Item): { question: string; answer: string } {
  if (card.type === "single") return { question: card.front, answer: card.back }
  if (card.type === "multi") return { question: card.front, answer: card.lines.map(l => nested(l).text).join(", ") }
  const question = parts(card.text).map(p => (p.blank && p.text === term ? "____" : p.text)).join("")
  return { question, answer: term ?? "" }
}

/** Two cards that ask the same thing, whatever their punctuation or capitals. */
export function fingerprint(card: CardBody): string {
  const s = card.type === "cloze" ? stripBlanks(card.text) : card.front
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
}
