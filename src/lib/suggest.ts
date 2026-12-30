import { answerCard, clozeCard, type CardBody } from "./cards"

/**
 * Reads the card writer's output while it is still arriving. The model labels each block (SINGLE, LIST, CLOZE, SKIP)
 * because a small model picks between words far more reliably than between symbols. Its usual slips are repaired here:
 * lists of one, clozes without blanks, and answers on the line below.
 */
export type Suggestion = { kind: "card"; body: CardBody } | { kind: "skip"; text: string }

const LABEL = /^[\s*#-]*(SINGLE|LIST|CLOZE|SKIP)\s*:\**\s*/i

export function readSuggestions(output: string, done: boolean): Suggestion[] {
  const blocks: { label: string; lines: string[] }[] = []
  for (const line of output.split("\n")) {
    const label = line.match(LABEL)
    if (label) blocks.push({ label: label[1]!.toUpperCase(), lines: [line.slice(label[0].length)] })
    else if (line.trim()) blocks.at(-1)?.lines.push(line)
  }
  // The last block may still be growing, so it waits until the next label or the end.
  if (!done) blocks.pop()
  return blocks.map(toSuggestion).filter(s => s !== null)
}

function toSuggestion({ label, lines }: { label: string; lines: string[] }): Suggestion | null {
  const [head = "", ...rest] = lines
  if (label === "SKIP") return head.trim() ? { kind: "skip", text: head.trim() } : null
  const body = label === "CLOZE" ? readCloze(lines.join(" ")) : readAnswer(head, rest)
  return body && { kind: "card", body }
}

function readAnswer(head: string, rest: string[]): CardBody | null {
  const bar = head.indexOf("|")
  if (bar >= 0) return answerCard(head.slice(0, bar), [head.slice(bar + 1), ...rest])
  return answerCard(head, rest) ?? readCloze(head)
}

function readCloze(text: string): CardBody | null {
  return clozeCard(text) ?? clozeCard(guessBlank(text))
}

/** The subject of a definition ("Osmosis is ...") or else the longest word, which is usually the technical one. */
export function guessBlank(text: string): string {
  const subject = text.match(/^((?:the |an? )?)((?:[\p{L}\p{N}'’-]+ ){0,3}[\p{L}\p{N}'’-]+)(?= (?:is|are|was|were|means|makes|happens|has|have)\b)/iu)
  if (subject) return `${subject[1]}{{${subject[2]}}}${text.slice(subject[0].length)}`
  const longest = (text.match(/[\p{L}\p{N}'’-]{4,}/gu) ?? []).reduce((a, b) => (b.length > a.length ? b : a), "")
  return longest ? text.replace(longest, `{{${longest}}}`) : text
}
