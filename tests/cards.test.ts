import { describe, expect, it } from "vitest"
import { clozeCard, fingerprint, formatCard, items, parseCard, parseNotes, prompt, terms, toggleBlank, words, type Card } from "../src/lib/cards"

const card = (source: string): Card => ({ ...parseCard(source)!, id: "c", created: 0 })

describe("notation", () => {
  it("reads a single-line card", () => {
    expect(parseCard("What does ATP store? >> Energy")).toEqual({ type: "single", front: "What does ATP store?", back: "Energy" })
  })
  it("reads a multi-line card with any bullets", () => {
    expect(parseCard("Stages >>>\n- Prophase\n* Metaphase\n3. Anaphase\nTelophase\n")).toEqual({ type: "multi", front: "Stages", lines: ["Prophase", "Metaphase", "Anaphase", "Telophase"] })
  })
  it("reads a cloze card and trims its blanks", () => {
    expect(parseCard("{{ Osmosis }} moves  water")).toEqual({ type: "cloze", text: "{{Osmosis}} moves water" })
  })
  it("treats a list of one as a single line, and >> with several lines as a list", () => {
    expect(parseCard("Q >>>\n- only")?.type).toBe("single")
    expect(parseCard("Q >>\na\nb")?.type).toBe("multi")
  })
  it("keeps a decimal at the start of an answer", () => {
    expect(parseCard("Pi? >> 3.14")).toMatchObject({ back: "3.14" })
  })
  it.each(["", "just a thought", ">> no question", "no answer >>", "{{}} empty", "{{  }}"])("rejects %j", source => {
    expect(parseCard(source)).toBeNull()
  })
  it.each(["a >> b", "a >>>\n- b\n- c", "{{a}} is b, not {{c}}."])("survives a round trip: %j", source => {
    expect(formatCard(parseCard(source)!)).toBe(source)
  })
})

it("pastes back what it copies, and sets notes apart", () => {
  const sources = ["Q1? >> A1", "Q2? >>>\n- a\n- b", "{{Osmosis}} moves water."]
  const { cards, notes } = parseNotes(`${sources.join("\n\n")}\n\nA plain thought.`)
  expect(cards.map(formatCard)).toEqual(sources)
  expect(notes).toEqual(["A plain thought."])
})

describe("blanks", () => {
  const at = (text: string, word: string) => words(text).findIndex(w => w.text === word)
  it("blanks and unblanks a word without touching punctuation", () => {
    const on = toggleBlank("Water, by osmosis.", at("Water, by osmosis.", "osmosis"))
    expect(on).toBe("Water, by {{osmosis}}.")
    expect(toggleBlank(on, at(on, "osmosis"))).toBe("Water, by osmosis.")
  })
  it("joins neighbours into one term", () => {
    const text = "The {{Calvin}} cycle"
    expect(toggleBlank(text, at(text, "cycle"))).toBe("The {{Calvin cycle}}")
  })
  it("ignores clicks on spaces and out of range", () => {
    expect(toggleBlank("a b", 1)).toBe("a b")
    expect(toggleBlank("a b", 9)).toBe("a b")
  })
  it("never loses a character", () => {
    const text = "In 1919, café-goers' {{pH}} was 7.4 (approx.)"
    expect(words(text).map(w => w.text).join("")).toBe("In 1919, café-goers' pH was 7.4 (approx.)")
  })
})

describe("items", () => {
  it("schedules each distinct blank separately", () => {
    const c = card("{{ATP}} becomes {{ADP}}, and {{ATP}} returns")
    expect(items(c).map(i => i.term)).toEqual(["ATP", "ADP"])
    expect(prompt(items(c)[0]!)).toEqual({ question: "____ becomes ADP, and ____ returns", answer: "ATP" })
  })
  it("asks a list as one item", () => {
    expect(prompt(items(card("Q >>>\n- a\n- b"))[0]!)).toEqual({ question: "Q", answer: "a, b" })
  })
})

it("recognises the same card whatever its punctuation or blanks", () => {
  expect(fingerprint(clozeCard("{{Osmosis}} moves water.")!)).toBe(fingerprint(clozeCard("osmosis moves {{water}}")!))
  expect(terms("{{a}} {{b}} {{a}}")).toEqual(["a", "b"])
})
