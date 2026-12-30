import { expect, it } from "vitest"
import { moveBefore, putBack } from "../src/lib/order"
import { search } from "../src/lib/search"

const all = (s: string) => [...s].map(id => ({ id }))
const ids = (x: { id: string }[]) => x.map(y => y.id).join("")

it("moves a card within its document only", () => {
  const mine = (x: { id: string }) => /[a-z]/.test(x.id)
  expect(ids(moveBefore(all("aXbYc"), "c", "a", mine))).toBe("caXbY")
  expect(ids(moveBefore(all("aXbYcZ"), "a", null, mine))).toBe("XbYcaZ")
  expect(ids(moveBefore(all("abc"), "a", "a", mine))).toBe("abc")
  expect(ids(moveBefore(all("abc"), "a", "gone", mine))).toBe("abc")
})
it("puts removed cards back where they were, around whatever is new", () => {
  expect(ids(putBack(all("acN"), all("bd"), [..."abcd"]))).toBe("abcdN")
  expect(ids(putBack(all("bN"), all("a"), [..."ab"]))).toBe("abN")
})
it("finds cards by the beginnings of words, whatever the accents and capitals", () => {
  const cards = [{ type: "single", front: "Who wrote Émile?", back: "Rousseau" }, { type: "cloze", text: "{{Plato}} wrote the Republic" }] as const
  expect(search([...cards], "emi rous")).toEqual([cards[0]])
  expect(search([...cards], "WROTE")).toHaveLength(2)
  expect(search([...cards], "lato")).toHaveLength(0)
  expect(search([...cards], " ")).toHaveLength(0)
})
