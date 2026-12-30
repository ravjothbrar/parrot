/** Speech recogniser events (one JSON array per push of audio). */
export type Word = { text: string; start: number; end: number; join?: boolean }
export type HearingEvent =
  | { type: "commit"; words: Word[] }
  | { type: "partial"; open: Word[]; tail: Word[] }
  | { type: "eou"; at: number; p: number }

export const join = (words: Word[]) =>
  words.map((w, i) => (i && !w.join ? " " : "") + w.text).join("").trim()

/** The words of one recording: settled ones, and the ones the recogniser may still change. */
export class Transcript {
  private settled: Word[] = []
  private moving: Word[] = []

  apply(events: HearingEvent[]) {
    for (const e of events) {
      if (e.type === "commit") { this.settled.push(...e.words); this.moving = [] }
      else if (e.type === "partial") this.moving = [...e.open, ...e.tail]
    }
  }

  get final() { return join(this.settled) }
  get draft() { return join(this.moving) }
  get text() { return [this.final, this.draft].filter(Boolean).join(" ") }
}

/**
 * Decides when a spoken answer is over. Each call returns how long to wait for more, in milliseconds, or null to leave
 * the wait already running alone.
 */
export class Ending {
  private words = ""
  /**
   * `complete` says whether the words so far already are the whole answer. With `patience`, a speaker who has to think
   * gets that long, even after what sounds like an ending.
   */
  constructor(private readonly complete: (text: string) => boolean = () => false, private readonly patience?: number) {}

  next(text: string, events: HearingEvent[]): number | null {
    // The recogniser goes on polishing capitals and full stops after the speaker has stopped. Only new words count.
    const words = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    const more = words !== this.words
    this.words = words
    if (!words) return null
    const pause = events.findLast(e => e.type === "eou")
    if (pause && (this.complete(text) || (!this.patience && pause.p > 0.5))) return 350
    return more ? this.patience ?? 1500 : null
  }
}

const count = (s: string) => (s.match(/\S+/g) ?? []).length

/**
 * Cuts a running transcript into passages for the card writer, so cards appear while you are still talking.
 * It cuts only after a full sentence, and only once there is enough to work with.
 */
export class Passages {
  private taken = 0
  constructor(private readonly enough = 32) {}

  next(final: string, ended = false): string | null {
    const rest = final.slice(this.taken)
    if (ended) { this.taken = final.length; return rest.trim() || null }
    const stop = Math.max(...[...rest.matchAll(/[.!?]["”’)]?(?=\s|$)/g)].map(m => m.index + m[0].length), 0)
    const passage = rest.slice(0, stop)
    if (count(passage) < this.enough) return null
    this.taken += stop
    return passage.trim()
  }
}

/** Cuts text into pieces the model can take whole, at the ends of sentences where there are any. */
export function split(text: string, most = 130): string[] {
  const pieces: string[] = []
  let piece: string[] = []
  const close = () => { if (piece.length) pieces.push(piece.join(" ")); piece = [] }
  for (const sentence of text.trim().split(/(?<=[.!?]["”’)]?)\s+/)) {
    const words = sentence.split(/\s+/).filter(Boolean)
    if (piece.length + words.length > most) close()
    while (words.length > most) pieces.push(words.splice(0, most).join(" "))
    piece.push(...words)
  }
  close()
  return pieces
}
