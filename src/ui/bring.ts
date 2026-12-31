import { Glide } from "../lib/glide"

/** How far down the page is on its way to, or null when it is at rest. */
let going: number | null = null

/** Scrolls down just far enough to show the bottom of `element`, gently. The browser's own smooth scrolling is abrupt over a line or two. */
export function bring(element: HTMLElement) {
  const below = element.getBoundingClientRect().bottom + parseFloat(getComputedStyle(element).scrollMarginBottom) - innerHeight
  if (below <= 0) return
  const moving = going !== null, page = new Glide(scrollY, 0.6)
  going = Math.min(scrollY + below, document.documentElement.scrollHeight - innerHeight)
  if (moving) return
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { scrollTo(0, going); going = null; return }
  let last = performance.now(), left = scrollY
  const move = (now: number) => {
    // Whoever scrolls in the meantime has the say.
    if (going === null || Math.abs(scrollY - left) > 2 || Math.abs(page.value - going) < 0.3) { going = null; return }
    page.step(going, Math.min(0.034, Math.max(0, now - last) / 1000))
    last = now
    scrollTo({ top: page.value, behavior: "instant" })
    left = scrollY
    requestAnimationFrame(move)
  }
  requestAnimationFrame(move)
}
