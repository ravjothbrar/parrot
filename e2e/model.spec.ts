import { expect, test, type Page } from "@playwright/test"

// Gemma itself needs a real GPU, so its worker is replaced by one that speaks the same protocol with prepared answers.
// Everything on the page's side is real: downloading, streaming, reading cards out of the text, and the tutor's judgement.
const WORKER = (cards: string, steps: number[]) => `
const cards = ${JSON.stringify(cards)}
const cancelled = new Set(), wait = ms => new Promise(r => setTimeout(r, ms))
onmessage = async ({ data: m }) => {
  if (m.type === "probe") postMessage({ type: "probed", cached: false })
  if (m.type === "load") {
    for (const loaded of ${JSON.stringify(steps)}) { postMessage({ type: "progress", loaded, total: 24e8, cached: false }); await wait(300) }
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

async function withModel(page: Page, cards = CARDS, steps = [6e8, 12e8]) {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => ({ requestAdapter: async () => ({}) }) }))
  await page.route(/gemma\.worker/, r => r.fulfill({ contentType: "text/javascript", body: WORKER(cards, steps) }))
}
const newDoc = async (page: Page) => {
  await page.getByRole("button", { name: "New folder" }).click()
  await page.getByRole("button", { name: "New document" }).click()
}
const model = (page: Page) => page.getByRole("complementary", { name: "Language model" })

test("downloads only when asked, then writes the notes that were waiting", async ({ page }) => {
  await withModel(page)
  await page.goto("/")
  await newDoc(page)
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
  await expect(page.getByRole("list", { name: "Cards" }).locator("> li")).toHaveCount(3)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("parrot.deck.v1")!).passages)).toEqual([])
})

test("hands words back when the model's answer can't be read", async ({ page }) => {
  await withModel(page, "I cannot help with that")
  await page.goto("/")
  await newDoc(page)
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

/** Where the parrot is along the line, from 0 to 1, with the time of each frame in seconds. */
async function follow(page: Page, during: () => Promise<void>): Promise<[number, number][]> {
  await page.evaluate(() => {
    const at: number[][] = ((window as any).at = [])
    const line = document.querySelector(".line")!.getBoundingClientRect(), perch = document.querySelector(".perch")!
    const look = (now: number) => { at.push([now / 1000, (perch.getBoundingClientRect().right - line.x) / line.width]); requestAnimationFrame(look) }
    requestAnimationFrame(look)
  })
  await during()
  return page.evaluate(() => (window as any).at)
}

test("the parrot walks smoothly along the download, however unevenly it arrives", async ({ page }) => {
  await withModel(page, CARDS, [1, 1.2, 5, 5.1, 5.2, 9, 14, 14.1].map(x => x * 1e8))
  await page.goto("/")
  await model(page).getByRole("button").waitFor()
  const at = await follow(page, async () => {
    await model(page).getByRole("button").click()
    await expect(model(page)).toContainText("Running on this device")
    await page.waitForTimeout(2500)
  })
  // It left its perch and came back to it.
  expect(Math.min(...at.map(a => a[1]))).toBeLessThan(0.75)
  expect(at.at(-1)![1]).toBeCloseTo(0.93, 2)
  // It never jumped, and never lurched: from one frame to the next its speed hardly changes, not even on setting off.
  // A frame that comes late counts as a short one, because the parrot doesn't leap to make up for it.
  const speeds = at.slice(1).map((a, i) => (a[1] - at[i]![1]) / Math.min(0.034, a[0] - at[i]![0]))
  expect(Math.max(...speeds.map(Math.abs))).toBeLessThan(2.5)
  expect(Math.max(...speeds.slice(1).map((v, i) => Math.abs(v - speeds[i]!)))).toBeLessThan(0.15)
})

test("the parrot stays on its perch for a load that is over in a moment", async ({ page }) => {
  await withModel(page, CARDS, [6e8])
  await page.goto("/")
  await model(page).getByRole("button").waitFor()
  const at = await follow(page, async () => {
    await model(page).getByRole("button").click()
    await expect(model(page)).toContainText("Running on this device")
    await page.waitForTimeout(500)
  })
  for (const [, x] of at) expect(x).toBeCloseTo(0.93, 3)
})

test("the parrot eats the seeds ahead of the download", async ({ page }) => {
  await withModel(page, CARDS, Array.from({ length: 15 }, (_, i) => 4e8 + i * 6e7))
  await page.goto("/")
  await expect(page.locator(".food .eaten")).toHaveCount(0)
  await page.evaluate(() => {
    const seen = ((window as any).seen = { hopped: false, pecked: false, eaten: 0 }), bird = document.querySelector<HTMLElement>(".bird")!
    const look = () => {
      if (/, -\d/.test(document.querySelector<HTMLElement>(".perch")!.style.transform)) seen.hopped = true
      if (Number(bird.style.getPropertyValue("--dip")) > 0.9) seen.pecked = true
      seen.eaten = Math.max(seen.eaten, document.querySelectorAll(".food .eaten").length)
      requestAnimationFrame(look)
    }
    look()
  })
  await model(page).getByRole("button").click()
  await expect(model(page)).toContainText("Running on this device", { timeout: 10_000 })
  expect(await page.evaluate(() => (window as any).seen)).toMatchObject({ hopped: true, pecked: true })
  expect(await page.evaluate(() => (window as any).seen.eaten)).toBeGreaterThan(2)
  // The food is cleared away with the bar.
  await expect(page.locator(".food .eaten")).toHaveCount(0)
})

test("compares a typed answer with the card, and grades it once confirmed", async ({ page }) => {
  await page.addInitScript(() => localStorage.getItem("parrot.deck.v1") ?? localStorage.setItem("parrot.deck.v1", JSON.stringify({
    cards: [{ id: "a", type: "single", front: "What gas do plants release?", back: "Oxygen", created: 1 }, { id: "b", type: "single", front: "And take in?", back: "Carbon dioxide", created: 2 }],
  })))
  await withModel(page)
  await page.goto("/#practise")
  await model(page).getByRole("button").click()
  await expect(model(page)).toContainText("Running on this device")
  const reps = () => page.evaluate(() => { const { reviews = {} } = JSON.parse(localStorage.getItem("parrot.deck.v1")!); return [reviews.a?.state, reviews.b?.state] })
  await page.getByLabel("Your answer").fill("nitrogen")
  await page.getByLabel("Your answer").press("Enter")
  await expect(page.getByText("Not quite. Plants release oxygen.")).toBeVisible()
  await expect(page.locator(".suggested")).toContainText("Again")
  // Nothing is graded until it is confirmed.
  expect((await reps())[0]).toBeUndefined()
  await page.keyboard.press("Space")
  await expect(page.getByText("And take in?")).toBeVisible()

  // The suggestion can be overruled.
  await page.getByLabel("Your answer").fill("carbon dioxide")
  await page.getByLabel("Your answer").press("Enter")
  await expect(page.locator(".suggested")).toContainText("Good")
  await page.keyboard.press("4")
  await expect(page.getByText("What gas do plants release?")).toBeVisible()
  expect(await reps()).toEqual([1, 2])
})

test("says so wherever Gemma is missed, until it is there or waved away", async ({ page }) => {
  await withModel(page)
  await page.goto("/")
  await expect(page.getByRole("note")).toHaveCount(0)
  await page.getByRole("button", { name: "Start talking" }).click()
  await expect(page.getByRole("note")).toContainText("Download Gemma to turn what you say into flashcards.")
  await page.getByRole("link", { name: "Cards", exact: true }).click()
  await page.locator(".folder").first().getByRole("button", { name: "New document" }).click()
  await page.getByLabel("Type a card or notes").fill("One? >> 1")
  await page.getByLabel("Type a card or notes").press("Enter")
  // Cards written by hand need no model.
  await expect(page.getByRole("note")).toHaveCount(0)

  await page.getByRole("link", { name: "Practise" }).click()
  await expect(page.getByRole("note")).toContainText("Download Gemma to have your answers graded.")
  await page.getByRole("button", { name: "Not now" }).click()
  await expect(page.getByRole("note")).toHaveCount(0)
  await page.getByRole("link", { name: "Tutor", exact: true }).click()
  await page.getByRole("note").getByRole("button", { name: "Download, 2.4 GB" }).click()
  await expect(page.getByRole("note")).toContainText("Gemma is downloading")
  await expect(model(page)).toContainText("Running on this device")
  await expect(page.getByRole("note")).toHaveCount(0)
})
