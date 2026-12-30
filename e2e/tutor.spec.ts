import { expect, test } from "@playwright/test"

// Nothing is simulated here except the microphone: the recordings were made by the app's own voice, and the app's own
// speech recognition has to understand them.

test("the tutor asks aloud, understands a spoken answer and reschedules the card", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("parrot.deck.v1", JSON.stringify({
    cards: [{ id: "a", type: "single", front: "Where does the Calvin cycle happen?", back: "In the stroma", created: 1 }],
  })))
  await page.goto("/#tutor")
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByText("Listening")).toBeVisible({ timeout: 25_000 })
  // The recording plays in a loop, so listening may begin halfway through a word. Then a second go gets it right.
  await expect(page.getByText(/of 1 right\./)).toBeVisible({ timeout: 15_000 })
  if (!(await page.getByText("1 of 1 right.").isVisible())) {
    await page.getByRole("button", { name: "Go again" }).click()
    await expect(page.getByText("1 of 1 right.")).toBeVisible({ timeout: 15_000 })
  }
  const reviews = await page.evaluate(() => JSON.parse(localStorage.getItem("parrot.deck.v1")!).reviews)
  expect(reviews.a.reps).toBeGreaterThan(0)
})

test("the tutor takes typed answers and keeps going", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("parrot.deck.v1", JSON.stringify({
    cards: [{ id: "a", type: "single", front: "What gas do plants release?", back: "Oxygen", created: 1 }],
  })))
  await page.goto("/#tutor")
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByText("What gas do plants release?")).toBeVisible({ timeout: 25_000 })
  await page.getByLabel("Type your answer").fill("oxygen")
  await page.getByLabel("Type your answer").press("Enter")
  await expect(page.getByText("1 of 1 right.")).toBeVisible({ timeout: 10_000 })
})

test("grades a spoken answer in Practise, once confirmed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("parrot.deck.v1", JSON.stringify({
    cards: [{ id: "a", type: "single", front: "Where does the Calvin cycle happen?", back: "In the stroma", created: 1 }],
  })))
  await page.goto("/#practise")
  await page.keyboard.press("s")
  await expect(page.getByText("You said:")).toContainText(/stroma|roma/i, { timeout: 35_000 })
  await expect(page.locator(".suggested")).toBeVisible()
  await page.keyboard.press("Space")
  await expect(page.locator(".suggested")).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("parrot.deck.v1")!).reviews.a.reps)).toBe(1)
})
