import { canRead, parseFile, placeOf, READABLE } from "../lib/import"
import { addCards, addDoc, addFolder, addPassage, backup, deck, restore, together } from "./deck"

/** Asks for files, or for a whole directory. Resolves with none if the question is dismissed. */
function choose({ directory = false, accept = "" } = {}): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement("input")
    Object.assign(input, { type: "file", multiple: !accept.includes("json"), accept, webkitdirectory: directory })
    input.onchange = () => resolve([...(input.files ?? [])])
    input.oncancel = () => resolve([])
    input.click()
  })
}

export const chooseFiles = () => choose({ accept: READABLE.join() })
export const chooseDirectory = () => choose({ directory: true })

/**
 * Each file becomes a document, in `folder` or in one named after the directory it was in. Files that can't be read are
 * left alone and counted. Returns what happened, in words.
 */
export async function importFiles(files: File[], folder?: string): Promise<string> {
  const chosen = files.filter(f => canRead(f.name)).sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true }))
  const read = await Promise.all(chosen.map(async f => ({ ...parseFile(f.name, await f.text()), ...placeOf(f.webkitRelativePath || f.name) })))
  let cards = 0, notes = 0
  together(() => {
    for (const found of read) {
      const name = found.folder || "Imported"
      const doc = addDoc(folder ?? deck.get().folders.find(f => f.name === name)?.id ?? addFolder(name), found.doc)
      if (found.cards.length) addCards(doc, found.cards)
      if (found.notes.length) { addPassage({ doc, text: found.notes.join("\n\n"), before: "" }); notes++ }
      cards += found.cards.length
    }
  })
  const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
  const skipped = files.filter(f => !f.name.startsWith(".")).length - chosen.length
  return [
    chosen.length ? `Imported ${many(chosen.length, "document")} and ${many(cards, "card")}.` : "Nothing to import.",
    notes && `${many(notes, "document")} ${notes === 1 ? "has" : "have"} notes for Gemma to make into cards.`,
    skipped > 0 && `Skipped ${many(skipped, "file")}: only text, Markdown, CSV and TSV can be read.`,
  ].filter(Boolean).join(" ")
}

export function saveBackup() {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([backup()], { type: "application/json" }))
  link.download = `parrot-${new Date().toLocaleDateString("sv")}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

export async function restoreBackup(): Promise<string | null> {
  const [file] = await choose({ accept: ".json,application/json" })
  if (!file) return null
  const cards = restore(await file.text())
  return cards === null ? "That isn't a Parrot backup." : cards === 0 ? "Every card in that backup is already here." : `Brought back ${cards} ${cards === 1 ? "card" : "cards"}.`
}
