import { expect, it, vi } from "vitest"
import { items, parseCard, type Item } from "../src/lib/cards"
import { Rating } from "../src/lib/schedule"
import { Tutor, type TutorDeps } from "../src/lib/tutor"

const item = (id: string, source: string): Item => items({ ...parseCard(source)!, id, created: 0 })[0]!

function setup(deck: Item[], answers: string[], replies?: (string | Error)[]) {
  const log: string[] = [], rated: [string, number][] = []
  const judge: TutorDeps["judge"] = replies ? async function* () {
    const r = replies.shift()!
    if (r instanceof Error) throw r
    for (const piece of r.match(/.{1,3}/gs) ?? []) yield piece
  } : null
  const deps: TutorDeps = {
    speak: async (text, signal) => { if (!signal.aborted) log.push(text) },
    prepare: () => {},
    listen: async () => answers.shift() ?? "skip",
    judge, rate: (key, grade) => rated.push([key, grade]),
    next: seen => deck.find(i => !seen.has(i.key)) ?? null,
  }
  return { tutor: new Tutor(() => deps, () => {}), deps, log, rated }
}
const A = item("a", "Where is the Calvin cycle? >> The stroma"), B = item("b", "Products? >>>\n- Glucose\n- Oxygen")

it("confirms a plain answer at once, without asking the model", async () => {
  const { tutor, log, rated } = setup([A], ["the stroma"], [])
  await tutor.run()
  expect(log).toEqual(["Where is the Calvin cycle?", "Yes."])
  expect(rated).toEqual([["a", Rating.Good]])
  expect(tutor.state).toMatchObject({ phase: "done", asked: 1, right: 1 })
})
it("speaks the model's reply one sentence at a time and grades by its verdict", async () => {
  const { tutor, log, rated } = setup([A, B], ["thylakoid", "glucose"], ["WRONG It's the stroma. That is the fluid.", "CLOSE You missed oxygen."])
  await tutor.run()
  expect(log.slice(1, 3)).toEqual(["It's the stroma.", "That is the fluid."])
  expect(rated).toEqual([["a", Rating.Again], ["b", Rating.Hard]])
})
it("answers a question, stays on the card, and grades the later answer lower", async () => {
  const { tutor, log, rated } = setup([A], ["can you give me a hint", "the stroma"], ["CLOSE It is the fluid part."])
  await tutor.run()
  expect(log).toEqual(["Where is the Calvin cycle?", "It is the fluid part.", "Yes."])
  expect(rated).toEqual([["a", Rating.Hard]])
})
it("lets the learner finish when the tutor asks back", async () => {
  const { tutor, rated } = setup([B], ["glucose", "oxygen as well"], ["CLOSE Yes, glucose. Which gas?", "RIGHT That's both."])
  await tutor.run()
  expect(rated).toEqual([["b", Rating.Hard]])
})
it("still works with no model, and when the model fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  for (const replies of [undefined, [new Error("lost")]]) {
    const { tutor, log, rated } = setup([A], ["thylakoid"], replies)
    await tutor.run()
    expect(log.at(-1)).toBe("Not quite. It's The stroma.")
    expect(rated).toEqual([["a", Rating.Again]])
  }
})
it("moves on without grading when a card is skipped", async () => {
  const { tutor, deps, rated } = setup([A, B], [])
  let calls = 0
  deps.listen = async () => { if (calls++) return "glucose and oxygen"; tutor.skip(); return "" }
  await tutor.run()
  expect(rated).toEqual([["b", Rating.Good]])
})
it("stops for good when ended", async () => {
  const { tutor, deps, log, rated } = setup([A, B], [])
  deps.listen = async () => { tutor.stop(); return "the stroma" }
  await tutor.run()
  expect(tutor.state.phase).toBe("idle")
  expect([log.length, rated.length]).toEqual([1, 0])
})
it("gives the answer after too many questions", async () => {
  const { tutor, log, rated } = setup([A], Array(9).fill("why is that?"), Array(9).fill("ASK Because."))
  await tutor.run()
  expect(log.at(-1)).toBe("The answer is The stroma. Let's move on.")
  expect(rated).toEqual([["a", Rating.Again]])
})
it("ends without grading when it cannot hear", async () => {
  const { tutor, rated } = setup([A, B], Array(20).fill(""))
  await tutor.run()
  expect(tutor.state.phase).toBe("idle")
  expect(rated).toEqual([])
})
/** A reply that waits until it is aborted, as a slow model does. */
const slow = (tutor: Tutor, deps: TutorDeps, act: () => void, first = "") => {
  deps.judge = async function* (_i, _h, _s, signal) {
    if (first) yield first
    setTimeout(act)
    await new Promise(r => signal.addEventListener("abort", r))
  }
  return tutor.run()
}
it("stays ended when stopped while the model is thinking or replying", async () => {
  for (const first of ["", "WRONG It is"]) {
    const { tutor, deps, rated } = setup([A], ["thylakoid"])
    await slow(tutor, deps, () => tutor.stop(), first)
    expect(tutor.state).toMatchObject({ phase: "idle", item: null })
    expect(rated).toEqual([])
  }
})
it("grades nothing when skipped before a verdict", async () => {
  for (const first of ["", "ASK Think of"]) {
    const { tutor, deps, rated } = setup([A], ["thylakoid"])
    await slow(tutor, deps, () => tutor.skip(), first)
    expect(tutor.state).toMatchObject({ phase: "done", asked: 0 })
    expect(rated).toEqual([])
  }
})
it("never speaks half a number", async () => {
  const { tutor, log } = setup([A], ["thylakoid"], ["WRONG The pH is 7.4, slightly basic. Blood is close."])
  await tutor.run()
  expect(log.slice(1)).toEqual(["The pH is 7.4, slightly basic.", "Blood is close."])
})

/** A model whose requests can be counted, and an answer that is said in two goes. */
function hesitant(pauses: string[], final: string) {
  const s = setup([A], []), asked: string[] = [], dropped: string[] = []
  s.deps.judge = async function* (_item, _history, said, signal) {
    asked.push(said)
    signal.addEventListener("abort", () => { if (!finished) dropped.push(said) })
    let finished = false
    await new Promise(r => setTimeout(r, 5))
    if (signal.aborted) return
    finished = true
    yield `WRONG You said ${said}.`
  }
  s.deps.listen = async (_signal, _onWords, onPause) => { pauses.forEach(onPause); return final }
  return { ...s, asked, dropped }
}
it("thinks during the pause, and uses that if nothing more was said", async () => {
  const { tutor, asked, dropped, log } = hesitant(["the thylakoid", "The thylakoid."], "The thylakoid.")
  await tutor.run()
  expect(asked).toEqual(["the thylakoid"])
  expect(dropped).toEqual([])
  expect(log.at(-1)).toBe("You said the thylakoid.")
})
it("thinks again if the learner went on after the pause", async () => {
  const { tutor, asked, dropped, log } = hesitant(["the"], "the thylakoid")
  await tutor.run()
  expect(asked).toEqual(["the", "the thylakoid"])
  expect(dropped).toEqual(["the"])
  expect(log.at(-1)).toBe("You said the thylakoid.")
})
it("drops its early thoughts when the learner ends up right, or skips", async () => {
  const right = hesitant(["the"], "the stroma")
  await right.tutor.run()
  expect([right.dropped, right.log.at(-1)]).toEqual([["the"], "Yes."])
  const skip = hesitant([], "")
  skip.deps.listen = async (_s, _w, onPause) => { onPause("hmm"); skip.tutor.skip(); return "" }
  await skip.tutor.run()
  expect([skip.dropped, skip.rated]).toEqual([["hmm"], []])
})
