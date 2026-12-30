import { formatCard, stripBlanks, type CardBody } from "./cards"

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** Cards that contain every word of the query, or the beginning of one, whatever the capitals and accents. */
export function search<T extends CardBody>(cards: T[], query: string): T[] {
  const words = plain(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (!words.length) return []
  return cards.filter(c => {
    const text = ` ${plain(stripBlanks(formatCard(c))).replace(/[^\p{L}\p{N}]+/gu, " ")}`
    return words.every(w => text.includes(` ${w}`))
  })
}
