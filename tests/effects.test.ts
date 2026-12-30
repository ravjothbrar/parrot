import { readdirSync, readFileSync } from "node:fs"
import { expect, it } from "vitest"

// Scrolling returns a promise in newer browsers, and React calls whatever an effect returns when it cleans up.
it("never returns a scroll call from an effect", () => {
  const ui = new URL("../src/ui/", import.meta.url)
  for (const file of readdirSync(ui).filter(f => f.endsWith(".tsx"))) {
    expect(readFileSync(new URL(file, ui), "utf8"), file).not.toMatch(/Effect\(\(\) => [^{\n]*scroll\w*\(|return [^\n]*\bscroll\w*\(/)
  }
})
