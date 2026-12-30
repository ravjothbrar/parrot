import { expect, test } from "@playwright/test"

// Nothing is simulated here except the microphone: the recordings were made by the app's own voice, and the app's own
// speech recognition has to understand them.

test("dictation hears a lecture and saves it for the card writer", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Start talking" }).click()
  const transcript = page.getByRole("region", { name: "Dictate" })
  await expect(transcript).toContainText(/chloroplast/, { timeout: 25_000 })
  await expect(transcript).toContainText(/stroma/, { timeout: 15_000 })
  await page.keyboard.press("Space")
  await expect(page.getByRole("button", { name: "Talk", exact: true })).toBeVisible()
  const passages = await page.evaluate(() => JSON.parse(localStorage.getItem("parrot.deck.v1")!).passages as { text: string }[])
  expect(passages.map(p => p.text).join(" ")).toMatch(/Photosynthesis is how plants turn light into chemical energy.*Calvin cycle.*stroma/i)
})
