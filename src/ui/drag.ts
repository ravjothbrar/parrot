import type { KeyboardEvent, PointerEvent } from "react"
import { moveCard } from "../app/deck"

const EDGE = 70

/** Drags a row of a list by its handle. The others make room as it passes, and the order changes when it is let go. */
export function drag(e: PointerEvent<HTMLButtonElement>, ids: string[], id: string) {
  if (e.button !== 0) return
  e.preventDefault()
  const handle = e.currentTarget, row = handle.closest("li")!, list = row.parentElement!
  const rows = [...list.children] as HTMLElement[], from = ids.indexOf(id)
  const start = e.clientY + scrollY, height = row.offsetHeight
  const middles = rows.map(r => { const b = r.getBoundingClientRect(); return b.top + scrollY + b.height / 2 })
  let y = e.clientY, to = from, frame = 0
  handle.setPointerCapture(e.pointerId)
  list.classList.add("sorting")
  row.classList.add("held")

  const draw = () => {
    const speed = y < EDGE ? y - EDGE : y > innerHeight - EDGE ? y - innerHeight + EDGE : 0
    if (speed) scrollBy(0, speed / 5)
    const moved = y + scrollY - start, middle = middles[from]! + moved
    to = middles.filter((m, i) => i !== from && m < middle).length
    rows.forEach((r, i) => {
      const shift = i === from ? moved : i > from && i <= to ? -height : i < from && i >= to ? height : 0
      r.style.transform = shift ? `translateY(${shift}px)` : ""
    })
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)

  const over = new AbortController()
  const finish = (move: boolean) => {
    over.abort()
    cancelAnimationFrame(frame)
    list.classList.remove("sorting")
    row.classList.remove("held")
    for (const r of rows) r.style.transform = ""
    if (move && to !== from) moveCard(id, ids.filter(x => x !== id)[to] ?? null)
  }
  const { signal } = over
  handle.addEventListener("pointermove", e => { y = (e as globalThis.PointerEvent).clientY }, { signal })
  handle.addEventListener("pointerup", () => finish(true), { signal })
  handle.addEventListener("lostpointercapture", () => finish(false), { signal })
  addEventListener("keydown", e => { if (e.key === "Escape") finish(false) }, { signal })
}

/** The same with the arrow keys. */
export function nudge(e: KeyboardEvent<HTMLButtonElement>, ids: string[], id: string) {
  const by = { ArrowUp: -1, ArrowDown: 2 }[e.key], at = ids.indexOf(id)
  if (by === undefined) return
  e.preventDefault()
  if (by < 0 ? at === 0 : at === ids.length - 1) return
  const handle = e.currentTarget
  moveCard(id, ids[at + by] ?? null)
  requestAnimationFrame(() => handle.focus())
}
