/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Serve the language model's weights from another address. */
  readonly VITE_MODEL_URL?: string
}
