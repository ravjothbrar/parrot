import { expect, test, type Page } from "@playwright/test"

// Gemma itself needs a real GPU, so its worker is replaced by one that speaks the same protocol with prepared answers.
// Everything on the page's side is real: downloading, streaming, reading cards out of the text, and the tutor's judgement.
const WORKER = (cards: string) => `
const cards = ${JSON.stringify(cards)}
const cancelled = new Set(), wait = ms => new Promise(r => setTimeout(r, ms))
onmessage = async ({ data: m }) => {
  if (m.type === "probe") postMessage({ type: "probed", cached: false })
  if (m.type === "load") {
    for (const loaded of [6e8, 12e8]) { postMessage({ type: "progress", loaded, total: 24e8, cached: false }); await wait(300) }
    postMessage({ type: "warming" })
    postMessage({ type: "ready" })
  }
  if (m.type === "cancel") cancelled.add(m.id)
  if (m.type === "generate") {
    const text = m.task === "cards" ? cards : "WRONG Not quite. Plants release oxygen."
    for (const piece of text.match(/[^]{1,4}/g)) {
      if (cancelled.has(m.id)) break
      postMessage({ type: "text", id: m.id, text: piece })
      await wait(5)
    }
    postMessage({ type: "done", id: m.id })
  }
}`
const CARDS = `SINGLE: What pigment absorbs light? | Chlorophyll

LIST: What are the products of photosynthesis?
- Glucose
- Oxygen

CLOZE: The {{Calvin cycle}} happens in the {{stroma}}.

SKIP: Email the teacher`

async function withModel(page: Page, cards = CARDS) {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => ({ requestAdapter: async () => ({}) }) }))
  await page.route(/gemma\.worker/, r => r.fulfill({ contentType: "text/javascript", body: WORKER(cards) }))
}
const model = (page: Page) => page.getByRole("complementary", { name: "Language model" })

test("downloads only when asked, then writes the notes that were waiting", async ({ page }) => {
  await withModel(page)
  await page.goto("/")
  await page.getByLabel("Type a card or notes").fill("Chlorophyll absorbs light, and I must email the teacher.")
  await page.getByLabel("Type a card or notes").press("Enter")
  await expect(model(page)).toContainText("Download once, 2.4 GB")
  await page.waitForTimeout(300)
  await expect(model(page)).toContainText("Download once, 2.4 GB")

  await model(page).getByRole("button").click()
  await expect(model(page)).toContainText(/of 2\.4 GB/)
  await expect(model(page)).toContainText("Running on this device")
  const suggested = page.getByRole("region", { name: "Suggested" })
  await expect(suggested.locator(".rows > li")).toHaveCount(3)
  await expect(suggested).toContainText("Calvin cycle")
  await expect(page.getByRole("region", { name: "Left out" })).toContainText("Email the teacher")
  await page.getByRole("button", { name: "Keep all 3" }).click()
  await expect(page.getByRole("region", { name: "Deck" }).locator(".rows > li")).toHaveCount(3)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("parrot.deck.v1")!).passages)).toEqual([])
})

test("hands words back when the model's answer can't be read", async ({ page }) => {
  await withModel(page, "I cannot help with that")
  await page.goto("/")
  await model(page).getByRole("button").click()
  await expect(model(page)).toContainText("Running on this device")
  await page.getByLabel("Type a card or notes").fill("Ribosomes build proteins.")
  await page.getByLabel("Type a card or notes").press("Enter")
  await expect(page.getByRole("region", { name: "Left out" })).toContainText("Ribosomes build proteins.")
})

test("the tutor uses the model's judgement on an unclear answer", async ({ page }) => {
  await withModel(page)
  await page.addInitScript(() => localStorage.setItem("parrot.deck.v1", JSON.stringify({
    cards: [{ id: "a", type: "single", front: "What gas do plants release?", back: "Oxygen", created: 1 }],
  })))
  await page.goto("/#tutor")
  await model(page).getByRole("button").click()
  await expect(model(page)).toContainText("Running on this device")
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByText("What gas do plants release?")).toBeVisible({ timeout: 25_000 })
  await page.getByLabel("Type your answer").fill("carbon dioxide")
  await page.getByLabel("Type your answer").press("Enter")
  await expect(page.getByText("Not quite. Plants release oxygen.")).toBeVisible()
  await expect(page.getByText("0 of 1 right.")).toBeVisible({ timeout: 15_000 })
})

test("the parrot walks smoothly along the download, however unevenly it arrives", async ({ page }) => {
  await withModel(page)
  await page.goto("/")
  await model(page).getByRole("button").waitFor()
  await page.evaluate(() => {
    const at: number[][] = ((window as any).at = [])
    const line = document.querySelector(".line")!.getBoundingClientRect(), bird = document.querySelector(".bird")!
    const look = () => { const b = bird.getBoundingClientRect(); at.push([performance.now(), (b.x + b.width / 2 - line.x) / line.width]); requestAnimationFrame(look) }
    look()
  })
  await model(page).getByRole("button").click()
  await expect(model(page)).toContainText("Running on this device")
  await page.waitForTimeout(2500)
  const at: number[][] = await page.evaluate(() => (window as any).at)
  // It left its perch, came back to it, and never jumped: no faster than two line lengths a second.
  expect(Math.min(...at.map(a => a[1]!))).toBeLessThan(0.75)
  expect(at.at(-1)![1]).toBeCloseTo(0.93, 1)
  for (let i = 1; i < at.length; i++) {
    const seconds = Math.max(at[i]![0]! - at[i - 1]![0]!, 17) / 1000
    expect(Math.abs(at[i]![1]! - at[i - 1]![1]!) / seconds).toBeLessThan(2.5)
  }
})
