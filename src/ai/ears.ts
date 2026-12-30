import { createStore } from "../lib/store"
import { Transcript, type Ending, type HearingEvent } from "../lib/dictation"
import type { FromEars, ToEars } from "./ears.worker"
import { level } from "./level"
import workletUrl from "./mic.worklet.js?url&no-inline"

export type EarsState = { status: "idle" | "ready" } | { status: "loading"; progress: number } | { status: "failed"; reason: string }
export const ears = createStore<EarsState>({ status: "idle" })

type Listener = (events: HearingEvent[], last: boolean) => void
const listeners = new Map<number, Listener>()
let worker: Worker | undefined
let loading: Promise<void> | undefined
let nextId = 1
const post = (m: ToEars, transfer: Transferable[] = []) => worker?.postMessage(m, transfer)

let progress = 0
/** Whether someone is waiting. Loading ahead of time shows nothing, and says nothing if it fails. */
let wanted = false

/** Loads the recogniser. `ahead` is for before anyone has asked to talk. */
export function loadEars({ ahead = false } = {}): Promise<void> {
  if (!ahead && !wanted) {
    wanted = true
    if (loading && ears.get().status === "idle") ears.set({ status: "loading", progress })
  }
  return (loading ??= new Promise<void>((resolve, reject) => {
    progress = 0
    if (wanted) ears.set({ status: "loading", progress })
    worker = new Worker(new URL("./ears.worker.ts", import.meta.url), { type: "module" })
    const fail = (message: string) => {
      console.error("Speech recognition:", message)
      worker?.terminate()
      worker = loading = undefined
      if (wanted) ears.set({ status: "failed", reason: "Speech recognition could not load. Try again." })
      wanted = false
      for (const listener of listeners.values()) listener([], true)
      listeners.clear()
      reject(new Error("Speech recognition could not load. Try again."))
    }
    worker.onerror = e => fail(e.message)
    worker.onmessage = ({ data: m }: MessageEvent<FromEars>) => {
      if (m.type === "progress") {
        progress = m.loaded / m.total
        if (wanted) ears.set({ status: "loading", progress })
      }
      else if (m.type === "failed") fail(m.message)
      else if (m.type === "ready") { ears.set({ status: "ready" }); resolve() }
      else {
        listeners.get(m.id)?.(m.events, m.last)
        if (m.last) listeners.delete(m.id)
      }
    }
    post({ type: "load", base: new URL(`${import.meta.env.BASE_URL}speech/v1/`, document.baseURI).href })
  }))
}

/** An open microphone. Audio goes to `onAudio` in 40 ms pieces at 16 kHz. */
export class Microphone {
  onAudio: ((pcm: Float32Array) => void) | null = null
  private constructor(private readonly stream: MediaStream, private readonly context: AudioContext) {}

  /** `aloud` is for when the page is speaking too, and must not hear itself. */
  static async open({ aloud }: { aloud: boolean }): Promise<Microphone> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the microphone here.")
    const stream = await navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: aloud, noiseSuppression: aloud, autoGainControl: true } })
      .catch((e: DOMException) => {
        throw new Error(e.name === "NotFoundError" ? "No microphone found." : "The microphone is blocked. Allow it in the address bar, then try again.")
      })
    const context = new AudioContext()
    try {
      await context.audioWorklet.addModule(workletUrl)
      const node = new AudioWorkletNode(context, "microphone")
      const mic = new Microphone(stream, context)
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (!mic.onAudio) return
        level.hear(data)
        mic.onAudio(data)
      }
      context.createMediaStreamSource(stream).connect(node)
      if (context.state === "suspended") await context.resume()
      return mic
    } catch (e) {
      stream.getTracks().forEach(t => t.stop())
      void context.close()
      throw e
    }
  }

  close() {
    this.onAudio = null
    level.reset()
    this.stream.getTracks().forEach(t => t.stop())
    void this.context.close()
  }
}

/**
 * Loads the recogniser, then opens the microphone, so that it is only ever on when it can be used. Returns null if
 * `wanted` stops being true on the way.
 */
export async function openMicrophone(options: { aloud: boolean }, wanted: () => boolean): Promise<Microphone | null> {
  await loadEars()
  if (!wanted()) return null
  const mic = await Microphone.open(options)
  if (wanted()) return mic
  mic.close()
  return null
}

/** One stretch of listening. Call `stop` to settle the last words, or `drop` to throw them away. */
export function listen(mic: Microphone, vocabulary: string, onChange: (t: Transcript, events: HearingEvent[], last: boolean) => void) {
  const id = nextId++
  const transcript = new Transcript()
  if (!worker) queueMicrotask(() => onChange(transcript, [], true))
  listeners.set(id, (events, last) => { transcript.apply(events); onChange(transcript, events, last) })
  post({ type: "start", id, vocabulary })
  mic.onAudio = pcm => post({ type: "audio", id, pcm }, [pcm.buffer])
  return {
    stop() { mic.onAudio = null; level.reset(); post({ type: "stop", id }) },
    drop() { mic.onAudio = null; level.reset(); listeners.delete(id) },
  }
}

/** Resolves with one spoken answer. `ending` decides when the speaker has finished; `onPause` hears of every short pause. `enough` ends it by hand. */
export function listenOnce(mic: Microphone, vocabulary: string, ending: Ending, signal: AbortSignal, onWords: (text: string) => void, onPause: (text: string) => void, enough?: AbortSignal): Promise<string> {
  return new Promise(resolve => {
    let timer = 0, pause = 0, heard = ""
    const end = (text: string) => { clearTimeout(timer); clearTimeout(pause); signal.removeEventListener("abort", abort); enough?.removeEventListener("abort", stop); resolve(text) }
    const abort = () => { ear.drop(); end("") }
    const stop = () => ear.stop()
    const ear = listen(mic, vocabulary, (t, events, last) => {
      if (last) return end(ears.get().status === "failed" ? "" : t.text)
      if (t.text !== heard) onWords(heard = t.text)
      const wait = ending.next(t.text, events)
      if (wait === null) return
      clearTimeout(timer)
      clearTimeout(pause)
      pause = window.setTimeout(() => onPause(heard), 400)
      timer = window.setTimeout(() => ear.stop(), wait)
    })
    if (signal.aborted) abort()
    else { signal.addEventListener("abort", abort); enough?.addEventListener("abort", stop) }
  })
}
