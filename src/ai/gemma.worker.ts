import { Engine, loadLiteRtLm, WebGpuDeviceLostError, type Conversation } from "@litert-lm/core"
import { createCacheApiModelCache, getDefaultModelCache } from "@litert-lm/core/model-cache"
import prompts from "./prompts.json"
import type { Task } from "./prompts"
import { MODEL, type FromGemma, type ToGemma } from "./gemma.protocol"

/** Gemma runs in its own thread so that the page never stutters while it writes. */
const send = (m: FromGemma) => postMessage(m)
// The library only caches in Chromium by default; the plain Cache API works in the other browsers too.
const cache = getDefaultModelCache() ?? createCacheApiModelCache()
let engine: Engine | undefined
/** One conversation per task with its instructions already read. Each request continues a copy. */
const ready = new Map<Task, Promise<Conversation>>()
const cancelled = new Set<number>()
let line = Promise.resolve()

async function load(runtime: string) {
  await loadLiteRtLm(runtime)
  engine = await Engine.create({
    model: MODEL,
    modelCache: cache,
    maxNumTokens: 2048,
    onModelLoadProgress: p => send({ type: "progress", loaded: p.loadedBytes, total: p.totalBytes ?? MODEL.size, cached: p.source === "cache" }),
  })
  send({ type: "warming" })
  await prepare("cards")
  await prepare("tutor")
  send({ type: "ready" })
}

function prepare(task: Task): Promise<Conversation> {
  let c = ready.get(task)
  if (!c) {
    const p = prompts[task]
    c = engine!.createConversation({
      systemMessage: p.system,
      initialMessages: p.examples.flatMap(([user, model]) => [{ role: "user", content: user! }, { role: "assistant", content: model! }]),
      thinkingConfig: { enableThinking: false },
      sessionConfig: { maxOutputTokens: p.maxTokens, samplerParams: { temperature: p.temperature, k: 20, p: 0.9 } },
      prefillPrefaceOnInit: true,
    })
    ready.set(task, c)
  }
  return c
}

async function run(id: number, task: Task, text: string) {
  if (cancelled.delete(id)) return send({ type: "done", id })
  const conversation = await (await prepare(task)).clone()
  try {
    for await (const chunk of conversation.sendMessageStream(text)) {
      if (cancelled.has(id)) break
      const content = typeof chunk.content === "string" ? chunk.content : (chunk.content ?? []).map(c => (c.type === "text" ? c.text : "")).join("")
      if (content) send({ type: "text", id, text: content })
    }
    send({ type: "done", id })
  } finally {
    cancelled.delete(id)
    await conversation.close()
  }
}

onmessage = ({ data: m }: MessageEvent<ToGemma>) => {
  if (m.type === "probe") {
    cache.list().then(all => send({ type: "probed", cached: all.some(x => x.sha256 === MODEL.sha256 || x.key === MODEL.sha256) }), () => send({ type: "probed", cached: false }))
  } else if (m.type === "load") {
    load(m.runtime).catch(e => send({ type: "failed", message: String(e?.message ?? e) }))
  } else if (m.type === "cancel") {
    cancelled.add(m.id)
  } else {
    line = line.then(() => run(m.id, m.task, m.text)).catch(e => {
      const message = String(e?.message ?? e)
      // A lost graphics device never comes back: the page has to start the model again.
      send(e instanceof WebGpuDeviceLostError ? { type: "failed", message } : { type: "error", id: m.id, message })
    })
  }
}
