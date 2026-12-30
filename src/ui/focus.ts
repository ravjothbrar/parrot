import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"

let byKeyboard = false
addEventListener("keydown", () => { byKeyboard = true }, true)
addEventListener("pointerdown", () => { byKeyboard = false }, true)

/**
 * Keeps a keyboard user's place when the button they pressed disappears: focus moves to the same button in the row that
 * took its place, or else to the first button there, or else to the container itself.
 */
export function useKeepFocus<T extends HTMLElement>(): RefObject<T | null> {
  const box = useRef<T>(null)
  const last = useRef<{ el: HTMLElement; row: number; label: string } | null>(null)
  const rows = () => [...box.current!.querySelectorAll<HTMLElement>(":scope > li")]
  useEffect(() => {
    const el = box.current!
    const remember = (e: FocusEvent) => {
      const target = e.target as HTMLElement
      last.current = { el: target, row: rows().findIndex(r => r.contains(target)), label: target.textContent ?? "" }
    }
    el.addEventListener("focusin", remember)
    return () => el.removeEventListener("focusin", remember)
  }, [])
  useLayoutEffect(() => {
    const was = last.current
    if (!was || was.el.isConnected) return
    last.current = null
    if (!byKeyboard || document.activeElement !== document.body) return
    const all = rows()
    const place = all[Math.min(was.row, all.length - 1)] ?? box.current!
    const buttons = [...place.querySelectorAll<HTMLElement>("button:not([tabindex='-1'])")]
    ;(buttons.find(b => b.textContent === was.label) ?? buttons[0] ?? box.current!).focus()
  })
  return box
}
