type Has = { id: string }

/** Moves one item to just before another, or to the end of `among` if there is no other. Items elsewhere keep their order. */
export function moveBefore<T extends Has>(all: T[], id: string, before: string | null, among: (x: T) => boolean): T[] {
  const item = all.find(x => x.id === id)
  if (!item || id === before) return all
  const rest = all.filter(x => x.id !== id)
  const at = before === null ? rest.findLastIndex(among) + 1 : rest.findIndex(x => x.id === before)
  return at < 0 ? all : rest.toSpliced(at, 0, item)
}

/** Puts removed items back after whatever they used to follow. */
export function putBack<T extends Has>(now: T[], lost: T[], order: string[]): T[] {
  const all = [...now]
  for (const item of lost.toSorted((a, b) => order.indexOf(a.id) - order.indexOf(b.id))) {
    const earlier = new Set(order.slice(0, order.indexOf(item.id)))
    all.splice(all.findLastIndex(x => earlier.has(x.id)) + 1, 0, item)
  }
  return all
}
