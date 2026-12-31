import { nested, prompt, type Item } from "../lib/cards"
import { soundsLike, unheard } from "../lib/sounds"
import type { Exchange } from "../lib/tutor"

/** The prompts themselves live in prompts.json so that scripts/try_prompts.py can run the very same ones. */
export type Task = "cards" | "tutor"

export function cardsMessage(passage: string, before: string): string {
  return before ? `(Already done, for context only: ${before})\n\n${passage}` : passage
}

/**
 * Gemma reads letters and is bad at counting, so it is told what an ear would notice and which parts of a list were left
 * out. The tutor's instructions explain these notes.
 */
function note(item: Item, answer: string, said: string): string[] {
  if (item.card.type !== "multi") return soundsLike(answer, said) ? ["(Note: this sounds like the correct answer.)"] : []
  const missing = unheard(item.card.lines.map(l => nested(l).text), said)
  // When hardly anything matches, a list of everything is no help.
  if (!missing || missing.length > item.card.lines.length / 2) return []
  return [missing.length ? `(Note: not heard: ${missing.join(", ")}.)` : "(Note: every part was heard.)"]
}

export function tutorMessage(item: Item, history: Exchange[], said: string): string {
  const { question, answer } = prompt(item)
  const earlier = history.slice(-3).map(h => `Student said: ${h.said}\nYou said: ${h.reply}`)
  const everything = [...history.map(h => h.said), said].join(" ")
  return [`Question: ${question}`, `Correct answer: ${answer}`, ...earlier, `Student said: ${said}`, ...note(item, answer, item.card.type === "multi" ? everything : said)].join("\n")
}
