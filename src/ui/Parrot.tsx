import { useLayoutEffect, useRef, useState } from "react"
import { ears } from "../ai/ears"
import { gemma } from "../ai/gemma"
import { level } from "../ai/level"
import { marking } from "../app/marking"
import { writing } from "../app/writer"
import { tutoring } from "../app/tutoring"
import { Glide } from "../lib/glide"
import { BITE, peck, PECK_SECONDS, scatter, crumbShown } from "../lib/peck"
import { useStore } from "../lib/store"
import type { Tab } from "./App"

/** In pixels: how far a hop carries the bird, how high, and how far in front of its feet the beak lands. */
const REACH = 8, HEIGHT = 11, BEAK = 9
/** In seconds. A load that is over sooner than this is not worth leaving the perch for. */
const PATIENCE = 0.6
const PERCH: Record<Tab, number> = { cards: 0.93, practise: 0.8, tutor: 0.67 }

/**
 * The parrot on the line under the title. It walks along as a model downloads, eating the
 * crumbs ahead of it, leans in while you talk, bobs while the
 * model thinks and moves its beak in time with the voice.
 */
export function Parrot({ tab }: { tab: Tab }) {
  const g = useStore(gemma), e = useStore(ears), w = useStore(writing), t = useStore(tutoring), m = useStore(marking)
  const bird = useRef<SVGSVGElement>(null), walker = useRef<HTMLDivElement>(null), done = useRef<HTMLDivElement>(null), food = useRef<HTMLDivElement>(null)
  const [crumbs] = useState(() => scatter())
  const progress = g.status === "loading" && !g.cached ? g.progress : e.status === "loading" ? e.progress : null
  const thinking = w.busy || t.phase === "thinking" || m.phase === "checking" || g.status === "warming"

  const goal = useRef({ progress, thinking, perch: PERCH[tab] })
  goal.current = { progress, thinking, perch: PERCH[tab] }

  useLayoutEffect(() => {
    const places = crumbs.map(c => c.at), look = places.map(() => "")
    const still = matchMedia("(prefers-reduced-motion: reduce)")
    // The bird stands at the end of the bar, or on its perch, plus whatever distance is left from the last change of place.
    const bar = new Glide(0, 1.5), gap = new Glide(0, 0.8)
    // Every pose is eased in and out as well, so that none of them ever snaps on or off, or starts halfway.
    const beak = new Glide(0, 0.1), lean = new Glide(0, 0.4), sway = new Glide(0, 0.5), bob = new Glide(0, 0.5)
    let frame = 0, last = performance.now(), time = 0, waited = 0, loading = false, pecking = -1, eaten = -1, place = goal.current.perch
    const pose = (name: string, value: number) => bird.current!.style.setProperty(name, value.toFixed(3))
    const draw = (now: number) => {
      const { progress, thinking, perch } = goal.current
      // When the browser was busy the bird carries on from where it was. Making up for the lost time would be a leap.
      const dt = Math.min(0.034, Math.max(0, now - last) / 1000)
      last = now
      time += dt
      const at = place + gap.value, speed = (loading ? bar.speed : 0) + gap.speed
      waited = progress === null ? 0 : waited + dt
      const load = progress !== null && (loading || waited > PATIENCE)
      if (load !== loading) {
        loading = load
        if (loading) {
          bar.jump(progress!)
          eaten = places.findLastIndex(s => s <= progress!)
        }
        done.current!.style.opacity = loading ? "1" : "0"
      }
      if (loading) bar.step(progress!, dt)
      const next = loading ? bar.value : perch
      // A step of the bar is walked along with. A change of place is walked to, at first with the speed it already had.
      if (Math.abs(next - place) > 0.05) { gap.value = at - next; gap.speed = speed - (loading ? bar.speed : 0) }
      place = next
      if (still.matches) { if (loading) bar.jump(progress!); gap.jump(0); place = loading ? bar.value : perch }
      else gap.step(0, dt)
      // Food. A hop starts early enough for the beak to come down on the next crumb.
      const ahead = places[eaten + 1], width = done.current!.offsetWidth
      if (loading && !still.matches && pecking < 0 && ahead !== undefined && Math.abs(gap.value) < 0.01) {
        const away = (ahead - place) * width - bar.speed * width * BITE * PECK_SECONDS
        if (away <= REACH + BEAK) pecking = 0
      }
      if (pecking >= 0) {
        const before = pecking
        pecking += dt / PECK_SECONDS
        // Whatever the beak covers goes in one bite.
        if (before < BITE && pecking >= BITE) while (eaten + 1 < places.length && (places[eaten + 1]! - place) * width <= REACH + BEAK + 4) eaten++
        if (pecking >= 1) pecking = -1
      }
      while (eaten + 1 < places.length && loading && places[eaten + 1]! <= bar.value) eaten++
      const { hop, reach, dip } = peck(pecking)
      places.forEach((s, i) => {
        const gone = loading && i <= eaten, shown = gone ? "eaten" : loading ? crumbShown(s, bar.value).toFixed(2) : "0"
        if (shown === look[i]) return
        look[i] = shown
        const crumb = food.current!.children[i] as HTMLElement
        crumb.className = gone ? "eaten" : ""
        crumb.style.opacity = gone ? "" : shown
      })
      walker.current!.style.transform = `translate(calc(${((place + gap.value) * 100).toFixed(3)}% + ${(reach * REACH).toFixed(2)}px), ${(-hop * HEIGHT).toFixed(2)}px)`
      done.current!.style.transform = `scaleX(${bar.value.toFixed(5)})`
      if (!still.matches) {
        // It sways from foot to foot while it walks, wherever it is going, and stands still to eat.
        const pace = Math.abs(gap.speed) * width / 150
        sway.step(pecking >= 0 ? 0 : Math.min(1, pace + (loading ? 0.7 : 0)), dt)
        pose("--sway", sway.value * Math.sin(time * 2 * Math.PI / 0.6))
        pose("--bob", bob.step(thinking ? 1 : 0, dt) * (1 - Math.cos(time * 2 * Math.PI / 1.1)) / 2)
        pose("--beak", beak.step(level.spoken, dt))
        pose("--lean", lean.step(level.heard, dt))
        pose("--dip", dip)
      }
      frame = requestAnimationFrame(draw)
    }
    draw(last)
    return () => cancelAnimationFrame(frame)
  }, [crumbs])

  return (
    <div className="line">
      <div className="done" ref={done} />
      <div className="food" ref={food} aria-hidden="true">{crumbs.map(c => <i key={c.at} style={{ left: `${c.at * 100}%`, scale: c.size, rotate: `${c.tilt}deg` }} />)}</div>
      <div className="perch" ref={walker}>
        <svg ref={bird} className="bird" viewBox="0 0 48 48" aria-hidden="true">
          <defs>
            <linearGradient id="plumage" gradientUnits="userSpaceOnUse" x1="33" y1="4" x2="6" y2="45">
              <stop stopColor="#46b95c" /><stop offset=".26" stopColor="#22c3ae" /><stop offset=".44" stopColor="#0d8a8f" /><stop offset=".64" stopColor="#2f5fe3" /><stop offset=".92" stopColor="#15225e" />
            </linearGradient>
            <linearGradient id="wing" gradientUnits="userSpaceOnUse" x1="23" y1="20" x2="12" y2="35">
              <stop stopColor="#5ad08a" /><stop offset=".45" stopColor="#1fb9c4" /><stop offset="1" stopColor="#2449c9" />
            </linearGradient>
          </defs>
          <g className="legs"><path d="M21 38v9M26 38v9" /></g>
          <g className="trunk"><g className="torso">
            <path d="M31 22c2 11-3 18-11 18-4 0-7-1-9-3L3 46l3-13c1-9 6-16 13-18z" />
            <path className="wing" d="M12 34c1-8 5-13 12-14 1 8-3 14-12 14z" />
          </g>
          <g className="head">
            <path className="crest" d="M20 7c-2-3-5-4-8-3 3 1 4 3 5 6z" />
            <path d="M34 14c0 7-3 12-9 12s-9-5-9-11S20 4 26 4s8 5 8 10z" />
            <path className="jaw" d="M33 17c1 3 0 5-2 6-1-2-1-4 0-6z" />
            <path className="beak" d="M32 8c6 0 9 4 7 11-2-3-4-4-7-4z" />
            <circle className="eye" cx="28" cy="11.5" r="1.7" />
          </g></g>
        </svg>
      </div>
    </div>
  )
}
