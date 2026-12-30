import { listenOnce, openMicrophone, type Microphone } from "../ai/ears"
import { gemma, generate } from "../ai/gemma"
import { tutorMessage } from "../ai/prompts"
import { prepareSpeech, speak, unlockVoice } from "../ai/voice"
import { items, prompt } from "../lib/cards"
import { Ending } from "../lib/dictation"
import { quickGrade } from "../lib/grade"
import { queue } from "../lib/schedule"
import { createStore } from "../lib/store"
import { Tutor, type TutorState } from "../lib/tutor"
import { deck, rate, scope, scoped } from "./deck"

export const tutoring = createStore<TutorState & { starting: boolean; error: string | null; muted: boolean }>({
  phase: "idle", item: null, said: "", reply: "", verdict: null, asked: 0, right: 0, starting: false, error: null, muted: false,
})
let mic: Microphone | null = null
let typed: ((text: string) => void) | null = null

const tutor = new Tutor(
  () => ({
    speak,
    prepare: prepareSpeech,
    rate,
    // Due cards first. When nothing is due, the tutor still goes through the rest of the deck.
    next: seen => {
      const { reviews } = deck.get(), cards = scoped(deck.get(), scope.get())
      return [...queue(cards, reviews), ...cards.flatMap(items)].find(i => !seen.has(i.key)) ?? null
    },
    listen: hearAnswer,
    judge: gemma.get().status === "ready" ? (item, history, said, signal) => generate("tutor", tutorMessage(item, history, said), signal) : null,
  }),
  state => tutoring.set(t => ({ ...t, ...state })),
)

/** Waits for a spoken answer or a typed one, whichever comes first. */
function hearAnswer(signal: AbortSignal, onWords: (text: string) => void, onPause: (text: string) => void): Promise<string> {
  const settled = new AbortController()
  const either = AbortSignal.any([signal, settled.signal])
  const item = tutor.state.item!
  const { question, answer } = prompt(item)
  const answers = [
    new Promise<string>(resolve => {
      typed = resolve
      either.addEventListener("abort", () => resolve(""))
    }),
  ]
  if (mic) {
    // Once the whole answer has been said, a short pause is enough.
    const ending = new Ending(said => quickGrade(answer, said, item.card.type === "multi") === "right")
    answers.push(listenOnce(mic, `${answer}, ${question.replaceAll("_", "")}`, ending, either, onWords, onPause))
  }
  return Promise.race(answers).finally(() => { typed = null; settled.abort() })
}

let attempt = 0

export async function startTutor() {
  const mine = ++attempt
  const wanted = () => mine === attempt
  tutoring.set(t => ({ ...t, starting: true, error: null }))
  let opened: Microphone | null = null
  let error: string | null = null
  try {
    await unlockVoice()
    opened = await openMicrophone({ aloud: true }, wanted)
  } catch (e) {
    // Without a microphone the tutor still speaks, and answers can be typed.
    error = `${(e as Error).message} You can type your answers.`
  }
  if (!wanted()) return
  mic = opened
  tutoring.set(t => ({ ...t, starting: false, muted: !opened, error }))
  await tutor.run()
  opened?.close()
  if (!wanted()) return
  mic = null
  if (tutoring.get().phase === "idle" && opened) tutoring.set(t => ({ ...t, error: "Speech recognition stopped. Start again to carry on." }))
}

export function stopTutor() {
  attempt++
  tutor.stop()
  mic?.close()
  mic = null
  tutoring.set(t => ({ ...t, starting: false, error: null }))
}
export const skipCard = () => tutor.skip()
export const interruptTutor = () => tutor.interrupt()

/** Returns whether the answer was taken. Mid-reply it only hurries the tutor along, so it can't land on the wrong card. */
export function answerByTyping(text: string): boolean {
  const { phase } = tutor.state
  tutor.interrupt()
  if (phase !== "asking" && phase !== "listening") return false
  // An interrupted question gives way to listening a moment later; then the typed answer goes in.
  const deliver = (tries: number) => { if (typed) typed(text); else if (tries) setTimeout(deliver, 20, tries - 1) }
  deliver(25)
  return true
}
