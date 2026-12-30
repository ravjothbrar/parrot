import { expect, it, vi } from "vitest"
import { items, parseCard } from "../src/lib/cards"
import { Ending } from "../src/lib/dictation"
import { mark } from "../src/lib/mark"
import { Rating } from "../src/lib/schedule"

const item = (source: string) => items({ ...parseCard(source)!, id: "a", created: 0 })[0]!
const card = item("Three claims? >>>\n- Consequentialism\n- Hedonism\n- Equality")
async function* says(text: string) { yield* text.match(/.{1,4}/gs) ?? [] }

it("suggests the grade that fits the model's judgement, and says why", async () => {
  expect(await mark(card, "consequences and pleasure", says("CLOSE You missed equality."))).toEqual({ grade: Rating.Hard, title: "Close.", note: "You missed equality." })
  expect(await mark(card, "duty", says("WRONG It is about outcomes."))).toMatchObject({ grade: Rating.Again })
  expect(await mark(card, "outcomes, pleasure, everyone equal", says("RIGHT Yes."))).toMatchObject({ grade: Rating.Good })
})
it("doesn't trouble the model with what is plain", async () => {
  const never = (async function* () { throw new Error("asked") })()
  expect(await mark(card, "equality, hedonism, consequentialism", never)).toMatchObject({ grade: Rating.Good })
  expect(await mark(card, "no idea", never)).toMatchObject({ grade: Rating.Again })
})
it("goes by key words when there is no model, or it gives no judgement", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const broken = (async function* () { yield "RI"; throw new Error("lost") })()
  for (const reply of [null, says("Good question, let me think."), broken]) expect(await mark(card, "hedonism and equality", reply)).toMatchObject({ grade: Rating.Hard })
})
it("gives a speaker who has to think longer, unless the whole answer is out", () => {
  const eou = [{ type: "eou", at: 1, p: 0.9 }] as const
  const patient = new Ending(said => said === "all of it", 4000)
  expect(patient.next("the first", [...eou])).toBe(4000)
  expect(patient.next("the first", [...eou])).toBeNull()
  expect(patient.next("all of it", [...eou])).toBe(350)
})
