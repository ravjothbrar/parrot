import { useLayoutEffect, useRef } from "react"
import { ears } from "../ai/ears"
import { gemma } from "../ai/gemma"
import { level } from "../ai/level"
import { writing } from "../app/writer"
import { tutoring } from "../app/tutoring"
import { Glide } from "../lib/glide"
import { useStore } from "../lib/store"
import type { Tab } from "./App"

const PERCH: Record<Tab, number> = { cards: 0.93, practise: 0.8, tutor: 0.67 }

/**
 * The parrot on the line under the title. It walks along as a model downloads, leans in while you talk, bobs while the
 * model thinks and moves its beak in time with the voice.
 */
export function Parrot({ tab }: { tab: Tab }) {
  const g = useStore(gemma), e = useStore(ears), w = useStore(writing), t = useStore(tutoring)
  const bird = useRef<SVGSVGElement>(null), walker = useRef<HTMLDivElement>(null), done = useRef<HTMLDivElement>(null)
  const progress = g.status === "loading" && !g.cached ? g.progress : e.status === "loading" ? e.progress : null
  const thinking = w.busy || t.phase === "thinking" || g.status === "warming"

  const goal = useRef({ progress, perch: PERCH[tab] })
  goal.current = { progress, perch: PERCH[tab] }

  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)")
    // The bird stands at the end of the bar, or on its perch, plus whatever distance is left from the last change of place.
    const bar = new Glide(0, 1.5), gap = new Glide(0, 0.7)
    let frame = 0, last = performance.now(), beak = 0, lean = 0, loading = false, place = goal.current.perch
    const draw = (now: number) => {
      const { progress, perch } = goal.current
      // After a stay in the background there is nothing to catch up on.
      const dt = Math.min(0.1, Math.max(0, now - last) / 1000)
      last = now
      const at = place + gap.value
      if ((progress !== null) !== loading) {
        loading = progress !== null
        if (loading) bar.jump(progress!)
      }
      if (loading) bar.step(progress!, dt)
      const next = loading ? bar.value : perch
      // A step of the bar is walked along with. A change of place is walked to.
      if (Math.abs(next - place) > 0.05) gap.value = at - next
      place = next
      if (still.matches) { if (loading) bar.jump(progress!); gap.jump(0); place = loading ? bar.value : perch }
      else {
        gap.step(0, dt)
        beak += (level.spoken - beak) * 0.5
        lean += (level.heard - lean) * 0.2
      }
      walker.current!.style.transform = `translateX(${((place + gap.value) * 100).toFixed(3)}%)`
      done.current!.style.transform = `scaleX(${bar.value.toFixed(5)})`
      bird.current!.style.setProperty("--beak", beak.toFixed(3))
      bird.current!.style.setProperty("--lean", lean.toFixed(3))
      frame = requestAnimationFrame(draw)
    }
    draw(last)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div className="line">
      <div className="done" ref={done} style={{ opacity: progress === null ? 0 : 1 }} />
      <div className="perch" ref={walker}>
        <svg ref={bird} className={thinking ? "bird thinking" : progress !== null ? "bird walking" : "bird"} viewBox="0 0 48 48" aria-hidden="true">
          <g className="legs"><path d="M21 38v9M26 38v9" /></g>
          <g className="torso">
            <path d="M31 22c2 11-3 18-11 18-4 0-7-1-9-3L3 46l3-13c1-9 6-16 13-18z" />
            <path className="wing" d="M12 34c1-8 5-13 12-14 1 8-3 14-12 14z" />
          </g>
          <g className="head">
            <path className="crest" d="M20 7c-2-3-5-4-8-3 3 1 4 3 5 6z" />
            <path d="M34 14c0 7-3 12-9 12s-9-5-9-11S20 4 26 4s8 5 8 10z" />
            <path className="jaw" d="M33 17c1 3 0 5-2 6-1-2-1-4 0-6z" />
            <path className="beak" d="M32 8c6 0 9 4 7 11-2-3-4-4-7-4z" />
            <circle className="eye" cx="28" cy="11.5" r="1.7" />
          </g>
        </svg>
      </div>
    </div>
  )
}
