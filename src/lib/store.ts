import { useSyncExternalStore } from "react"

/** The smallest useful store: a value, and a way to hear about changes. */
export function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: T | ((old: T) => T)) {
      value = typeof next === "function" ? (next as (old: T) => T)(value) : next
      listeners.forEach(l => l())
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => void listeners.delete(listener) },
  }
}
export type Store<T> = ReturnType<typeof createStore<T>>
export const useStore = <T>(store: Store<T>) => useSyncExternalStore(store.subscribe, store.get)
