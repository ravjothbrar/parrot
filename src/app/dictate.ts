import { listen, openMicrophone, type Microphone } from "../ai/ears"
import { nested, parseNotes, terms } from "../lib/cards"
import { Passages } from "../lib/dictation"
import { createStore } from "../lib/store"
import { addCards, addPassage, deck, lastWords } from "./deck"

export type Dictation = {
  /** The document being talked into. */
  doc: string
  status: "off" | "starting" | "on" | "finishing"
  /** Words already handed to the card writer, words that are settled, and words still being recognised. */
  sent: string
  settled: string
  draft: string
  error: string | null
}
const OFF: Dictation = { doc: "", status: "off", sent: "", settled: "", draft: "", error: null }
export const dictation = createStore<Dictation>(OFF)

let mic: Microphone | null = null
let ear: ReturnType<typeof listen> | null = null
let attempt = 0
/** Technical terms from the cards, this document's first and then the newest, which the recogniser should expect to hear again. */
export function vocabulary(doc: string): string {
  const cards = deck.get().cards.toReversed()
  const all = [...cards.filter(c => c.doc === doc), ...cards.filter(c => c.doc !== doc)].flatMap(c => (c.type === "cloze" ? terms(c.text) : c.type === "single" ? [c.back] : c.lines.map(l => nested(l).text)))
  return [...new Set(all)].filter(t => t.split(" ").length <= 3).slice(0, 60).join(", ")
}

export async function startDictation(doc: string) {
  const now = dictation.get().status
  if (now === "on" || now === "starting") return
  const mine = ++attempt
  dictation.set({ ...OFF, doc, status: "starting" })
  let opened: Microphone | null
  try { opened = await openMicrophone({ aloud: false }, () => mine === attempt) }
  catch (e) {
    if (mine === attempt) dictation.set({ ...OFF, doc, error: (e as Error).message })
    return
  }
  if (!opened) return
  mic = opened
  const passages = new Passages()
  let sent = "", before = ""
  dictation.set({ ...OFF, doc, status: "on" })
  ear = listen(opened, vocabulary(doc), (t, _events, last) => {
    const passage = passages.next(t.final, last)
    if (passage) {
      addPassage({ doc, text: passage, before })
      before = lastWords(passage)
      sent = [sent, passage].filter(Boolean).join(" ")
    }
    if (last) opened.close()
    if (mine !== attempt) return
    // Ending without being asked to means the recogniser stopped.
    const error = last && dictation.get().status === "on" ? "Speech recognition stopped. Your words so far are saved." : null
    dictation.set(d => ({ ...d, status: last ? "off" : d.status, sent, settled: t.final.slice(sent.length).trim(), draft: last ? "" : t.draft, error }))
  })
}

export function stopDictation() {
  const { status } = dictation.get()
  if (status === "starting") { attempt++; return dictation.set(OFF) }
  if (status !== "on") return
  dictation.set(d => ({ ...d, status: "finishing" }))
  ear?.stop()
  mic?.close()
  ear = mic = null
}

export function toggleDictation(doc: string) {
  const { status } = dictation.get()
  if (status === "off" || (status === "finishing" && dictation.get().doc !== doc)) void startDictation(doc)
  else stopDictation()
}
export const clearDictation = () => dictation.set(OFF)

/** Typed or pasted text: whatever is written as a card is one, and the rest goes through the same writer as speech. */
export function submitText(doc: string, text: string) {
  const { cards, notes } = parseNotes(text)
  if (cards.length) addCards(doc, cards)
  if (notes.length) addPassage({ doc, text: notes.join("\n"), before: "" })
}
