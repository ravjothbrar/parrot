/**
 * A value that follows a target the way something with weight does. Its speed never jumps, so a target that arrives in
 * uneven steps, as a download does, still makes one steady movement. It never overshoots.
 */
export class Glide {
  speed = 0
  constructor(public value: number, private readonly seconds: number) {}

  /** Moves on by `dt` seconds. The exact solution of a critically damped spring, so any frame rate gives the same path. */
  step(target: number, dt: number): number {
    const w = 2 / this.seconds, away = this.value - target
    const pull = (this.speed + w * away) * dt, fade = Math.exp(-w * dt)
    this.value = target + (away + pull) * fade
    this.speed = (this.speed - w * pull) * fade
    if (Math.abs(this.value - target) < 1e-4 && Math.abs(this.speed) < 1e-4) { this.value = target; this.speed = 0 }
    return this.value
  }

  jump(value: number) { this.value = value; this.speed = 0 }
}
