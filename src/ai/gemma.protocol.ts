import type { Task } from "./prompts"

/** Pinned to one commit and checksum: the prompts are tuned to these exact weights. */
export const MODEL = {
  url: import.meta.env.VITE_MODEL_URL
    ?? "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/c6a1202a829ddd234650c1adaebfa7215c935c8b/gemma-4-E2B-it-gpu.litertlm",
  sha256: "3128b3d7ac7f261fce24d69fb25f1c6138be9abda54f54d6693c759564121396",
  size: 2_386_877_044,
}

export type ToGemma =
  | { type: "probe" }
  | { type: "load"; runtime: string }
  | { type: "generate"; id: number; task: Task; text: string }
  | { type: "cancel"; id: number }

export type FromGemma =
  | { type: "probed"; cached: boolean }
  | { type: "progress"; loaded: number; total: number; cached: boolean }
  | { type: "warming" }
  | { type: "ready" }
  | { type: "failed"; message: string }
  | { type: "text"; id: number; text: string }
  | { type: "done"; id: number }
  | { type: "error"; id: number; message: string }
