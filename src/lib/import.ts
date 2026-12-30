import { answerCard, parseNotes, type CardBody } from "./cards"

export type Imported = { cards: CardBody[]; notes: string[] }
export const READABLE = [".md", ".markdown", ".txt", ".csv", ".tsv"]
export const canRead = (name: string) => READABLE.some(end => name.toLowerCase().endsWith(end)) && !name.startsWith(".")

/** Reads a file as cards and notes. Tables have a question in the first column and its answers in the rest. */
export function parseFile(name: string, text: string): Imported {
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  const table = /\.(csv|tsv)$/i.exec(name)
  if (!table) return parseNotes(text)
  const [first, ...rest] = parseTable(text, table[1]!.toLowerCase() === "tsv" ? "\t" : ",")
  const headed = first && /^(front|question|term|prompt)$/i.test(first[0]!.trim())
  const rows = headed ? rest : [first ?? [], ...rest]
  return { cards: rows.flatMap(([front = "", ...answers]) => answerCard(front, answers) ?? []), notes: [] }
}

function parseTable(text: string, comma: string): string[][] {
  const rows: string[][] = [[""]]
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!, row = rows.at(-1)!
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c
      else if (text[i + 1] === '"') { row[row.length - 1] += c; i++ }
      else quoted = false
    }
    else if (c === '"' && !row.at(-1)) quoted = true
    else if (c === comma) row.push("")
    else if (c === "\n") rows.push([""])
    else row[row.length - 1] += c
  }
  return rows.filter(r => r.some(cell => cell.trim()))
}

/** Where a file goes: its directory names the folder and its own name the document. */
export function placeOf(path: string): { folder: string; doc: string } {
  const parts = path.split("/").filter(Boolean)
  const file = parts.pop() ?? ""
  // The directory that was chosen only names a folder for the files directly inside it.
  const inside = parts.length > 1 ? parts.slice(1) : parts
  return { folder: inside.join(" / "), doc: file.replace(/\.[^.]+$/, "") }
}
