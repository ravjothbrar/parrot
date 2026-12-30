import { expect, it } from "vitest"
import { BITE, peck, SEEDS, seedShown } from "../src/lib/peck"

it("puts food only on the next 15% of the bar", () => {
  for (const bar of [0, 0.31, 0.8, 0.99]) {
    const out = SEEDS.filter(s => seedShown(s, bar) > 0)
    expect(out.every(s => s > bar && s <= bar + 0.15)).toBe(true)
    if (bar < 0.85) expect(out.length).toBeGreaterThanOrEqual(4)
  }
  expect(SEEDS.some(s => seedShown(s, 1) > 0)).toBe(false)
})

it("hops first, then has its beak on the line at the bite, and ends upright", () => {
  expect(peck(0.21).hop).toBeCloseTo(1, 1)
  expect(peck(0.21).dip).toBe(0)
  expect(peck(BITE)).toMatchObject({ hop: 0, dip: 1 })
  for (let t = 0; t < 1; t += 0.01) for (const k of ["hop", "reach", "dip"] as const) expect(Math.abs(peck(t + 0.01)[k] - peck(t)[k])).toBeLessThan(0.12)
})
