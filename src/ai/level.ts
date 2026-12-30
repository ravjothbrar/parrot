/** How loud things are right now, 0 to 1, for the parrot. Read every frame, so it stays out of React. */
let heard = 0
let speaking: AnalyserNode | null = null
const wave = new Float32Array(256)
const loudness = (pcm: Float32Array) => Math.min(1, Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length) * 9)

export const level = {
  hear(pcm: Float32Array) { heard = loudness(pcm) },
  reset() { heard = 0 },
  watch(node: AnalyserNode) { speaking = node },
  get heard() { return heard },
  get spoken() {
    if (!speaking) return 0
    speaking.getFloatTimeDomainData(wave)
    return Math.min(1, loudness(wave) * 0.8)
  },
}
