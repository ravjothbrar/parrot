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

export const PECK_SECONDS = 1.1
/** The moment in a peck when the beak meets the line. */
export const BITE = 0.6
/** From 0 to 1 with no jolt at either end: speed and acceleration are both nil there. */
const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * c * (c * (6 * c - 15) + 10) }

/** One hop and peck. `t` runs from 0 to 1: up and forward, land, beak to the line, and upright again. */
export function peck(t: number): { hop: number; reach: number; dip: number } {
  if (t <= 0 || t >= 1) return { hop: 0, reach: 0, dip: 0 }
  return { hop: ease(t / 0.21) * (1 - ease((t - 0.21) / 0.21)), reach: ease(t / 0.42) * (1 - ease((t - 0.62) / 0.38)), dip: ease((t - 0.26) / (BITE - 0.26)) * (1 - ease((t - 0.62) / 0.38)) }
}
