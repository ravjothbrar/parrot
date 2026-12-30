import { sampleRate, stream } from "kanti-tts/browser"
import { level } from "./level"

/** Kanti Tiny reads aloud. Sound starts with the first samples, while the rest of the sentence is still being made. */
type Take = { parts: Int16Array[]; done: boolean; failed: boolean; onPart: () => void }

const takes = new Map<string, Take>()
const KEEP = 24
let context: AudioContext | undefined
let output: AnalyserNode

/** Must be called from a click or key press the first time, or the browser keeps the page silent. */
export async function unlockVoice() {
  if (!context) {
    context = new AudioContext()
    output = context.createAnalyser()
    output.fftSize = 256
    output.connect(context.destination)
    level.watch(output)
  }
  if (context.state !== "running") await context.resume()
}

function take(text: string): Take {
  const made = takes.get(text)
  if (made) return made
  const t: Take = { parts: [], done: false, failed: false, onPart: () => {} }
  takes.set(text, t)
  if (takes.size > KEEP) takes.delete(takes.keys().next().value!)
  stream(text, part => { t.parts.push(part); t.onPart() })
    .catch(e => { console.error("Voice:", e); t.failed = true; takes.delete(text) })
    .finally(() => { t.done = true; t.onPart() })
  return t
}

export function prepareSpeech(text: string) { if (text.trim()) take(text) }

/** Speaks, and resolves once the last sample has been played or `signal` aborts. */
export async function speak(text: string, signal: AbortSignal): Promise<void> {
  if (!text.trim() || signal.aborted) return
  await unlockVoice()
  if (signal.aborted) return
  const ctx = context!
  const t = take(text)
  const playing = new Set<AudioBufferSourceNode>()
  let at = 0, used = 0
  const schedule = () => {
    for (; used < t.parts.length; used++) {
      const pcm = t.parts[used]!
      if (!pcm.length) continue
      const buffer = ctx.createBuffer(1, pcm.length, sampleRate)
      const channel = buffer.getChannelData(0)
      for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i]! / 32768
      const node = ctx.createBufferSource()
      node.buffer = buffer
      node.connect(output)
      // A small lead lets the next part arrive before this one runs out.
      at = Math.max(at, ctx.currentTime + 0.03)
      node.start(at)
      at += buffer.duration
      playing.add(node)
      node.onended = () => playing.delete(node)
    }
  }
  await new Promise<void>(resolve => {
    let timer = 0
    const finish = () => { clearTimeout(timer); t.onPart = () => {}; signal.removeEventListener("abort", hush); resolve() }
    const hush = () => { playing.forEach(n => n.stop()); finish() }
    signal.addEventListener("abort", hush)
    t.onPart = () => {
      schedule()
      if (t.done) timer = window.setTimeout(finish, Math.max(0, (at - ctx.currentTime) * 1000))
    }
    t.onPart()
  })
}
