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
  await expect(page.getByLabel("Document name")).toHaveValue("Photosynthesis")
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
