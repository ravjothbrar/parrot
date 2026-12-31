import { expect, it } from "vitest"
import { BITE, crumbShown, peck, PECK_SECONDS, scatter } from "../src/lib/peck"

it("puts food only on the next 15% of the bar, and never leaves the bird without any", () => {
  for (let run = 0; run < 50; run++) {
    const crumbs = scatter().map(c => c.at)
    for (const bar of [0, 0.31, 0.8]) {
      const out = crumbs.filter(c => crumbShown(c, bar) > 0)
      expect(out.length).toBeGreaterThan(0)
      expect(out.every(c => c > bar && c <= bar + 0.15)).toBe(true)
    }
    expect(crumbs.some(c => crumbShown(c, 1) > 0)).toBe(false)
  }
})
it("scatters differently every time, in order and unevenly", () => {
  const [a, b] = [scatter(), scatter()].map(all => all.map(c => c.at)) as [number[], number[]]
  expect(a).not.toEqual(b)
  const gaps = a.slice(1).map((x, i) => x - a[i]!)
  expect(Math.min(...gaps)).toBeGreaterThan(0)
  expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(2)
})

it("hops first, then has its beak on the line at the bite, and ends upright", () => {
  expect(peck(0.21).hop).toBeCloseTo(1, 1)
  expect(peck(0.21).dip).toBe(0)
  expect(peck(BITE)).toMatchObject({ hop: 0, dip: 1 })
  for (let t = 0; t < 1; t += 0.01) for (const k of ["hop", "reach", "dip"] as const) expect(Math.abs(peck(t + 0.01)[k] - peck(t)[k])).toBeLessThan(0.12)
})

it("has no jolt anywhere in a peck", () => {
  const frame = 1 / 60 / PECK_SECONDS
  for (const k of ["hop", "reach", "dip"] as const) {
    for (let t = -0.05; t < 1.05; t += frame) expect(Math.abs(peck(t + frame)[k] - 2 * peck(t)[k] + peck(t - frame)[k])).toBeLessThan(0.035)
  }
})
