import { expect, it } from "vitest"
import { Ending, Passages, split, Transcript, type Word } from "../src/lib/dictation"

const w = (s: string): Word[] => s.split(" ").map(text => ({ text, start: 0, end: 0 }))

it("replaces moving words and keeps settled ones", () => {
  const t = new Transcript()
  t.apply([{ type: "partial", open: w("Photo send"), tail: w("the code") }])
  expect(t.text).toBe("Photo send the code")
  t.apply([{ type: "commit", words: w("Photosynthesis is") }, { type: "eou", at: 1, p: 0.9 }, { type: "partial", open: w("light"), tail: [] }])
  expect([t.final, t.draft]).toEqual(["Photosynthesis is", "light"])
})

it("cuts after a full sentence once there is enough, and loses nothing", () => {
  const p = new Passages(5)
  expect(p.next("One two three.")).toBeNull()
  expect(p.next("One two three. Four is 4.5 exactly")).toBeNull()
  expect(p.next("One two three. Four is 4.5 exactly. And then")).toBe("One two three. Four is 4.5 exactly.")
  expect(p.next("One two three. Four is 4.5 exactly. And then some", true)).toBe("And then some")
  expect(p.next("One two three. Four is 4.5 exactly. And then some", true)).toBeNull()
})

it("splits long notes at sentences, and anywhere if it must, without losing a word", () => {
  expect(split("One two. Three four five. Six.", 5)).toEqual(["One two. Three four five.", "Six."])
  const long = Array.from({ length: 23 }, (_, i) => `w${i}`).join(" ")
  const pieces = split(`Hi there. ${long}. Bye.`, 10)
  expect(pieces.join(" ")).toBe(`Hi there. ${long}. Bye.`)
  expect(Math.max(...pieces.map(p => p.split(" ").length))).toBeLessThanOrEqual(10)
  expect(split("  ")).toEqual([])
})

it("ends an answer once the words stop, not once the punctuation does", () => {
  const e = new Ending(), pause = (p: number) => [{ type: "eou" as const, at: 1, p }]
  expect(e.next("", pause(0.9))).toBeNull()
  expect(e.next("In the stroma.", [])).toBe(1500)
  expect(e.next("In the Stroma...", pause(0.2))).toBeNull()
  expect(e.next("In the Stroma, I think", [])).toBe(1500)
  expect(e.next("In the Stroma, I think.", pause(0.8))).toBe(350)
})

it("needs only a short pause after a complete answer", () => {
  const e = new Ending(text => /stroma/i.test(text)), pause = [{ type: "eou" as const, at: 1, p: 0.2 }]
  expect(e.next("In the", pause)).toBe(1500)
  expect(e.next("In the stroma", [])).toBe(1500)
  expect(e.next("In the stroma...", pause)).toBe(350)
})
