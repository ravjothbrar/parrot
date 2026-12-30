/**
 * Runs a stream before it is known whether anyone wants it, and keeps what has arrived so far. The tutor uses it to think
 * about an answer during the pause in which the learner may still go on.
 */
export class Early {
  private chunks: string[] = []
  private over = false
  private error: unknown
  private wake = () => {}
  private readonly stopping = new AbortController()

  constructor(run: (signal: AbortSignal) => AsyncIterable<string>) { void this.fill(run) }

  private async fill(run: (signal: AbortSignal) => AsyncIterable<string>) {
    try { for await (const chunk of run(this.stopping.signal)) { this.chunks.push(chunk); this.wake() } }
    catch (e) { this.error = e }
    this.over = true
    this.wake()
  }

  drop() { this.stopping.abort() }

  async *read(signal: AbortSignal): AsyncGenerator<string> {
    const stop = () => { this.drop(); this.wake() }
    if (signal.aborted) stop()
    signal.addEventListener("abort", stop)
    try {
      for (let i = 0; !signal.aborted; ) {
        if (i < this.chunks.length) yield this.chunks[i++]!
        else if (this.over) { if (this.error) throw this.error; return }
        else await new Promise<void>(r => { this.wake = r })
      }
    } finally { signal.removeEventListener("abort", stop); this.drop() }
  }
}
