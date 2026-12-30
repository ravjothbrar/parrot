import { describe, expect, it } from "vitest"
import { formatCard, parseNotes } from "../src/lib/cards"
import { canRead, parseFile, placeOf } from "../src/lib/import"
import { readFileSync } from "node:fs"

const read = (name: string, text: string) => { const { cards, notes } = parseFile(name, text); return { cards: cards.map(formatCard), notes } }

describe("notes", () => {
  it("reads one card per line, with or without gaps between them", () => {
    expect(read("a.md", "One? >> 1\nTwo? >> 2\n\n{{Kant}} wrote it\n{{Hume}} woke him")).toEqual({ cards: ["One? >> 1", "Two? >> 2", "{{Kant}} wrote it", "{{Hume}} woke him"], notes: [] })
  })
  it("reads an outline: answers are indented under their question, and the rest is notes", () => {
    const text = "- Deontology\n  - Who founded it? >> Kant\n  - It is about duty\n  - Formulations? >>>\n    - Universal law\n    - Humanity\n  - The {{good will}} is good in itself\n  - A last thought"
    expect(read("a.md", text)).toEqual({
      cards: ["Who founded it? >> Kant", "Formulations? >>>\n- Universal law\n- Humanity", "The {{good will}} is good in itself"],
      notes: ["- Deontology", "- It is about duty", "- A last thought"],
    })
  })
  it("reads what Copy as text writes", () => {
    const text = "Q? >> A\n\nL? >>>\n- a {{b}}\n- c\n\nThe {{x}} is y"
    expect(read("a.txt", text).cards).toEqual(["Q? >> A", "L? >>>\n- a b\n- c", "The {{x}} is y"])
  })
  it("keeps prose whole", () => {
    expect(parseNotes("# Title\n\nSome prose\nover two lines.")).toEqual({ cards: [], notes: ["Title", "Some prose\nover two lines."] })
  })
})

it("reads an outliner's export: arrows, numbered lists, bold, italics and points under points", () => {
  const text = `- # Title
- What is hedonism→The claim that pleasure, as happiness, is the only good
- Preference utilitarianism→** Non-hedonistic**, for the  ***satisfaction of preferences***  * *
- Three *big * claims >>>
    - **What is right?** great**est** good
        - Not *by  itself*
    - Who counts?
- 
- Mill saw a {{progressive }}view, of the {{mind}} 
- Summarise the proof >>1.
    1. A good
        1. Argument
            1. It is desired
    2. The only good
- Bentham ⇒ quantity
    - a → b → c`
  expect(read("a.md", text)).toEqual({
    cards: [
      "What is hedonism >> The claim that pleasure, as happiness, is the only good",
      "Preference utilitarianism >> Non-hedonistic, for the satisfaction of preferences",
      "Three big claims >>>\n- What is right? greatest good\n  - Not by itself\n- Who counts?",
      "Mill saw a {{progressive}} view, of the {{mind}}",
      "Summarise the proof >>>\n- A good\n  - Argument\n    - It is desired\n- The only good",
    ],
    notes: ["- Title", "- Bentham ⇒ quantity\n    - a → b → c"],
  })
})
it("has a sample that is all cards, and survives being copied as text", () => {
  const sample = readFileSync(new URL("../src/app/sample.txt", import.meta.url), "utf8")
  const { cards, notes } = parseNotes(sample)
  expect([cards.length, notes]).toEqual([43, []])
  expect(cards.map(formatCard).join("\n\n")).toBe(sample.trim())
})

it("reads tables, with quotes, headings and several answers", () => {
  expect(read("a.csv", '\uFEFFFront,Back\r\n"Who, exactly?","He said ""me"""\r\nTwo?,a,b\r\n\r\nNo answer,\r\n').cards).toEqual(['Who, exactly? >> He said "me"', "Two? >>>\n- a\n- b"])
  expect(read("a.tsv", "Q\tA").cards).toEqual(["Q >> A"])
})
it("names folders and documents after directories and files", () => {
  expect(placeOf("Philosophy/Ethics/Kant v1.2.md")).toEqual({ folder: "Ethics", doc: "Kant v1.2" })
  expect(placeOf("Philosophy/Ethics/Duty/Kant.md")).toEqual({ folder: "Ethics / Duty", doc: "Kant" })
  expect(placeOf("Philosophy/Kant.md")).toEqual({ folder: "Philosophy", doc: "Kant" })
  expect(placeOf("Kant.md")).toEqual({ folder: "", doc: "Kant" })
  expect(["a.MD", "a.csv", "a.pdf", ".a.md"].map(canRead)).toEqual([true, true, false, false])
})
