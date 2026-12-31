import { describe, expect, it } from "vitest"
import { asked, gaveUp, quickGrade, readReply, roughGrade, sentences } from "../src/lib/grade"
import { tutorMessage } from "../src/ai/prompts"
import { soundsLike, unheard } from "../src/lib/sounds"
import { speakable, spokenQuestion } from "../src/lib/speakable"
import { parseCard } from "../src/lib/cards"

describe("quickGrade confirms only what is certain", () => {
  it.each([
    ["In the stroma", "the stroma"], ["In the stroma", "Um, I think it's in the stroma."], ["Yes", "yes"], ["Vitamin A", "vitamin A"],
    ["60 to 100 beats", "60 to 100 beats"], ["4 chambers", "four chambers"], ["1,000 kg", "1000 kg"], ["Light reactions", "light reaction"],
  ])("%j is answered by %j", (expected, said) => expect(quickGrade(expected, said)).toBe("right"))
  it.each([
    ["Oxygen", "not oxygen"], ["Oxygen", "is it oxygen?"], ["Oxygen", "carbon dioxide nitrogen hydrogen or oxygen"], ["Glucose, oxygen", "glucose"], ["Oxygen", ""], ["From high to low", "from low to high"], ["Vitamin A", "vitamin C"], ["Sodium", "sodium or potassium"], ["Oxygen", "carbon dioxide and oxygen"], ["Glucose, oxygen", "oxygen glucose"],
  ])("%j is left open by %j", (expected, said) => expect(quickGrade(expected, said)).toBeNull())
})

it("lets the items of a list come in any order", () => {
  expect(quickGrade("Prophase, metaphase", "metaphase and prophase", true)).toBe("right")
  expect(quickGrade("Prophase, metaphase", "metaphase", true)).toBeNull()
})

describe("roughGrade", () => {
  it.each([
    ["Glucose, oxygen", "glucose", "close"], ["Stroma", "thylakoid", "wrong"], ["Stroma", "I don’t know", "wrong"], ["Stroma", "can you give me a hint", "ask"],
    ["Demand falls when price rises", "demand falls if the price rises", "right"], ["It is reversible", "it is not reversible", "wrong"],
  ] as const)("%j, %j is %s", (expected, said, verdict) => expect(roughGrade(expected, said)).toBe(verdict))
})

it("tells questions from answers that start like questions", () => {
  for (const q of ["What does ACK stand for", "wait, why does it matter", "Can you explain", "is that a place?", "um what's a stroma"]) expect(asked(q), q).toBe(true)
  for (const a of ["How plants turn light into energy", "When price goes up demand goes down", "Where the ribosomes are", "The stroma"]) expect(asked(a), a).toBe(false)
})
it("knows giving up from mentioning it", () => {
  expect(gaveUp("no idea")).toBe(true)
  expect(gaveUp("Electrons pass along a chain of proteins inside the inner mitochondrial membrane")).toBe(false)
})

describe("readReply", () => {
  it("waits for the whole verdict, then splits it from the speech", () => {
    expect(readReply("CLO", false)).toBeNull()
    expect(readReply("CLOSE You missed oxygen.", false)).toEqual({ verdict: "close", speech: "You missed oxygen." })
    expect(readReply("RIGHT", true)).toEqual({ verdict: "right", speech: "" })
    expect(readReply("**WRONG**: It's the stroma.", true)).toEqual({ verdict: "wrong", speech: "It's the stroma." })
  })
  it("grades nothing when the model forgets its verdict", () => {
    expect(readReply("Good question. It means acknowledge.", true)?.verdict).toBe("ask")
  })
})

describe("unheard", () => {
  const phases = ["Prophase", "Metaphase", "Anaphase", "Telophase"]
  it("finds the parts of a list that were left out", () => {
    expect(unheard(phases, "prophase, metaphase and telophase")).toEqual(["Anaphase"])
    expect(unheard(phases, "pro phase meta phase anna phase and tell a phase")).toEqual([])
    expect(unheard(["Fecundity - it leads to more pleasure", "Purity", "DNA"], "purity and RNA")).toEqual(["Fecundity", "DNA"])
    expect(unheard(phases, "")).toEqual(phases)
  })
  it("leaves parts that could be put in other words alone", () => {
    expect(unheard(["We value real experiences", "We value being in contact with reality"], "reality matters")).toBeNull()
  })
  it("tells Gemma, counting what was said in earlier turns", () => {
    const item = { key: "a", card: { ...parseCard("Phases? >>>\n- Prophase\n- Metaphase\n- Anaphase\n- Telophase")!, id: "a", created: 0 } }
    expect(tutorMessage(item, [], "prophase metaphase telophase")).toMatch(/\(Note: not heard: Anaphase\.\)$/)
    expect(tutorMessage(item, [{ said: "prophase metaphase telophase", reply: "Which one is missing?" }], "anaphase")).toMatch(/\(Note: every part was heard\.\)$/)
    expect(tutorMessage(item, [], "no idea")).not.toContain("Note")
  })
})
it("reads a verdict that was said twice once", () => {
  expect(readReply("RIGHT RIGHT, hedonism.", true)).toEqual({ verdict: "right", speech: "Hedonism." })
})

describe("soundsLike", () => {
  it.each([
    ["Hedonism", "he don ism"], ["Nozick's experience machine", "no six experience machine"], ["Tyranny of the majority", "tierney of the majority"],
    ["The stroma", "in the stroller"], ["egalitarian", "a gala terian"], ["Deontology", "de ontology"],
    // These are for Gemma to tell apart, by what they mean.
    ["Efferent neurons", "afferent neurons"],
  ])("%j can be heard as %j", (answer, said) => expect(soundsLike(answer, said)).toBe(true))
  it.each([
    ["Metaphase", "photosynthesis"], ["Glucose, oxygen", "glucose"], ["Fallacy of composition", "I have no idea"], ["DNA", "RNA"], ["Hedonism", ""],
    ["The means of calculating pleasures and pains of a single action", "The means of calculating pleasures of a single action"],
  ])("%j is not heard as %j", (answer, said) => expect(soundsLike(answer, said)).toBe(false))
  it("reaches Gemma as a note, and without Gemma counts as close", () => {
    const item = { key: "a", card: { ...parseCard("Only pleasure is good? >> Hedonism")!, id: "a", created: 0 } }
    expect(tutorMessage(item, [], "he don ism")).toMatch(/Student said: he don ism\n\(Note: this sounds like the correct answer\.\)$/)
    expect(tutorMessage(item, [], "duty")).not.toContain("Note")
    expect(roughGrade("Hedonism", "he don ism")).toBe("close")
  })
})

it("releases sentences only once they are whole", () => {
  expect(sentences("Yes. It is 3.5 kilos, whi", false)).toEqual(["Yes."])
  expect(sentences("The pH is 7.", false)).toEqual([])
  expect(sentences("It's called \"osmosis.\" Water moves.", true)).toEqual(["It's called \"osmosis.\"", "Water moves."])
  expect(sentences("Yes. It is 3.5 kilos! Right", true)).toEqual(["Yes.", "It is 3.5 kilos!", "Right"])
  expect(sentences("", true)).toEqual([])
})

it("turns symbols into speech", () => {
  expect(speakable("pH ≥ 7 → **basic** (50%)")).toBe("pH at least 7 to basic 50 percent")
  expect(speakable("60–100 beats")).toBe("60 to 100 beats")
  const item = { key: "c", card: { ...parseCard("{{Osmosis}} moves {{water}}.")!, id: "c", created: 0 }, term: "Osmosis" }
  expect(spokenQuestion(item)).toBe("Fill in the blank. blank moves water.")
})
