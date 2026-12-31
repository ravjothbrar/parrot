import { expect, it } from "vitest"
import { Glide } from "../src/lib/glide"

it("turns uneven download steps into one steady walk", () => {
  const g = new Glide(0, 1.5), at: number[] = [0]
  // Progress arrives in lumps: a tenth every second.
  for (let frame = 0; frame < 600; frame++) at.push(g.step(Math.floor(frame / 60) / 10, 1 / 60))
  const steps = at.slice(1).map((x, i) => x - at[i]!)
  expect(Math.min(...steps)).toBeGreaterThanOrEqual(0)
  // From one frame to the next the speed hardly changes, and the walk never stops between lumps.
  const changes = steps.slice(1).map((s, i) => Math.abs(s - steps[i]!))
  expect(Math.max(...changes)).toBeLessThan(0.0001)
  expect(Math.min(...steps.slice(120))).toBeGreaterThan(0.0005)
})

it("arrives without overshooting, at any frame rate", () => {
  for (const fps of [10, 60, 144]) {
    const g = new Glide(0.93, 0.6)
    for (let i = 0; i < fps * 4; i++) expect(g.step(0.2, 1 / fps)).toBeGreaterThanOrEqual(0.2)
    expect(g.value).toBe(0.2)
  }
})

it("sets off gently, also when it is sent elsewhere on the way", () => {
  const g = new Glide(0, 0.8), at = [0, 0]
  for (let i = 0; i < 240; i++) at.push(g.step(i < 30 ? 1 : 0.2, 1 / 60))
  const speeds = at.slice(1).map((x, i) => x - at[i]!), pushes = speeds.slice(1).map((v, i) => v - speeds[i]!)
  // The push builds up over several frames. A plain spring would have all of it in the first.
  expect(Math.max(...pushes.slice(1).map((p, i) => Math.abs(p - pushes[i]!)))).toBeLessThan(0.0025)
  expect(g.value).toBeCloseTo(0.2, 3)
})
