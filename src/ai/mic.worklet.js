// Resamples the microphone from the device's own rate to 16 kHz, in 40 ms pieces. (Asking the browser for a 16 kHz
// context instead gives silence on some devices.) Based on the TinyASR demo, Apache-2.0.
class Microphone extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ratio = sampleRate / 16000
    this.at = 0
    this.lastRaw = 0
    this.lastSmooth = 0
    this.out = []
  }

  process([[input]]) {
    if (!input) return true
    const n = input.length
    const smooth = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const before = i ? input[i - 1] : this.lastRaw
      const after = i + 1 < n ? input[i + 1] : input[i]
      smooth[i] = this.ratio >= 2 ? (before + input[i] + after) / 3 : input[i]
    }
    let t = this.at
    for (; t < n - 1; t += this.ratio) {
      const k = Math.floor(t)
      const a = k < 0 ? this.lastSmooth : smooth[k]
      this.out.push(a + (smooth[k + 1] - a) * (t - k))
    }
    this.at = t - n
    this.lastRaw = input[n - 1]
    this.lastSmooth = smooth[n - 1]
    if (this.out.length >= 640) {
      const piece = Float32Array.from(this.out)
      this.out = []
      this.port.postMessage(piece, [piece.buffer])
    }
    return true
  }
}
registerProcessor("microphone", Microphone)
