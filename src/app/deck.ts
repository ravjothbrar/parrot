import { fingerprint, isCard, type Card, type CardBody } from "../lib/cards"
import { split } from "../lib/dictation"
import { review, type Grade, type Reviews } from "../lib/schedule"
import { createStore } from "../lib/store"

/** Everything worth keeping between visits. It lives in this browser only. */
export type Folder = { id: string; name: string; created: number }
export type Doc = { id: string; name: string; folder: string; created: number }
/** Cards, suggestions and waiting words each belong to one document. */
type Filed = { doc: string }
export type Pending = Filed & ({ id: string; body: CardBody } | { id: string; skipped: string })
export type Passage = Filed & { id: string; text: string; before: string }
export type Deck = { folders: Folder[]; docs: Doc[]; cards: (Card & Filed)[]; reviews: Reviews; pending: Pending[]; passages: Passage[] }

const KEY = "parrot.deck.v1"
const FIRST = "first"
const EMPTY: Deck = { folders: [], docs: [], cards: [], reviews: {}, pending: [], passages: [] }

export function readDeck(saved: string | null): Deck {
  if (!saved) return EMPTY
  let d: Partial<Record<keyof Deck, any>> = {}
  try { d = JSON.parse(saved) ?? {} } catch {}
  const list = (x: unknown): any[] => (Array.isArray(x) ? x.filter(Boolean) : [])
  const named = (x: any) => x.id && typeof x.name === "string"
  const found: Deck = {
    folders: list(d.folders).filter(named),
    docs: list(d.docs).filter(named),
    cards: list(d.cards).filter(c => c.id && isCard(c)),
    pending: list(d.pending).filter(p => p.id && (typeof p.skipped === "string" || isCard(p.body))),
    passages: list(d.passages).filter(p => p.id && typeof p.text === "string"),
    reviews: d.reviews ?? {},
  }
  // One damaged entry must not take the rest down with it, and is kept aside in case it can be mended.
  const lost = (["folders", "docs", "cards", "pending", "passages"] as const).some(k => found[k].length !== (d[k]?.length ?? 0))
  if (lost || !Object.keys(d).length) try { localStorage.setItem(`${KEY}.damaged`, saved) } catch {}
  return file(found)
}

/** Puts anything without a document into one, as decks from before there were folders need. */
function file(d: Deck): Deck {
  const docs = d.docs.map(x => (d.folders.some(f => f.id === x.folder) ? x : { ...x, folder: FIRST }))
  const known = new Set(docs.map(x => x.id))
  const place = <T extends Filed>(all: T[]) => all.map(x => (known.has(x.doc) ? x : { ...x, doc: FIRST }))
  const filed = { ...d, docs, cards: place(d.cards), pending: place(d.pending), passages: place(d.passages) }
  if (!known.has(FIRST) && [...filed.cards, ...filed.pending, ...filed.passages].some(x => x.doc === FIRST)) docs.unshift({ id: FIRST, name: "My first cards", folder: FIRST, created: 0 })
  if (docs.some(x => x.folder === FIRST) && !d.folders.some(f => f.id === FIRST)) filed.folders = [{ id: FIRST, name: "My folder", created: 0 }, ...d.folders]
  return filed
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

const without = <T extends { id: string }>(all: T[], some: T[]) => all.filter(x => !some.some(y => y.id === x.id))
let forget = 0
function removing(label: string, change: (d: Deck) => Partial<Deck>) {
  const before = deck.get()
  update(change)
  const after = deck.get()
  undo.set({ label, removed: {
    folders: without(before.folders, after.folders), docs: without(before.docs, after.docs),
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
  const age = (a: { created: number }, b: { created: number }) => a.created - b.created
  update(d => ({
    folders: [...d.folders, ...back.folders].sort(age), docs: [...d.docs, ...back.docs].sort(age),
    cards: [...d.cards, ...back.cards].sort(age), pending: [...back.pending, ...d.pending],
    passages: [...back.passages, ...d.passages], reviews: { ...back.reviews, ...d.reviews },
  }))
  undo.set(null)
}

export function addFolder(name = ""): string {
  const id = newId()
  update(d => ({ folders: [...d.folders, { id, name, created: Date.now() }] }))
  return id
}
export function addDoc(folder: string, name = ""): string {
  const id = newId()
  update(d => ({ docs: [...d.docs, { id, name, folder, created: Date.now() }] }))
  return id
}
/** A document to start talking into straight away, in the newest folder. */
export const quickDoc = () => addDoc(deck.get().folders.at(-1)?.id ?? addFolder("My folder"))

export const renameFolder = (id: string, name: string) => update(d => ({ folders: d.folders.map(f => (f.id === id ? { ...f, name } : f)) }))
export const changeDoc = (id: string, change: Partial<Pick<Doc, "name" | "folder">>) =>
  update(d => ({ docs: d.docs.map(x => (x.id === id ? { ...x, ...change } : x)) }))

function withoutDocs(d: Deck, gone: Set<string>): Partial<Deck> {
  const lost = new Set(d.cards.filter(c => gone.has(c.doc)).map(c => c.id))
  const stays = (x: Filed) => !gone.has(x.doc)
  return {
    docs: d.docs.filter(x => !gone.has(x.id)), cards: d.cards.filter(stays), pending: d.pending.filter(stays), passages: d.passages.filter(stays),
    reviews: Object.fromEntries(Object.entries(d.reviews).filter(([k]) => !lost.has(k.split(":", 1)[0]!))),
  }
}
export const removeDoc = (id: string) => removing("Document deleted", d => withoutDocs(d, new Set([id])))
export const removeFolder = (id: string) => removing("Folder deleted", d => ({
  ...withoutDocs(d, new Set(d.docs.filter(x => x.folder === id).map(x => x.id))), folders: d.folders.filter(f => f.id !== id),
}))

const exists = (d: Deck, doc: string) => d.docs.some(x => x.id === doc)
export const addCards = (doc: string, bodies: CardBody[]) => update(d => (exists(d, doc)
  ? { cards: [...d.cards, ...bodies.map((body, i) => ({ ...body, id: newId(), created: Date.now() + i, doc }))] } : {}))

/** Schedules of blanks that are gone stay behind, so blanking the same term again picks up where it left off. */
export const editCard = (id: string, body: CardBody) =>
  update(d => ({ cards: d.cards.map(c => (c.id === id ? { ...body, id, created: c.created, doc: c.doc } : c)) }))

export const removeCard = (id: string) => removing("Card deleted", d => ({
  cards: d.cards.filter(c => c.id !== id),
  reviews: Object.fromEntries(Object.entries(d.reviews).filter(([k]) => k !== id && !k.startsWith(`${id}:`))),
}))

/** Adds what the model suggests, unless the document already asks the same thing. */
export function suggest(doc: string, body: CardBody) {
  update(d => {
    if (!exists(d, doc)) return {}
    const here = (x: Filed) => x.doc === doc
    const known = [...d.cards.filter(here), ...d.pending.filter(here).flatMap(p => ("body" in p ? [p.body] : []))].map(fingerprint)
    return known.includes(fingerprint(body)) ? {} : { pending: [...d.pending, { id: newId(), doc, body }] }
  })
}
export const suggestSkip = (doc: string, skipped: string) => update(d => (exists(d, doc) ? { pending: [...d.pending, { id: newId(), doc, skipped }] } : {}))

export const editPending = (id: string, body: CardBody) => update(d => ({ pending: d.pending.map(p => (p.id === id ? { id, doc: p.doc, body } : p)) }))
export const dropPending = (id: string) => removing("Suggestion dropped", d => ({ pending: d.pending.filter(p => p.id !== id) }))
export function keep(ids: string[]) {
  update(d => {
    const kept = d.pending.flatMap(p => ("body" in p && ids.includes(p.id) ? [{ ...p.body, id: p.id, created: 0, doc: p.doc }] : []))
    const now = Date.now()
    return {
      cards: [...d.cards, ...kept.map((c, i) => ({ ...c, created: now + i }))],
      pending: d.pending.filter(p => !ids.includes(p.id)),
    }
  })
}
export const clearSkipped = (doc: string) => removing("Cleared", d => ({ pending: d.pending.filter(p => "body" in p || p.doc !== doc) }))

export const rate = (key: string, grade: Grade) => update(d => ({ reviews: review(d.reviews, key, grade) }))

/** Queues words for the card writer, in pieces it can take, each knowing the end of the one before. */
export function addPassage({ doc, text, before }: Omit<Passage, "id">) {
  const pieces = split(text)
  update(d => (exists(d, doc) ? { passages: [...d.passages, ...pieces.map((text, i) => ({ id: newId(), doc, text, before: i ? lastWords(pieces[i - 1]!) : before }))] } : {}))
}
export const lastWords = (s: string) => s.split(/\s+/).slice(-50).join(" ")
export const discardPassages = (doc: string) => removing("Discarded", d => ({ passages: d.passages.filter(p => p.doc !== doc) }))
/** Without a model, waiting words become notes that can be written up as cards. */
export const writeByHand = (doc: string) => update(d => ({
  passages: d.passages.filter(p => p.doc !== doc),
  pending: [...d.pending, ...d.passages.filter(p => p.doc === doc).map(p => ({ id: newId(), doc, skipped: p.text }))],
}))
export const removePassage = (id: string) => update(d => ({ passages: d.passages.filter(p => p.id !== id) }))

const SAMPLE: CardBody[] = [
  { type: "cloze", text: "{{Photosynthesis}} turns light into chemical energy inside the {{chloroplast}}." },
  { type: "multi", front: "What are the two stages of photosynthesis?", lines: ["Light-dependent reactions", "The Calvin cycle"] },
  { type: "single", front: "Where does the Calvin cycle happen?", back: "In the stroma" },
  { type: "cloze", text: "The light-dependent reactions happen in the {{thylakoid}} membrane." },
  { type: "single", front: "Which gas do plants release during photosynthesis?", back: "Oxygen" },
]
export function addSample(): string {
  const doc = addDoc(addFolder("Biology"), "Photosynthesis")
  addCards(doc, SAMPLE)
  return doc
}
