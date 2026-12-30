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
/**
 * One conversation per task with its instructions already read, and the copy of it that the next request will continue.
 * That copy is always taken before the previous one is used: once the newest copy has been closed, the runtime refuses
 * to make another ("Dependency task is invalid", LiteRT-LM 0.21.0).
 */
type Prepared = { base: Conversation; next: Conversation }
const ready = new Map<Task, Promise<Prepared>>()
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

function prepare(task: Task): Promise<Prepared> {
  let prepared = ready.get(task)
  if (!prepared) {
    const p = prompts[task]
    prepared = engine!.createConversation({
      systemMessage: p.system,
      initialMessages: p.examples.flatMap(([user, model]) => [{ role: "user", content: user! }, { role: "assistant", content: model! }]),
      thinkingConfig: { enableThinking: false },
      sessionConfig: { maxOutputTokens: p.maxTokens, samplerParams: { temperature: p.temperature, k: 20, p: 0.9 } },
      prefillPrefaceOnInit: true,
    }).then(async base => ({ base, next: await base.clone() }))
    ready.set(task, prepared)
  }
  return prepared
}

async function run(id: number, task: Task, text: string) {
  if (cancelled.delete(id)) return send({ type: "done", id })
  try {
    const prepared = await prepare(task)
    const conversation = prepared.next
    prepared.next = await prepared.base.clone()
    try {
      for await (const chunk of conversation.sendMessageStream(text)) {
        if (cancelled.has(id)) break
        const content = typeof chunk.content === "string" ? chunk.content : (chunk.content ?? []).map(c => (c.type === "text" ? c.text : "")).join("")
        if (content) send({ type: "text", id, text: content })
      }
    } finally {
      await conversation.close()
    }
    send({ type: "done", id })
  } catch (e) {
    // Start this task afresh next time, rather than from a conversation in an unknown state.
    ready.delete(task)
    throw e
  } finally {
    cancelled.delete(id)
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
