import { ears, listenOnce, openMicrophone } from "../ai/ears"
import { gemma, generate } from "../ai/gemma"
import { tutorMessage } from "../ai/prompts"
import { prompt, type Item } from "../lib/cards"
import { Ending } from "../lib/dictation"
import { Early } from "../lib/early"
import { quickGrade } from "../lib/grade"
import { mark, plainMark, type Mark } from "../lib/mark"
import { createStore } from "../lib/store"
import { sameWords } from "../lib/tutor"

/** An answer given in Practise, on its way to a suggested grade. `visit` is the card, and which time round it is. */
export type Marking = { visit: string; phase: "idle" | "starting" | "listening" | "checking" | "done"; said: string; mark: Mark | null; error: string | null }
const IDLE: Marking = { visit: "", phase: "idle", said: "", mark: null, error: null }
export const marking = createStore<Marking>(IDLE)

let session = new AbortController(), enough = new AbortController()
function begin(): AbortSignal {
  session.abort()
  session = new AbortController()
  return session.signal
}
const judge = (item: Item, said: string) => (signal: AbortSignal) => generate("tutor", tutorMessage(item, [], said), signal)

async function check(visit: string, item: Item, said: string, signal: AbortSignal, early?: Early) {
  marking.set({ ...IDLE, visit, phase: "checking", said })
  const reply = early ? early.read(signal) : gemma.get().status === "ready" ? judge(item, said)(signal) : null
  const result = await mark(item, said, reply)
  if (!signal.aborted) marking.set(m => ({ ...m, phase: "done", mark: result }))
}

export const checkTyped = (visit: string, item: Item, said: string) => check(visit, item, said, begin())

/** Listens to an answer, and starts comparing it at every pause, so that the mark is ready soon after the last word. */
export async function sayAnswer(visit: string, item: Item) {
  const signal = begin()
  enough = new AbortController()
  marking.set({ ...IDLE, visit, phase: "starting" })
  const failed = (error: string) => { if (!signal.aborted) marking.set({ ...IDLE, visit, error }) }
  let mic
  try { mic = await openMicrophone({ aloud: false }, () => !signal.aborted) }
  catch (e) { return failed((e as Error).message) }
  if (!mic) return
  marking.set({ ...IDLE, visit, phase: "listening" })
  const { question, answer } = prompt(item), list = item.card.type === "multi"
  const ending = new Ending(said => quickGrade(answer, said, list) === "right", list ? 4000 : 2200)
  let early: { said: string; reply: Early } | null = null
  const think = (said: string) => {
    if (signal.aborted || gemma.get().status !== "ready" || !sameWords(said) || sameWords(said) === early?.said || plainMark(item, said)) return
    early?.reply.drop()
    early = { said: sameWords(said), reply: new Early(judge(item, said)) }
  }
  let said = ""
  try { said = await listenOnce(mic, `${answer}, ${question.replaceAll("_", "")}`, ending, signal, said => marking.set(m => ({ ...m, said })), think, enough.signal) }
  finally { mic.close() }
  const ready = early as { said: string; reply: Early } | null
  const useful = !signal.aborted && ready?.said === sameWords(said)
  if (!useful) ready?.reply.drop()
  if (signal.aborted) return
  if (!said.trim()) return failed(ears.get().status === "failed" ? "Speech recognition stopped. Try again, or type your answer." : "I didn't hear anything.")
  await check(visit, item, said, signal, useful ? ready!.reply : undefined)
}

/** The answer is finished, without waiting for the pause that would show it. */
export const doneSpeaking = () => enough.abort()
export function stopMarking() { session.abort(); if (marking.get() !== IDLE) marking.set(IDLE) }
