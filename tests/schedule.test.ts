import { describe, expect, it } from "vitest"
import { parseCard, type Card } from "../src/lib/cards"
import { nextDue, preview, queue, Rating, review, span, type Reviews } from "../src/lib/schedule"

const now = new Date("2030-01-01T09:00:00Z")
const later = (days: number) => new Date(now.getTime() + days * 86_400_000)
const card = (id: string, source: string, created = 0): Card => ({ ...parseCard(source)!, id, created })
const cards = [card("b", "B >> b", 2), card("a", "{{x}} and {{y}}", 1)]
const keys = (r: Reviews, at = now) => queue(cards, r, at.getTime()).map(i => i.key)

describe("queue", () => {
  it("shows new items oldest first", () => expect(keys({})).toEqual(["a:x", "a:y", "b"]))
  it("brings a forgotten card back within the session, after new ones", () => {
    expect(keys(review({}, "a:x", Rating.Again, now))).toEqual(["a:y", "b", "a:x"])
  })
  it("retires an easy card until it is due, then puts it first", () => {
    const r = review({}, "b", Rating.Easy, now)
    expect(keys(r)).toEqual(["a:x", "a:y"])
    expect(keys(r, later(60))[0]).toBe("b")
  })
  it("survives being saved as JSON", () => {
    const saved = JSON.parse(JSON.stringify(review({}, "b", Rating.Easy, now))) as Reviews
    expect(keys(saved, later(60))[0]).toBe("b")
    expect(() => review(saved, "b", Rating.Good, later(60))).not.toThrow()
  })
})

it("spaces reviews further apart each time they succeed", () => {
  let r: Reviews = {}, at = now
  const gaps: number[] = []
  for (let i = 0; i < 5; i++) {
    r = review(r, "b", Rating.Good, at)
    const due = nextDue([cards[0]!], r)!
    gaps.push(due - at.getTime())
    at = new Date(due)
  }
  expect(gaps).toEqual(gaps.toSorted((a, b) => a - b))
  expect(gaps.at(-1)).toBeGreaterThan(14 * 86_400_000)
})
it("previews a longer wait for better grades", () => {
  const p = preview({}, "b", now)
  expect(p[Rating.Again]).toBeLessThan(p[Rating.Good])
  expect(p[Rating.Good]).toBeLessThan(p[Rating.Easy])
})
it("writes waits briefly", () => {
  expect([0, 10, 90, 60 * 30, 1440 * 5, 1440 * 60, 1440 * 800].map(m => span(m * 60_000))).toEqual(["1m", "10m", "2h", "1d", "5d", "2mo", "2.2y"])
})
