import { prompt, type Item } from "../lib/cards"
import type { Exchange } from "../lib/tutor"

/** The prompts themselves live in prompts.json so that scripts/try_prompts.py can run the very same ones. */
export type Task = "cards" | "tutor"

export function cardsMessage(passage: string, before: string): string {
  return before ? `(Already done, for context only: ${before})\n\n${passage}` : passage
}

export function tutorMessage(item: Item, history: Exchange[], said: string): string {
  const { question, answer } = prompt(item)
  const earlier = history.slice(-3).map(h => `Student said: ${h.said}\nYou said: ${h.reply}`)
  return [`Question: ${question}`, `Correct answer: ${answer}`, ...earlier, `Student said: ${said}`].join("\n")
}
