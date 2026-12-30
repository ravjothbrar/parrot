import { describe, expect, it } from "vitest"
import { insert, nextField, type Kind } from "../src/lib/insert"

/** Text with | for the caret, or a pair of them around a selection. */
const read = (s: string) => {
  const [a, b, c] = s.split("|") as [string, string, string?]
  return { text: a + b + (c ?? ""), start: a.length, end: a.length + (c === undefined ? 0 : b.length) }
}
const show = ({ text, start, end }: ReturnType<typeof read>) =>
  start === end ? `${text.slice(0, start)}|${text.slice(start)}` : `${text.slice(0, start)}|${text.slice(start, end)}|${text.slice(end)}`
const press = (kind: Kind, s: string) => show(insert(kind, read(s)))

describe("insert", () => {
  it("makes a flashcard", () => {
    expect(press("card", "Who wrote the Republic?|")).toBe("Who wrote the Republic? >> |")
    expect(press("card", "|")).toBe("| >> ")
    expect(press("card", "Who?| >> Plato")).toBe("Who? >> Plato|")
  })
  it("makes a list, adds to it, and turns a flashcard into one", () => {
    expect(press("list", "Virtues?|")).toBe("Virtues? >>>\n- |")
    expect(press("list", "|")).toBe("| >>>\n- ")
    expect(press("list", "Virtues? >>>\n- Wisdom|")).toBe("Virtues? >>>\n- Wisdom\n- |")
    expect(press("list", "Virtues? >>>\n- |")).toBe("Virtues? >>>\n- |")
    expect(press("list", "Virtues? >> Wisdom|")).toBe("Virtues? >>>\n- Wisdom\n- |")
  })
  it("blanks a selection or the word at the caret, and shows it again", () => {
    expect(press("cloze", "The |social contract| binds")).toBe("The {{social contract}}| binds")
    expect(press("cloze", "The |contract |binds")).toBe("The {{contract}}| binds")
    expect(press("cloze", "Rouss|eau wrote")).toBe("{{Rousseau}}| wrote")
    expect(press("cloze", "Written by |")).toBe("Written by {{|}}")
    expect(press("cloze", "{{Rouss|eau}} wrote")).toBe("|Rousseau| wrote")
  })
})

it("tabs from the question to the answer", () => {
  expect(nextField(read("Who?| >> "))).toBe(8)
  expect(nextField(read("Who? >> Pl|ato"))).toBeNull()
  expect(nextField(read("Just notes|"))).toBeNull()
})
