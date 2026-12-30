/** Seeds lie at even places along the line. Only those just ahead of the download are out. */
export const SEEDS = Array.from({ length: 32 }, (_, i) => (i + 1) / 33)
const AHEAD = 0.15

/** How visible a seed is: nothing once the bar has reached it, and fading in at the far end. */
export function seedShown(seed: number, bar: number): number {
  const ahead = seed - bar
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
