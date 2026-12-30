import { describe, expect, it } from "vitest"
import { guessBlank, readSuggestions } from "../src/lib/suggest"

// Real output of the model for a spoken passage, including its habit of writing lists of one.
const OUTPUT = `LIST: What are the two stages of photosynthesis?
- Light dependent reactions
- Calvin cycle

LIST: Where does the Calvin cycle happen?
- Stroma

CLOZE: Crossing over happens in {{prophase one}}.

SINGLE: What is a normal heart rate? | 60 to 100 beats per minute

SKIP: Need to email Miss Patel about the lab report`

describe("readSuggestions", () => {
  it("reads every kind and repairs lists of one", () => {
    expect(readSuggestions(OUTPUT, true)).toEqual([
      { kind: "card", body: { type: "multi", front: "What are the two stages of photosynthesis?", lines: ["Light dependent reactions", "Calvin cycle"] } },
      { kind: "card", body: { type: "single", front: "Where does the Calvin cycle happen?", back: "Stroma" } },
      { kind: "card", body: { type: "cloze", text: "Crossing over happens in {{prophase one}}." } },
      { kind: "card", body: { type: "single", front: "What is a normal heart rate?", back: "60 to 100 beats per minute" } },
      { kind: "skip", text: "Need to email Miss Patel about the lab report" },
    ])
  })
  it("only ever adds to the list as text streams in, one character at a time", () => {
    const all = readSuggestions(OUTPUT, true)
    let before = 0
    for (let n = 0; n <= OUTPUT.length; n++) {
      const now = readSuggestions(OUTPUT.slice(0, n), false)
      expect(now).toEqual(all.slice(0, now.length))
      expect(now.length).toBeGreaterThanOrEqual(before)
      before = now.length
    }
    expect(before).toBe(all.length - 1)
  })
  it("gives a cloze without blanks its obvious one", () => {
    expect(readSuggestions("CLOZE: Photosynthesis is how plants make food.", true)[0]).toMatchObject({ body: { text: "{{Photosynthesis}} is how plants make food." } })
  })
  it("copes with preamble, bold labels, blank answers and noise", () => {
    expect(readSuggestions("Here you go:\n**SINGLE:** Q? | A\n\nSINGLE: nothing here |\n\nSKIP:", true)).toEqual([{ kind: "card", body: { type: "single", front: "Q?", back: "A" } }])
    expect(readSuggestions("", true)).toEqual([])
  })
})

it("guesses the subject, or the longest word", () => {
  expect(guessBlank("The law of demand is a rule.")).toBe("The {{law of demand}} is a rule.")
  expect(guessBlank("Water crosses semipermeable films.")).toBe("Water crosses {{semipermeable}} films.")
})
