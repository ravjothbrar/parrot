/**
 * A value that follows a target the way something with weight does. Neither its speed nor its acceleration ever jumps, so
 * it sets off as gently as it arrives, and a target that moves in uneven steps, as a download does, still makes one
 * steady movement. From rest it never overshoots.
 */
export class Glide {
  speed = 0
  force = 0
  constructor(public value: number, private readonly seconds: number) {}

  /** Moves on by `dt` seconds. The exact solution for three equal lags in a row, so any frame rate gives the same path. */
  step(target: number, dt: number): number {
    const w = 3 / this.seconds, a = this.value - target
    const b = this.speed + w * a, c = (this.force + 2 * w * this.speed + w * w * a) / 2
    const path = a + (b + c * dt) * dt, slope = b + 2 * c * dt, fade = Math.exp(-w * dt)
    this.value = target + path * fade
    this.speed = (slope - w * path) * fade
    this.force = (2 * c - 2 * w * slope + w * w * path) * fade
    if (Math.abs(this.value - target) < 1e-5 && Math.abs(this.speed) < 1e-5 && Math.abs(this.force) < 1e-4) this.jump(target)
    return this.value
  }

  jump(value: number) { this.value = value; this.speed = 0; this.force = 0 }
}
