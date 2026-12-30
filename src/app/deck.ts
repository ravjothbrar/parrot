import { fingerprint, isCard, type Card, type CardBody } from "../lib/cards"
import { split } from "../lib/dictation"
import { review, type Grade, type Reviews } from "../lib/schedule"
import { createStore } from "../lib/store"

/** Everything worth keeping between visits. It lives in this browser only. */
export type Pending = { id: string; body: CardBody } | { id: string; skipped: string }
export type Passage = { id: string; text: string; before: string }
export type Deck = { cards: Card[]; reviews: Reviews; pending: Pending[]; passages: Passage[] }

const KEY = "parrot.deck.v1"
const EMPTY: Deck = { cards: [], reviews: {}, pending: [], passages: [] }

export function readDeck(saved: string | null): Deck {
  if (!saved) return EMPTY
  let d: Partial<Record<keyof Deck, any>> = {}
  try { d = JSON.parse(saved) ?? {} } catch {}
  const list = (x: unknown): any[] => (Array.isArray(x) ? x.filter(Boolean) : [])
  const found: Deck = {
    cards: list(d.cards).filter(c => c.id && isCard(c)),
    pending: list(d.pending).filter(p => p.id && (typeof p.skipped === "string" || isCard(p.body))),
    passages: list(d.passages).filter(p => p.id && typeof p.text === "string"),
    reviews: d.reviews ?? {},
  }
  // One damaged entry must not take the rest down with it, and is kept aside in case it can be mended.
  const lost = (["cards", "pending", "passages"] as const).some(k => found[k].length !== (d[k]?.length ?? 0))
  if (lost || !Object.keys(d).length) try { localStorage.setItem(`${KEY}.damaged`, saved) } catch {}
  return found
}

export const deck = createStore<Deck>(readDeck(localStorage.getItem(KEY)))
export const saveError = createStore(false)
/** What the last removal took away, for Undo. */
export const undo = createStore<{ label: string; removed: Deck } | null>(null)

let fromElsewhere = false
deck.subscribe(() => {
  if (fromElsewhere) return
  try { localStorage.setItem(KEY, JSON.stringify(deck.get())); saveError.set(false) }
  catch { saveError.set(true) }
})
// Another tab changed the deck: follow it rather than overwrite it later.
addEventListener("storage", e => {
  if (e.key !== KEY) return
  fromElsewhere = true
  deck.set(readDeck(e.newValue))
  fromElsewhere = false
})

/** Takes in changes from another tab that may not have been announced yet. */
export function refreshDeck() {
  fromElsewhere = true
  deck.set(readDeck(localStorage.getItem(KEY)))
  fromElsewhere = false
}

export const newId = () => crypto.randomUUID().slice(0, 8)
const update = (change: (d: Deck) => Partial<Deck>) => deck.set(d => ({ ...d, ...change(d) }))
const make = (body: CardBody, i = 0): Card => ({ ...body, id: newId(), created: Date.now() + i })

const without = <T extends { id: string }>(all: T[], some: T[]) => all.filter(x => !some.some(y => y.id === x.id))
let forget = 0
function removing(label: string, change: (d: Deck) => Partial<Deck>) {
  const before = deck.get()
  update(change)
  const after = deck.get()
  undo.set({ label, removed: {
    cards: without(before.cards, after.cards), pending: without(before.pending, after.pending), passages: without(before.passages, after.passages),
    reviews: Object.fromEntries(Object.entries(before.reviews).filter(([k]) => !(k in after.reviews))),
  } })
  clearTimeout(forget)
  forget = window.setTimeout(() => undo.set(null), 8000)
}
export function undoRemoval() {
  const back = undo.get()?.removed
  if (!back) return
  // Only what was removed comes back, so anything done since is kept.
  update(d => ({
    cards: [...d.cards, ...back.cards].sort((a, b) => a.created - b.created), pending: [...back.pending, ...d.pending],
    passages: [...back.passages, ...d.passages], reviews: { ...back.reviews, ...d.reviews },
  }))
  undo.set(null)
}

export const addCards = (bodies: CardBody[]) => update(d => ({ cards: [...d.cards, ...bodies.map(make)] }))

/** Schedules of blanks that are gone stay behind, so blanking the same term again picks up where it left off. */
export const editCard = (id: string, body: CardBody) =>
  update(d => ({ cards: d.cards.map(c => (c.id === id ? { ...body, id, created: c.created } : c)) }))

export const removeCard = (id: string) => removing("Card deleted", d => ({
  cards: d.cards.filter(c => c.id !== id),
  reviews: Object.fromEntries(Object.entries(d.reviews).filter(([k]) => k !== id && !k.startsWith(`${id}:`))),
}))

/** Adds what the model suggests, unless the deck or the suggestions already ask the same thing. */
export function suggest(body: CardBody) {
  update(d => {
    const known = [...d.cards, ...d.pending.flatMap(p => ("body" in p ? [p.body] : []))].map(fingerprint)
    return known.includes(fingerprint(body)) ? {} : { pending: [...d.pending, { id: newId(), body }] }
  })
}
export const suggestSkip = (skipped: string) => update(d => ({ pending: [...d.pending, { id: newId(), skipped }] }))

export const editPending = (id: string, body: CardBody) => update(d => ({ pending: d.pending.map(p => (p.id === id ? { id, body } : p)) }))
export const dropPending = (id: string) => removing("Suggestion dropped", d => ({ pending: d.pending.filter(p => p.id !== id) }))
export function keep(ids: string[]) {
  update(d => {
    const kept = d.pending.flatMap(p => ("body" in p && ids.includes(p.id) ? [{ ...p.body, id: p.id, created: 0 }] : []))
    const now = Date.now()
    return {
      cards: [...d.cards, ...kept.map((c, i) => ({ ...c, created: now + i }))],
      pending: d.pending.filter(p => !ids.includes(p.id)),
    }
  })
}
export const clearSkipped = () => removing("Cleared", d => ({ pending: d.pending.filter(p => "body" in p) }))

export const rate = (key: string, grade: Grade) => update(d => ({ reviews: review(d.reviews, key, grade) }))

/** Queues words for the card writer, in pieces it can take, each knowing the end of the one before. */
export function addPassage({ text, before }: Omit<Passage, "id">) {
  const pieces = split(text)
  update(d => ({ passages: [...d.passages, ...pieces.map((text, i) => ({ id: newId(), text, before: i ? lastWords(pieces[i - 1]!) : before }))] }))
}
export const lastWords = (s: string) => s.split(/\s+/).slice(-50).join(" ")
export const discardPassages = () => removing("Discarded", () => ({ passages: [] }))
/** Without a model, waiting words become notes that can be written up as cards. */
export const writeByHand = () => update(d => ({ passages: [], pending: [...d.pending, ...d.passages.map(p => ({ id: newId(), skipped: p.text }))] }))
export const removePassage = (id: string) => update(d => ({ passages: d.passages.filter(p => p.id !== id) }))

export const SAMPLE: CardBody[] = [
  { type: "cloze", text: "{{Photosynthesis}} turns light into chemical energy inside the {{chloroplast}}." },
  { type: "multi", front: "What are the two stages of photosynthesis?", lines: ["Light-dependent reactions", "The Calvin cycle"] },
  { type: "single", front: "Where does the Calvin cycle happen?", back: "In the stroma" },
  { type: "cloze", text: "The light-dependent reactions happen in the {{thylakoid}} membrane." },
  { type: "single", front: "Which gas do plants release during photosynthesis?", back: "Oxygen" },
]
