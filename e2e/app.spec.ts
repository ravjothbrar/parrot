import { expect, test, type Page } from "@playwright/test"

test.beforeEach(({ page }) => { page.on("pageerror", e => { throw e }) })
const deckOf = (page: Page) => page.getByRole("region", { name: "Deck" }).getByRole("listitem")
const type = async (page: Page, text: string) => {
  const box = page.getByLabel("Type a card or notes")
  await box.fill(text)
  await box.press("Enter")
}
const seed = (page: Page, deck: object) => page.addInitScript(d => { localStorage.getItem("parrot.deck.v1") ?? localStorage.setItem("parrot.deck.v1", JSON.stringify(d)) }, deck)

test("types, edits, deletes and restores cards, and keeps them after a reload", async ({ page }) => {
  await page.goto("/")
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
  await page.goto("/")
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
  await page.goto("/")
  await expect(deckOf(page)).toHaveCount(1)
  expect(await page.evaluate(() => localStorage.getItem("parrot.deck.v1.damaged"))).toContain("Broken")
})

test("practises with the keyboard until nothing is due", async ({ page }) => {
  await page.goto("/")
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
  await page.goto("/")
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
  await page.getByRole("button", { name: "Add a sample deck" }).click()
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
