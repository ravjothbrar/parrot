import { createEmptyCard, fsrs, Rating, State, type Card as Memory, type CardInput, type Grade } from "ts-fsrs"
import { items, type Card, type Item } from "./cards"

/** Spaced repetition with FSRS: each item is shown again just before it would be forgotten. */
export { Rating, State, type Grade, type Memory }
export type Reviews = Record<string, CardInput>

const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: true })
/** Items in short learning steps may come back this much early instead of ending the session. */
const AHEAD = 20 * 60_000

export const GRADES = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as const satisfies Grade[]
export const GRADE_NAMES = { [Rating.Again]: "Again", [Rating.Hard]: "Hard", [Rating.Good]: "Good", [Rating.Easy]: "Easy" }

const memory = (reviews: Reviews, key: string, now: Date): CardInput => reviews[key] ?? createEmptyCard(now)
export const dueAt = (reviews: Reviews, key: string) => (reviews[key] ? new Date(reviews[key].due).getTime() : null)

export function review(reviews: Reviews, key: string, grade: Grade, now = new Date()): Reviews {
  return { ...reviews, [key]: scheduler.next(memory(reviews, key, now), now, grade).card }
}

/** When each grade would bring the item back. */
export function preview(reviews: Reviews, key: string, now = new Date()): Record<Grade, number> {
  const next = scheduler.repeat(memory(reviews, key, now), now)
  return Object.fromEntries(GRADES.map(g => [g, next[g].card.due.getTime()])) as Record<Grade, number>
}

/** What to practise now: overdue first, then new items in the order they were made, then steps that are nearly due. */
export function queue(cards: Card[], reviews: Reviews, now = Date.now()): Item[] {
  const all = cards.flatMap(items).map(item => ({ item, due: dueAt(reviews, item.key) }))
  const due = all.filter(x => x.due !== null && x.due <= now).sort((a, b) => a.due! - b.due!)
  const fresh = all.filter(x => x.due === null).sort((a, b) => a.item.card.created - b.item.card.created)
  const soon = all
    .filter(x => x.due !== null && x.due > now && x.due <= now + AHEAD && reviews[x.item.key]!.state !== State.Review)
    .sort((a, b) => a.due! - b.due!)
  return [...due, ...fresh, ...soon].map(x => x.item)
}

export function nextDue(cards: Card[], reviews: Reviews): number | null {
  const times = cards.flatMap(items).map(i => dueAt(reviews, i.key)).filter(t => t !== null)
  return times.length ? Math.min(...times) : null
}

/** "10m", "3h", "5d", "2mo", "1y" */
export function span(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000))
  if (m < 60) return `${m}m`
  if (m < 60 * 24) return `${Math.round(m / 60)}h`
  const d = Math.round(m / 1440)
  if (d < 31) return `${d}d`
  return d < 365 ? `${Math.round(d / 30.4)}mo` : `${+(d / 365).toFixed(1)}y`
}
