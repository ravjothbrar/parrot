import { prompt, type Item } from "./cards"
import { asked, gaveUp, quickGrade, readReply, roughGrade, type Verdict } from "./grade"
import { Rating, type Grade } from "./schedule"

/** What your words were worth: a grade to confirm, and why. */
export type Mark = { grade: Grade; title: string; note: string }

const GRADE: Record<Exclude<Verdict, "ask">, [Grade, string]> = { right: [Rating.Good, "Right."], close: [Rating.Hard, "Close."], wrong: [Rating.Again, "Not quite."] }
const marked = (verdict: Exclude<Verdict, "ask">, note = ""): Mark => ({ grade: GRADE[verdict][0], title: GRADE[verdict][1], note })

/** The mark for answers that need no model: plainly right, or given up. */
export function plainMark(item: Item, said: string): Mark | null {
  const { answer } = prompt(item)
  return quickGrade(answer, said, item.card.type === "multi") ? marked("right") : gaveUp(said) ? marked("wrong") : null
}

/** Compares what was said with the card. `reply` is the model's judgement, or null to go by key words alone. */
export async function mark(item: Item, said: string, reply: AsyncIterable<string> | null): Promise<Mark> {
  const plain = plainMark(item, said)
  if (plain) return plain
  let output = ""
  if (reply) try { for await (const chunk of reply) output += chunk } catch (e) { console.error("Marking failed", e); output = "" }
  const read = output && readReply(output, true)
  if (read && read.verdict !== "ask") return marked(read.verdict, read.speech)
  // A question is no answer, and a reply without a verdict is no judgement.
  const rough = asked(said) ? "wrong" : roughGrade(prompt(item).answer, said)
  return marked(rough === "ask" ? "wrong" : rough)
}
