import { createStore } from "../lib/store"
import { MODEL, type FromGemma, type ToGemma } from "./gemma.protocol"
import type { Task } from "./prompts"
import runtime from "./runtime.json"

export type GemmaState =
  | { status: "checking" | "absent" | "cached" | "warming" | "ready" }
  | { status: "loading"; progress: number; cached: boolean }
  | { status: "unsupported" | "failed"; reason: string }

export const gemma = createStore<GemmaState>({ status: "checking" })
export const MODEL_GB = (MODEL.size / 1e9).toFixed(1)

type Job = { push(text: string): void; end(error?: Error): void }
const jobs = new Map<number, Job>()
let worker: Worker | undefined
let nextId = 1

const post = (m: ToGemma) => worker?.postMessage(m)

function start() {
  worker = new Worker(new URL("./gemma.worker.ts", import.meta.url), { type: "module" })
  worker.onmessage = ({ data: m }: MessageEvent<FromGemma>) => {
    if (m.type === "probed") {
      gemma.set({ status: m.cached ? "cached" : "absent" })
      if (m.cached) loadGemma()
    } else if (m.type === "progress") gemma.set({ status: "loading", progress: Math.min(1, m.loaded / m.total), cached: m.cached })
    else if (m.type === "warming" || m.type === "ready") gemma.set({ status: m.type })
    else if (m.type === "failed") fail(m.message)
    else if (m.type === "text") jobs.get(m.id)?.push(m.text)
    else {
      jobs.get(m.id)?.end(m.type === "error" ? new Error(m.message) : undefined)
      jobs.delete(m.id)
    }
  }
  worker.onerror = e => fail(e.message || "The model's worker stopped")
}

function fail(reason: string) {
  console.error("Gemma:", reason)
  worker?.terminate()
  worker = undefined
  for (const job of jobs.values()) job.end(new Error(reason))
  jobs.clear()
  gemma.set({ status: "failed", reason: explain(reason) })
}

function explain(reason: string): string {
  if (/quota|storage/i.test(reason)) return "Not enough free disk space for the model."
  if (/fetch|network|http/i.test(reason)) return "The download was interrupted."
  if (/memory|device|buffer|lost/i.test(reason)) return "This device ran out of graphics memory."
  return "The model could not start."
}

/** Finds out whether the model can run here, and starts it if it was downloaded on an earlier visit. */
export async function checkGemma() {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
  if (!gpu || !(await gpu.requestAdapter().catch(() => null))) {
    return gemma.set({ status: "unsupported", reason: "Writing cards needs WebGPU. Try Chrome or Edge on a computer." })
  }
  start()
  post({ type: "probe" })
}

export function loadGemma() {
  const { status } = gemma.get()
  if (status === "checking" || status === "loading" || status === "warming" || status === "ready" || status === "unsupported") return
  if (!worker) start()
  gemma.set({ status: "loading", progress: 0, cached: status === "cached" })
  post({ type: "load", runtime: new URL(`${import.meta.env.BASE_URL}runtime/${runtime.version}`, document.baseURI).href })
}

/** Streams the model's answer as it is written. Aborting `signal`, or leaving the loop, stops the model. */
export async function* generate(task: Task, text: string, signal?: AbortSignal): AsyncGenerator<string> {
  const id = nextId++
  const waiting: string[] = []
  let ended = false, error: Error | undefined, wake = () => {}
  jobs.set(id, {
    push: t => { waiting.push(t); wake() },
    end: e => { ended = true; error = e; wake() },
  })
  const stop = () => { ended = true; wake() }
  signal?.addEventListener("abort", stop)
  post({ type: "generate", id, task, text })
  try {
    for (;;) {
      if (signal?.aborted) return
      if (waiting.length) yield waiting.splice(0).join("")
      else if (error) throw error
      else if (ended) return
      else await new Promise<void>(r => { wake = r })
    }
  } finally {
    signal?.removeEventListener("abort", stop)
    if (jobs.delete(id)) post({ type: "cancel", id })
  }
}
