// Copies the language model's WebAssembly runtime and the licences next to the page, so the site serves everything it
// runs from its own origin. Only the model weights come from elsewhere.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs"

const root = new URL("..", import.meta.url)
const at = path => new URL(path, root)
const { version } = JSON.parse(readFileSync(at("node_modules/@litert-lm/core/package.json"), "utf8"))
const lock = readFileSync(at("src/ai/runtime.json"), "utf8")
if (JSON.parse(lock).version !== version) throw new Error(`src/ai/runtime.json must say ${version}, the installed @litert-lm/core`)

rmSync(at("public/runtime"), { recursive: true, force: true })
cpSync(at("node_modules/@litert-lm/core/wasm"), at(`public/runtime/${version}`), { recursive: true })
mkdirSync(at("public/licenses"), { recursive: true })
for (const file of ["LICENSE", "NOTICE", "CMUDICT-LICENSE"]) cpSync(at(`node_modules/kanti-tts/${file}`), at(`public/licenses/kanti-tts-${file}.txt`))
cpSync(at("scripts/litert-lm-LICENSE.txt"), at("public/licenses/litert-lm-LICENSE.txt"))
for (const name of ["@fontsource-variable/figtree", "react", "react-dom", "ts-fsrs"]) {
  cpSync(at(`node_modules/${name}/LICENSE`), at(`public/licenses/${name.split("/").at(-1)}-LICENSE.txt`))
}
