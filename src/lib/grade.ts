import { soundsLike } from "./sounds"

/**
 * Checks a spoken answer without a language model. An answer that plainly matches is confirmed at once, which is what
 * makes the tutor feel immediate; anything less certain is left to the model, or to `roughGrade` when there is none.
 */
export type Verdict = "right" | "close" | "wrong" | "ask"

const FILLER = new Set("a an the um uh er erm hmm mm like so well okay ok oh i think it's its it is that's that this would be was were are of to in on and or by for with my maybe probably yeah yes answer".split(" "))
const NUMBERS = "zero one two three four five six seven eight nine ten eleven twelve".split(" ")
const NOT = /\b(not|no|never|isn't|aren't|don't|doesn't|without|opposite)\b/i

export function keywords(s: string): string[] {
  const all = s.toLowerCase().replace(/’/g, "'").replace(/(\d),(?=\d{3})/g, "$1").split(/[^\p{L}\p{N}']+/u).filter(Boolean)
    .map(w => (NUMBERS.includes(w) ? String(NUMBERS.indexOf(w)) : w))
    .map(w => (w.length > 4 ? w.replace(/(?<=ss|x|ch|sh)es$|(?<!s)s$/, "") : w))
  // A last single letter is a name ("vitamin A"), and an answer made only of small words ("yes") is still an answer.
  const kept = all.filter((w, i) => !FILLER.has(w) || (w === "a" && i > 0 && i === all.length - 1))
  return kept.length ? kept : all
}

/** The share of the answer's key words that were said. */
function covered(expected: string, said: string): number {
  const want = new Set(keywords(expected)), got = new Set(keywords(said))
  return want.size ? [...want].filter(w => got.has(w)).length / want.size : 0
}

export const gaveUp = (said: string) =>
  /\b(don'?t know|no idea|no clue|not sure|can'?t remember|forg[eo]t|give up|pass|skip)\b/i.test(said.replace(/’/g, "'")) && keywords(said).length <= 7

const LEAD_IN = String.raw`^\W*(?:(?:um|uh|wait|okay|ok|so|sorry|but|and|hang on|hold on)\W+)*`
const QUESTION = new RegExp(LEAD_IN + String.raw`(?:(?:what|why|how|who|where|when|which)(?:'s|'re)?\s+(?:is|are|was|were|does|do|did|would|should|can|come|about)\b|what's|who's|can (?:you|i)|could (?:you|i)|give me|tell me|explain|repeat|say that|i need a hint|hint)\b`, "i")
/** A question to the tutor. "How plants turn light into energy" is an answer; "how does that work" is not. */
export const asked = (said: string) => /\?\s*$/.test(said) || QUESTION.test(said.replace(/’/g, "'"))

/**
 * Certain enough to skip the model: the same key words in the same order, and nothing else. "From low to high" is not
 * "from high to low", and "sodium or potassium" is not "sodium". Only the items of a list may come in any order.
 */
export function quickGrade(expected: string, said: string, anyOrder = false): "right" | null {
  if (asked(said) || NOT.test(said) !== NOT.test(expected)) return null
  const [want, got] = [expected, said].map(s => (anyOrder ? keywords(s).sort() : keywords(s)).join(" "))
  return want && want === got ? "right" : null
}

export function roughGrade(expected: string, said: string): Verdict {
  if (asked(said)) return "ask"
  if (gaveUp(said)) return "wrong"
  if (NOT.test(said) !== NOT.test(expected)) return "wrong"
  const share = covered(expected, said)
  return share >= 0.75 ? "right" : share >= 0.3 || soundsLike(expected, said) ? "close" : "wrong"
}

/** Splits the tutor's reply into its leading verdict and the words to say. Null until the first word is complete. */
export function readReply(output: string, done: boolean): { verdict: Verdict; speech: string } | null {
  const m = output.trimStart().match(/^\W*(RIGHT|CLOSE|WRONG|ASK)\b[\s:.,!*-]*(.*)$/is)
  if (m && (done || m[2] || output.length > 8)) {
    // Now and then the verdict is said twice: "RIGHT RIGHT, hedonism."
    const speech = m[2]!.replace(/^(?:RIGHT|CLOSE|WRONG|ASK)\b[\s:.,!*-]*(.?)/, (_, first: string) => first.toUpperCase())
    return { verdict: m[1]!.toLowerCase() as Verdict, speech: done ? speech.trim() : speech }
  }
  // No verdict at all: treat it as conversation so nothing is graded on a guess.
  return done || output.length > 12 ? { verdict: "ask", speech: output.trim() } : null
}

/**
 * Whole sentences, ready to be spoken. While text is still arriving, a full stop only counts once a space follows it:
 * "7." may be about to become "7.4".
 */
export function sentences(text: string, done: boolean): string[] {
  const whole = text.match(/\S[^]*?[.!?]+["'”’)]*(?=\s)/g) ?? []
  const rest = text.slice(whole.length ? text.lastIndexOf(whole.at(-1)!) + whole.at(-1)!.length : 0).trim()
  return done && rest ? [...whole, rest] : whole
}
