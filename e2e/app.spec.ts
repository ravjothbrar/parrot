import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test, type Page } from "@playwright/test"

test.beforeEach(({ page }) => { page.on("pageerror", e => { throw e }) })
const deckOf = (page: Page) => page.getByRole("list", { name: "Cards" }).locator("> li")
const type = async (page: Page, text: string) => {
  const box = page.getByLabel("Type a card or notes")
  await box.fill(text)
  await box.press("Enter")
}
const newDoc = async (page: Page) => {
  await page.goto("/")
  await page.getByRole("button", { name: "New folder" }).click()
  await page.getByRole("button", { name: "New document" }).click()
  await expect(page.getByLabel("Document name")).toBeFocused()
}
const seed = (page: Page, deck: object) => page.addInitScript(d => { localStorage.getItem("parrot.deck.v1") ?? localStorage.setItem("parrot.deck.v1", JSON.stringify(d)) }, deck)

test("types, edits, deletes and restores cards, and keeps them after a reload", async ({ page }) => {
  await newDoc(page)
  await type(page, "Where is the stroma? >> In the chloroplast")
  await type(page, "{{Osmosis}} moves water")
  const box = page.getByLabel("Type a card or notes")
  await box.pressSequentially("Stages >>>\nProphase\nMetaphase\n")
  await box.press("Enter")
  await expect(box).toHaveValue("")

  // Clicking a word blanks it.
  await page.getByRole("button", { name: "water" }).click()
  await expect(page.getByRole("button", { name: "water" })).toHaveAttribute("aria-pressed", "true")

  const row = page.getByRole("listitem").filter({ hasText: "Where is the stroma?" })
  await row.hover()
  await row.getByRole("button", { name: "Edit" }).click()
  await page.getByLabel("Edit card").fill("no arrow")
  await page.getByLabel("Edit card").press("Enter")
  await expect(page.getByText("Write it as")).toBeVisible()
  await page.getByLabel("Edit card").fill("Where is the stroma? >> Inside the chloroplast")
  await page.getByLabel("Edit card").press("Enter")
  await expect(row).toContainText("Inside the chloroplast")

  await row.hover()
  await row.getByRole("button", { name: "Delete" }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(row).toHaveCount(1)

  await page.reload()
  await expect(page.getByText("Inside the chloroplast")).toBeVisible()
  await expect(page.getByText("Metaphase")).toBeVisible()
})

test("keeps, edits and drops suggestions", async ({ page }) => {
  await seed(page, { pending: [
    { id: "1", body: { type: "single", front: "First?", back: "One" } },
    { id: "2", body: { type: "single", front: "Second?", back: "Two" } },
    { id: "3", body: { type: "cloze", text: "{{Third}} thing" } },
    { id: "4", skipped: "Email the teacher" },
  ] })
  await page.goto("/#cards/first")
  const suggested = page.getByRole("region", { name: "Suggested" }).getByRole("listitem")
  await suggested.filter({ hasText: "First?" }).getByRole("button", { name: "Drop" }).click()
  await suggested.filter({ hasText: "Second?" }).getByRole("button", { name: "Keep" }).click()
  await page.getByRole("button", { name: "Keep it" }).click()
  await expect(deckOf(page)).toHaveCount(2)
  await page.getByRole("button", { name: "Clear" }).click()
  await expect(page.getByText("Email the teacher")).toHaveCount(0)
})

test("survives a damaged entry and keeps a copy of it", async ({ page }) => {
  await seed(page, { cards: [{ id: "a", type: "multi", front: "Broken" }, { id: "b", type: "single", front: "Fine?", back: "Yes", created: 1 }] })
  await page.goto("/#cards/first")
  await expect(deckOf(page)).toHaveCount(1)
  expect(await page.evaluate(() => localStorage.getItem("parrot.deck.v1.damaged"))).toContain("Broken")
})

test("practises with the keyboard until nothing is due", async ({ page }) => {
  await newDoc(page)
  await type(page, "One? >> 1")
  await type(page, "Two? >>> \n- a\n- b\n")
  await page.getByRole("link", { name: "Practise" }).click()
  // The Cards page shows the question too, so wait for something only Practise has.
  await expect(page.getByRole("button", { name: "Show answer" })).toBeVisible()
  await expect(page.getByText("One?")).toBeVisible()
  await page.keyboard.press("Space")
  await expect(page.getByRole("button", { name: /Good/ })).toBeVisible()
  await page.keyboard.press("4")

  await expect(page.getByText("Two?")).toBeVisible()
  await page.keyboard.press("Space")
  await expect(page.getByRole("button", { name: "Next line" })).toBeVisible()
  await page.keyboard.press("Space")
  await page.keyboard.press("4")
  await expect(page.getByText("Done for now.")).toBeVisible()
  await page.reload()
  await expect(page.getByText("Done for now.")).toBeVisible()
})

test("holds typed notes until the model can run", async ({ page }) => {
  await newDoc(page)
  await type(page, "Osmosis is how water crosses a membrane.")
  await expect(page.getByText(/One passage is (saved|waiting)/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/One passage is (saved|waiting)/)).toBeVisible()
})

test("works offline after the first visit", async ({ page, context }) => {
  await page.goto("/")
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload({ waitUntil: "networkidle" })
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole("button", { name: "Start talking" })).toBeVisible()
})

test("never scrolls sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto("/")
  await page.getByRole("button", { name: "Add a sample" }).click()
  await expect(page.getByLabel("Document name")).toHaveValue("Utilitarianism")
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  for (const tab of ["Cards", "Practise", "Tutor"]) {
    await page.getByRole("link", { name: tab, exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
})

test("gets speech ready in the background without showing it", async ({ page }) => {
  const speech = page.waitForResponse(/speech\/v1\/en-ru-uk/)
  await page.goto("/")
  expect((await speech).ok()).toBe(true)
  await expect(page.getByRole("button", { name: "Start talking" })).toBeVisible()
  await expect(page.locator(".done")).toHaveCSS("opacity", "0")
})

test("keeps documents in folders: name, move, delete and undo", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "New folder" }).click()
  await expect(page.getByLabel("Folder name")).toBeFocused()
  await page.keyboard.type("Ethics")
  await page.keyboard.press("Enter")
  await page.getByRole("button", { name: "New folder" }).click()
  await page.keyboard.type("Politics")
  const folder = (i: number) => page.locator(".folder").nth(i)
  await folder(0).getByRole("button", { name: "New document" }).click()
  await page.keyboard.type("Rousseau")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Who wrote The Social Contract? >> Rousseau")
  await page.keyboard.press("Enter")
  await expect(deckOf(page)).toHaveCount(1)

  await page.getByLabel("Folder", { exact: true }).selectOption({ label: "Politics" })
  await page.getByRole("link", { name: "All folders" }).click()
  await expect(folder(0).getByRole("link")).toHaveCount(0)
  await expect(folder(1)).toContainText("1 card")

  await folder(1).locator("> .side").hover()
  await folder(1).locator("> .side").getByRole("button", { name: "Delete" }).click()
  await expect(page.locator(".folder")).toHaveCount(1)
  await page.getByRole("button", { name: "Undo" }).click()
  await folder(1).getByRole("link", { name: "Rousseau" }).click()
  await expect(deckOf(page)).toContainText("Who wrote The Social Contract?")
})

test("the bar writes flashcards, lists and clozes, and so does typing", async ({ page }) => {
  await newDoc(page)
  const box = page.getByLabel("Type a card or notes"), bar = page.getByRole("toolbar")
  await box.click()
  await page.keyboard.type("Who wrote the Republic?")
  await bar.getByRole("button", { name: "Flashcard" }).click()
  await page.keyboard.type("Plato")
  await page.keyboard.press("Enter")
  await expect(deckOf(page)).toHaveCount(1)

  // From nothing: the question first, then Tab to the answer.
  await bar.getByRole("button", { name: "List" }).click()
  await page.keyboard.type("Cardinal virtues?")
  await page.keyboard.press("Tab")
  await page.keyboard.type("Prudence\nJustice\n\n")
  await expect(deckOf(page)).toHaveCount(2)
  await expect(deckOf(page).nth(1).locator(".branch li")).toHaveText(["Prudence", "Justice"])

  await page.keyboard.type("Hobbes wrote Leviathan")
  await bar.getByRole("button", { name: "Cloze" }).click()
  await expect(box).toHaveValue("Hobbes wrote {{Leviathan}}")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(box).toHaveValue("Hobbes wrote Leviathan")
  await bar.getByRole("button", { name: "Cloze" }).click()
  await page.keyboard.press("Enter")
  await expect(deckOf(page).nth(2).locator(".blank")).toHaveText("Leviathan")

  // It works on a card being edited, too.
  await deckOf(page).nth(0).hover()
  await deckOf(page).nth(0).getByRole("button", { name: "Edit" }).click()
  await bar.getByRole("button", { name: "List" }).click()
  await expect(page.getByLabel("Edit card")).toHaveValue("Who wrote the Republic? >>>\n- Plato\n- ")
})

test("puts cards from before there were folders into one", async ({ page }) => {
  await seed(page, { cards: [{ id: "a", type: "single", front: "Old?", back: "Yes", created: 1 }], reviews: {} })
  await page.goto("/")
  await page.getByRole("link", { name: "My first cards" }).click()
  await expect(deckOf(page)).toContainText("Old?")
})

const card = (id: string, front: string, doc: string) => ({ id, type: "single", front, back: "Yes", created: 1, doc })
const TWO = {
  folders: [{ id: "f", name: "Ethics", created: 1 }, { id: "g", name: "Politics", created: 1 }],
  docs: [{ id: "k", name: "Kant", folder: "f", created: 1 }, { id: "r", name: "Rousseau", folder: "g", created: 1 }],
  cards: [card("a", "Duty?", "k"), card("b", "Reason?", "k"), card("c", "Will?", "k"), card("d", "Contract?", "r")], reviews: {},
}

test("practises only the folder or document that was chosen", async ({ page }) => {
  await seed(page, TWO)
  await page.goto("/#practise")
  await page.getByLabel("What to practise").selectOption({ label: "Politics" })
  await expect(page.getByText("Contract?")).toBeVisible()
  await page.keyboard.press("Space")
  await page.keyboard.press("4")
  await expect(page.getByText("Done for now.")).toBeVisible()
  await page.reload()
  await expect(page.getByText("Done for now.")).toBeVisible()
  await page.getByRole("link", { name: "Tutor", exact: true }).click()
  await expect(page.getByLabel("What to practise")).toHaveValue("g")
  await page.getByLabel("What to practise").selectOption("")
  await page.getByRole("link", { name: "Practise" }).click()
  await expect(page.getByText("Duty?")).toBeVisible()
})

test("moves cards by dragging and with the arrow keys", async ({ page }) => {
  await seed(page, TWO)
  await page.goto("/#cards/k")
  await expect(deckOf(page)).toHaveCount(3)
  const grip = (i: number) => deckOf(page).nth(i).getByRole("button", { name: "Move card" })
  await deckOf(page).nth(0).hover()
  const from = (await grip(0).boundingBox())!, to = (await grip(2).boundingBox())!
  await page.mouse.move(from.x + 8, from.y + 12)
  await page.mouse.down()
  await page.mouse.move(to.x + 8, to.y + 24, { steps: 8 })
  await page.waitForTimeout(100)
  await page.mouse.up()
  await expect(deckOf(page)).toContainText(["Reason?", "Will?", "Duty?"])
  await grip(2).focus()
  await page.keyboard.press("ArrowUp")
  await expect(deckOf(page)).toContainText(["Reason?", "Duty?", "Will?"])
  await expect(grip(1)).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await page.reload()
  await expect(deckOf(page)).toContainText(["Duty?", "Reason?", "Will?"])
  // Undo puts a card back where it was.
  await deckOf(page).nth(1).hover()
  await deckOf(page).nth(1).getByRole("button", { name: "Delete" }).click()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(deckOf(page)).toContainText(["Duty?", "Reason?", "Will?"])
})

test("finds a card and opens it in its document", async ({ page }) => {
  await seed(page, TWO)
  await page.goto("/")
  await expect(page.getByLabel("Search your cards")).toBeVisible()
  await page.keyboard.press("/")
  await page.keyboard.type("contr")
  const found = page.getByRole("list", { name: "Found" }).locator("> li")
  await expect(found).toHaveCount(1)
  await found.getByRole("link", { name: "Rousseau" }).click()
  await expect(page.getByLabel("Document name")).toHaveValue("Rousseau")
  await expect(page.locator(".found")).toContainText("Contract?")
})

test("imports files into a folder, and a directory of folders", async ({ page }) => {
  await seed(page, TWO)
  await page.goto("/")
  const ethics = page.locator(".folder").nth(0)
  await ethics.locator("> .side").hover()
  const choosing = page.waitForEvent("filechooser")
  await ethics.getByRole("button", { name: "Import files" }).click()
  await (await choosing).setFiles([
    { name: "Mill.md", mimeType: "text/markdown", buffer: Buffer.from("Greatest? >> Happiness\nOf whom? >> The most\n\nMill read Bentham.") },
    { name: "Hume.csv", mimeType: "text/csv", buffer: Buffer.from("Is?,Ought") },
    { name: "Scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") },
  ])
  await expect(page.getByText("Imported 2 documents and 3 cards. 1 document has notes for Gemma to make into cards. Skipped 1 file")).toBeVisible()
  await expect(ethics.locator(".branch li")).toContainText(["Kant", "Hume", "Mill"])

  const directory = test.info().outputPath("Philosophy")
  mkdirSync(join(directory, "Politics"), { recursive: true })
  mkdirSync(join(directory, "Mind"))
  writeFileSync(join(directory, "Politics", "Hobbes.md"), "Life? >> Nasty")
  writeFileSync(join(directory, "Mind", "Descartes.md"), "- I think? >> I am")
  const choosingDirectory = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Import a folder" }).click()
  await (await choosingDirectory).setFiles(directory)
  await expect(page.getByText("Imported 2 documents and 2 cards.")).toBeVisible()
  await expect(page.locator(".folder")).toHaveCount(3)
  await expect(page.locator(".folder").nth(1).locator(".branch li")).toContainText(["Rousseau", "Hobbes"])
  await page.getByRole("link", { name: "Descartes" }).click()
  await expect(deckOf(page)).toContainText("I think?")
})

test("backs everything up, and brings back only what is missing", async ({ page }) => {
  await seed(page, TWO)
  await page.goto("/")
  const saving = page.waitForEvent("download")
  await page.getByRole("button", { name: "Back up" }).click()
  const file = await (await saving).path()
  await page.locator(".folder").nth(0).locator("> .side").hover()
  await page.locator(".folder").nth(0).locator("> .side").getByRole("button", { name: "Delete" }).click()
  await expect(page.locator(".folder")).toHaveCount(1)
  const restore = async (files: Parameters<import("@playwright/test").FileChooser["setFiles"]>[0]) => {
    const choosing = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Restore a backup" }).click()
    await (await choosing).setFiles(files)
  }
  await restore(file)
  await expect(page.getByText("Brought back 3 cards.")).toBeVisible()
  await expect(page.locator(".folder")).toHaveCount(2)
  await restore(file)
  await expect(page.getByText("Every card in that backup is already here.")).toBeVisible()
  await restore({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") })
  await expect(page.getByText("That isn't a Parrot backup.")).toBeVisible()
})

test("offers a sample to practise, and says who made it", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("link", { name: "Ravjoth Brar" })).toHaveAttribute("href", "https://ravjothbrar.com/")
  await page.getByRole("button", { name: "Add a sample" }).click()
  await expect(deckOf(page)).toHaveCount(43)
  await page.getByRole("link", { name: "Practise" }).click()
  await expect(page.getByText("Utilitarianism is defined by 3 claims")).toBeVisible()
  await page.keyboard.press("Space")
  await expect(page.getByText("What is right? Purely consequentialist - act consequentialism")).toBeVisible()
})
