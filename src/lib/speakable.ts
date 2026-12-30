import { parts, type Item } from "./cards"

const SYMBOLS: [RegExp, string][] = [
  [/____/g, "blank"], [/→|->|=>/g, " to "], [/≈|~/g, " about "], [/≥|>=/g, " at least "], [/≤|<=/g, " at most "], [/×/g, " times "],
  [/(\d)\s*[–-]\s*(?=\d)/g, "$1 to "], [/&/g, " and "], [/%/g, " percent"], [/[*_`#{}[\]|<>"“”()]/g, " "], [/[’]/g, "'"], [/[–—]|[;:](?=\s|$)/g, ","],
]

/** Text the voice can read: symbols become words, markup goes. */
export function speakable(text: string): string {
  return SYMBOLS.reduce((s, [from, to]) => s.replace(from, to), text).replace(/\s+/g, " ").replace(/ ([,.?!])/g, "$1").trim()
}

export function spokenQuestion({ card, term }: Item): string {
  if (card.type !== "cloze") {
    const q = speakable(card.front)
    return /[.?!]$/.test(q) ? q : `${q}?`
  }
  return speakable(`Fill in the blank. ${parts(card.text).map(p => (p.blank && p.text === term ? "blank" : p.text)).join("")}`)
}
