import { gemma, generate } from "../ai/gemma"
import { cardsMessage } from "../ai/prompts"
import { createStore } from "../lib/store"
import { readSuggestions } from "../lib/suggest"
import { deck, refreshDeck, removePassage, suggest, suggestSkip, type Passage } from "./deck"

/** Turns waiting passages into suggestions, oldest first. Passages wait in the deck, so none are lost to a reload. */
export const writing = createStore<{ busy: boolean; error: string | null }>({ busy: false, error: null })

async function work() {
  if (writing.get().busy) return
  writing.set({ busy: true, error: null })
  try {
    // One browser tab writes at a time, or two open tabs would both make cards from the same words.
    await navigator.locks.request("parrot-writer", async () => {
      refreshDeck()
      for (;;) {
        const passage = deck.get().passages[0]
        if (!passage || gemma.get().status !== "ready") break
        await write(passage)
        removePassage(passage.id)
      }
    })
    writing.set({ busy: false, error: null })
  } catch (e) {
    console.error("Writing cards failed", e)
    writing.set({ busy: false, error: "The model stopped before finishing. Your words are saved." })
  }
}

async function write({ doc, text, before }: Passage) {
  let output = "", used = 0
  const read = (done: boolean) => {
    const found = readSuggestions(output, done)
    for (; used < found.length; used++) {
      const s = found[used]!
      if (s.kind === "card") suggest(doc, s.body)
      else suggestSkip(doc, s.text)
    }
  }
  for await (const chunk of generate("cards", cardsMessage(text, before))) {
    output += chunk
    read(false)
  }
  read(true)
  // An answer nobody can read must not cost the learner their words.
  if (!used) suggestSkip(doc, text)
}

export function startWriter() {
  const check = () => {
    const { busy, error } = writing.get()
    if (!busy && !error && deck.get().passages.length && gemma.get().status === "ready") void work()
  }
  deck.subscribe(check)
  gemma.subscribe(check)
  writing.subscribe(check)
  check()
}
export const retryWriting = () => void work()
