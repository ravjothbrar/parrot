import type { HearingEvent } from "../lib/dictation"

/** TinyASR in its own thread: loads the English model once, then turns 16 kHz audio into words as it arrives. */
export type ToEars =
  | { type: "load"; base: string }
  | { type: "start"; id: number; vocabulary: string }
  | { type: "audio"; id: number; pcm: Float32Array }
  | { type: "stop"; id: number }
export type FromEars =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "failed"; message: string }
  | { type: "events"; id: number; events: HearingEvent[]; last: boolean }

type Exports = {
  memory: WebAssembly.Memory
  tinyasr_alloc(n: number): number
  tinyasr_dealloc(p: number, n: number): void
  tinyasr_load(model: number, n: number, vad: number, vadN: number, err: number, errN: number): number
  tinyasr_clock(): number
  tinyasr_session_new(m: number, lang: number, clock: number, beam: number, lowCpu: number, err: number, errN: number): number
  tinyasr_session_set_context(s: number, title: number, description: number, caption: number, score: number): void
  tinyasr_session_push(s: number, pcm: number, n: number): number
  tinyasr_session_finish(s: number): number
  tinyasr_session_free(s: number): void
}

const FILES = { model: "en-ru-uk.tzf.gz", vad: "silero_vad.onnx.gz" }
/** Download sizes, for progress before the server has said anything. */
const TOTAL = 33_400_935 + 1_936_861
const ERR = 512
const send = (m: FromEars) => postMessage(m)

let x: Exports, model = 0, session = 0, current = 0

const bytes = () => new Uint8Array(x.memory.buffer)
function put(data: Uint8Array): [number, number] {
  const p = x.tinyasr_alloc(data.length)
  bytes().set(data, p)
  return [p, data.length]
}
const free = ([p, n]: [number, number]) => x.tinyasr_dealloc(p, n)
const cstr = (s: string) => put(new TextEncoder().encode(`${s}\0`))
function read(p: number): string {
  if (!p) return ""
  const m = bytes()
  return new TextDecoder().decode(m.slice(p, m.indexOf(0, p)))
}
const events = (p: number) => JSON.parse(read(p) || "[]") as HearingEvent[]

/** Runs a call that reports failure by returning 0 and writing the reason. */
function attempt(what: string, call: (err: number) => number): number {
  const err = put(new Uint8Array(ERR))
  try {
    const result = call(err[0])
    if (!result) throw new Error(read(err[0]) || `Could not ${what}`)
    return result
  } finally { free(err) }
}

let loaded = 0
async function download(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`)
  const counted = response.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, out) {
      loaded += chunk.length
      send({ type: "progress", loaded: Math.min(loaded, TOTAL), total: TOTAL })
      out.enqueue(chunk)
    },
  }))
  const data = new Uint8Array(await new Response(counted).arrayBuffer())
  // Some servers unpack .gz files on the way out, so look at the bytes rather than the name.
  if (data[0] !== 0x1f || data[1] !== 0x8b) return data
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())
}

async function instantiate(base: string): Promise<Exports> {
  const imports = { env: { now: () => performance.now() / 1000 } }
  let last: unknown
  // Relaxed SIMD is faster; browsers without it refuse to compile that build and get the other one.
  for (const build of ["tinyasr-relaxed.wasm", "tinyasr.wasm"]) {
    try {
      const code = await (await fetch(base + build)).arrayBuffer()
      return (await WebAssembly.instantiate(code, imports)).instance.exports as unknown as Exports
    } catch (e) { last = e }
  }
  throw last
}

async function load(base: string) {
  const [exports, weights, vad] = await Promise.all([
    instantiate(base), download(base + FILES.model), download(base + FILES.vad),
  ])
  x = exports
  const w = put(weights), v = put(vad)
  model = attempt("load the speech model", err => x.tinyasr_load(...w, ...v, err, ERR))
  free(w)
  free(v)
  send({ type: "ready" })
}

function begin(id: number, vocabulary: string) {
  if (session) x.tinyasr_session_free(session)
  const lang = cstr("en")
  session = attempt("start listening", err => x.tinyasr_session_new(model, lang[0], x.tinyasr_clock(), 1, 0, err, ERR))
  free(lang)
  current = id
  if (vocabulary) {
    // Leans the recogniser towards the learner's own terms: "stroma", not "stroller".
    const words = cstr(vocabulary)
    x.tinyasr_session_set_context(session, words[0], 0, 0, 0)
    free(words)
  }
}

function hear(pcm: Float32Array) {
  const block: [number, number] = [x.tinyasr_alloc(pcm.length * 4), pcm.length * 4]
  new Float32Array(x.memory.buffer, block[0], pcm.length).set(pcm)
  const heard = events(x.tinyasr_session_push(session, block[0], pcm.length))
  free(block)
  if (heard.length) send({ type: "events", id: current, events: heard, last: false })
}

onmessage = ({ data: m }: MessageEvent<ToEars>) => {
  if (m.type === "load") return void load(m.base).catch(e => send({ type: "failed", message: String(e?.message ?? e) }))
  if (m.type === "start") return begin(m.id, m.vocabulary)
  if (m.id !== current || !session) return
  if (m.type === "audio") return hear(m.pcm)
  send({ type: "events", id: current, events: events(x.tinyasr_session_finish(session)), last: true })
  x.tinyasr_session_free(session)
  session = 0
}
