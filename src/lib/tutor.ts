import { prompt, type Item } from "./cards"
import { Early } from "./early"
import { asked, gaveUp, quickGrade, readReply, roughGrade, sentences, type Verdict } from "./grade"
import { Rating, type Grade } from "./schedule"
import { speakable, spokenQuestion } from "./speakable"

export type Exchange = { said: string; reply: string }
export type TutorState = {
  phase: "idle" | "asking" | "listening" | "thinking" | "replying" | "done"
  item: Item | null
  said: string
  reply: string
  verdict: Verdict | null
  asked: number
  right: number
}

/** Everything the tutor needs from the outside world, so the conversation itself can be tested without any models. */
export type TutorDeps = {
  /** Resolves when the words have been heard, or at once if `signal` aborts. */
  speak(text: string, signal: AbortSignal): Promise<void>
  /** Gets a phrase ready so that `speak` starts immediately. */
  prepare(text: string): void
  /** Resolves with what the learner said once they stop talking. `onPause` gets the words so far whenever they might have. */
  listen(signal: AbortSignal, onWords: (text: string) => void, onPause: (text: string) => void): Promise<string>
  /** Streams the model's reply, or null when no model is loaded. */
  judge: ((item: Item, history: Exchange[], said: string, signal: AbortSignal) => AsyncIterable<string>) | null
  next(seen: ReadonlySet<string>): Item | null
  rate(key: string, grade: Grade): void
}

export const sameWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()

const PRAISE = ["Yes.", "That's right.", "Exactly.", "Correct.", "Spot on."]
/** After this many turns on one card, the answer is given and the tutor moves on. */
const MAX_TURNS = 6

export class Tutor {
  state: TutorState = { phase: "idle", item: null, said: "", reply: "", verdict: null, asked: 0, right: 0 }
  private session = new AbortController()
  private step = new AbortController()
  private skipped = false
  private seen = new Set<string>()
  /** The model's reply to what the learner had said at their last pause. */
  private early: { said: string; reply: Early } | null = null

  constructor(private readonly deps: () => TutorDeps, private readonly onChange: (s: TutorState) => void) {}

  private set(patch: Partial<TutorState>) {
    this.state = { ...this.state, ...patch }
    this.onChange(this.state)
  }

  /** Stops the voice so the learner can answer now. */
  interrupt() { if (this.state.phase === "asking" || this.state.phase === "replying") this.step.abort() }
  skip() { this.skipped = true; this.step.abort() }
  stop() { this.session.abort(); this.step.abort(); this.set({ phase: "idle", item: null }) }

  private begin(): AbortSignal {
    this.step = new AbortController()
    return this.step.signal
  }

  async run(): Promise<void> {
    this.session.abort()
    this.step.abort()
    const session = (this.session = new AbortController()).signal
    this.seen = new Set()
    this.set({ phase: "asking", asked: 0, right: 0, item: null })
    for (;;) {
      const item = this.deps().next(this.seen)
      if (session.aborted) return
      if (!item) break
      this.seen.add(item.key)
      const upcoming = this.deps().next(this.seen)
      if (upcoming) this.deps().prepare(spokenQuestion(upcoming))
      this.skipped = false
      await this.card(item, session)
      if (session.aborted) return
    }
    this.set({ phase: "done", item: null })
  }

  private async card(item: Item, session: AbortSignal) {
    const { answer } = prompt(item)
    const history: Exchange[] = []
    this.set({ phase: "asking", item, said: "", reply: "", verdict: null })
    await this.deps().speak(spokenQuestion(item), this.begin())

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      if (session.aborted || this.skipped) return
      this.set({ phase: "listening", said: "" })
      this.early = null
      const said = (await this.deps().listen(this.begin(), said => this.set({ said }), said => this.think(item, answer, history, said))).trim()
      if (session.aborted || this.skipped || !said) this.dropEarly()
      if (session.aborted || this.skipped) return
      if (!said) continue

      this.set({ phase: "thinking", said, reply: "", verdict: null })
      const { verdict, reply } = await this.respond(item, answer, history, said)
      if (session.aborted) return
      // Skipping before a verdict says nothing about the learner.
      if (this.skipped && (verdict === "ask" || !reply)) return
      history.push({ said, reply })

      // A question back to the learner ("...and the other one?") deserves a chance to answer it.
      const followUp = verdict === "ask" || (verdict === "close" && /\?["”’)]*$/.test(reply) && turn === 0)
      if (followUp) continue
      this.grade(item, verdict, turn)
      return
    }
    // Hearing nothing over and over means listening is broken, which says nothing about the learner.
    if (!history.length) return this.stop()
    await this.deps().speak(speakable(`The answer is ${answer}. Let's move on.`), this.begin())
    if (!session.aborted) this.grade(item, "wrong", MAX_TURNS)
  }

  private grade(item: Item, verdict: Verdict, turn: number) {
    const right = verdict === "right"
    this.deps().rate(item.key, right ? (turn === 0 ? Rating.Good : Rating.Hard) : verdict === "close" ? Rating.Hard : Rating.Again)
    this.set({ asked: this.state.asked + 1, right: this.state.right + (right ? 1 : 0) })
  }

  private dropEarly() { this.early?.reply.drop(); this.early = null }

  /** Starts on a reply while the learner may still go on. If they do, it is dropped. */
  private think(item: Item, answer: string, history: Exchange[], said: string) {
    const { judge } = this.deps()
    const words = sameWords(said)
    if (!judge || !words || words === this.early?.said || quickGrade(answer, said, item.card.type === "multi")) return
    this.early?.reply.drop()
    this.early = { said: words, reply: new Early(signal => judge(item, history, said, signal)) }
  }

  private async respond(item: Item, answer: string, history: Exchange[], said: string): Promise<{ verdict: Verdict; reply: string }> {
    const signal = this.begin()
    const early = this.early
    this.early = null
    const ready = early?.said === sameWords(said) ? early.reply : null
    if (!ready) early?.reply.drop()
    if (quickGrade(answer, said, item.card.type === "multi")) { ready?.drop(); return this.say("right", PRAISE[this.state.asked % PRAISE.length]!, signal) }
    const { judge } = this.deps()
    if (!judge) return this.withoutModel(answer, said, signal)

    let output = "", spoken = 0, verdict: Verdict | null = null, reply = ""
    let voice = Promise.resolve()
    const read = (done: boolean) => {
      // Nothing may appear on screen after the session has ended or the card was skipped.
      if (signal.aborted && !verdict) return
      if (this.session.signal.aborted) return
      const r = readReply(output, done)
      if (!r) return
      // The small model sometimes grades a question as if it were an answer.
      verdict = r.verdict !== "right" && asked(said) ? "ask" : r.verdict
      reply = r.speech
      this.set({ phase: "replying", verdict, reply: reply.trim() })
      // Each sentence is spoken as soon as it is written, not when the whole reply is.
      const whole = sentences(reply, done)
      for (; spoken < whole.length; spoken++) {
        const s = speakable(whole[spoken]!)
        voice = voice.then(() => (signal.aborted ? undefined : this.deps().speak(s, signal)))
      }
    }
    try {
      for await (const chunk of ready ? ready.read(signal) : judge(item, history, said, signal)) {
        output += chunk
        read(false)
        if (signal.aborted) break
      }
    } catch (error) {
      if (!signal.aborted) {
        console.error("The tutor's reply failed", error)
        await voice
        return this.withoutModel(answer, said, signal)
      }
    }
    read(true)
    await voice
    return { verdict: verdict ?? "ask", reply: reply.trim() }
  }

  private withoutModel(answer: string, said: string, signal: AbortSignal) {
    const verdict = roughGrade(answer, said)
    const reply = {
      right: "Yes, that's right.",
      close: `Close. The full answer is ${answer}.`,
      wrong: gaveUp(said) ? `No problem. It's ${answer}.` : `Not quite. It's ${answer}.`,
      ask: "I need the language model loaded to talk that through. Have a guess, or skip it.",
    }[verdict]
    return this.say(verdict, reply, signal)
  }

  private async say(verdict: Verdict, reply: string, signal: AbortSignal) {
    this.set({ phase: "replying", verdict, reply })
    await this.deps().speak(speakable(reply), signal)
    return { verdict, reply }
  }
}
