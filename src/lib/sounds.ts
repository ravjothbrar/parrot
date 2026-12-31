/** Spelling with the differences you can't hear taken out, so that "he don ism" and "hedonism" are the same. */
function sound(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "")
    .replace(/ph/g, "f").replace(/tch|ch|sh/g, "x").replace(/ck|q/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k")
    .replace(/z/g, "s").replace(/y/g, "i").replace(/w?h/g, "").replace(/ee|ea|ie|ei/g, "i").replace(/(.)\1+/g, "$1")
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)))
    row = next
  }
  return row[b.length]!
}

/** From 0 to 1. */
const alike = (a: string, b: string) => 1 - distance(a, b) / Math.max(a.length, b.length, 1)
const ALIKE = 0.55

/**
 * Whether what was heard could be a mishearing of the answer. It is only a hint: "afferent" sounds like "efferent", so
 * someone who knows the difference has to have the last word. Long answers are left out, since a missing word hardly
 * changes how those sound.
 */
export function soundsLike(answer: string, said: string): boolean {
  const small = (s: string) => s.replace(/^\W*(?:(?:um|uh|er|so|i think|it's|it is|is it|the|an?|in|to)\s+)+(?=\S{2})/i, "")
  const [a, b] = [sound(small(answer)), sound(small(said))]
  return a.length > 3 && a.length <= 40 && alike(a, b) >= ALIKE
}

/**
 * The parts of a list that weren't said, going by sound. Each stretch of speech can stand for one part only: without
 * that, "metaphase" would pass for "anaphase" as well. Null when the parts are not short names, because then other words
 * may say the same thing.
 */
export function unheard(parts: string[], said: string): string[] | null {
  const names = parts.map(p => p.split(/\s[-–:]\s|\(/)[0]!.trim())
  if (names.length < 2 || names.some(n => !n || n.split(/\s+/).length > 3)) return null
  const words = said.split(/[^\p{L}\p{N}'’]+/u).filter(Boolean)
  const matches = names.flatMap((name, part) => {
    const target = sound(name), found: { part: number; from: number; to: number; score: number }[] = []
    for (let from = 0; from < words.length; from++) {
      for (let to = from + 1; to <= Math.min(words.length, from + 5); to++) {
        const score = alike(target, sound(words.slice(from, to).join("")))
        if (score >= (target.length > 3 ? ALIKE : 1)) found.push({ part, from, to, score })
      }
    }
    return found
  }).sort((a, b) => b.score - a.score)
  const heard = new Set<number>(), used = new Set<number>()
  for (const m of matches) {
    const span = Array.from({ length: m.to - m.from }, (_, i) => m.from + i)
    if (heard.has(m.part) || span.some(w => used.has(w))) continue
    heard.add(m.part)
    span.forEach(w => used.add(w))
  }
  return names.filter((_, i) => !heard.has(i))
}
