import { useLayoutEffect, useRef } from "react"

/** Page-wide shortcuts. They stand aside while typing, and for buttons that already use the key. */
export function useKeys(handle: (key: string) => boolean | void) {
  const latest = useRef(handle)
  latest.current = handle
  // Listening starts before the page is painted, so a key pressed the moment it appears counts.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement
      if (target.closest("textarea, input") || (target.closest("button") && (e.key === " " || e.key === "Enter")) || (target.closest("a") && e.key === "Enter")) return
      if (latest.current(e.key) !== false) e.preventDefault()
    }
    addEventListener("keydown", onKey)
    return () => removeEventListener("keydown", onKey)
  }, [])
}
