export type Crumb = { at: number; size: number; tilt: number }

/** Crumbs dropped along the line by an untidy hand: little heaps of one to four, unevenly far apart. */
export function scatter(random = Math.random): Crumb[] {
  const between = (a: number, b: number) => a + (b - a) * random()
  const crumbs: Crumb[] = []
  for (let at = between(0.01, 0.05); at < 0.985; at += between(0.022, 0.075)) {
    for (let n = Math.ceil(4 * random() ** 1.6); n > 0 && at < 0.985; n--, at += n ? between(0.006, 0.015) : 0) {
      crumbs.push({ at, size: between(0.6, 1.2), tilt: between(-50, 50) })
    }
  }
  return crumbs
}

/** Only the crumbs just ahead of the download are out. */
const AHEAD = 0.15

/** How visible a crumb is: nothing once the bar has reached it, and fading in at the far end. */
export function crumbShown(at: number, bar: number): number {
  const ahead = at - bar
  return ahead <= 0 ? 0 : Math.max(0, Math.min(1, (AHEAD - ahead) / 0.03))
}

export const PECK_SECONDS = 0.8
/** The moment in a peck when the beak meets the line. */
export const BITE = 0.6
const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c) }

/** One hop and peck. `t` runs from 0 to 1: up and forward, land, beak to the line, and upright again. */
export function peck(t: number): { hop: number; reach: number; dip: number } {
  if (t <= 0 || t >= 1) return { hop: 0, reach: 0, dip: 0 }
  const air = Math.min(1, t / 0.42)
  return { hop: 4 * air * (1 - air), reach: ease(t / 0.42) * (1 - ease((t - 0.7) / 0.3)), dip: ease((t - 0.36) / (BITE - 0.36)) * (1 - ease((t - 0.68) / 0.3)) }
}
