import { useState } from "react"
import { ears } from "../ai/ears"
import { gemma, loadGemma, MODEL_GB } from "../ai/gemma"
import { addSample, deck, scope, scoped } from "../app/deck"
import { useKeys } from "../app/keys"
import { answerByTyping, interruptTutor, skipCard, startTutor, stopTutor, tutoring } from "../app/tutoring"
import { useStore } from "../lib/store"
import { Face } from "./Practise"
import { Scope } from "./Scope"

export function Tutor() {
  const d = useStore(deck), cards = scoped(d, useStore(scope)), t = useStore(tutoring), g = useStore(gemma), e = useStore(ears)
  const running = t.phase !== "idle" && t.phase !== "done"
  useKeys(key => {
    if (key === "Escape" && (running || t.starting)) return stopTutor()
    if (key !== " " || !cards.length) return false
    return running ? interruptTutor() : t.starting ? stopTutor() : void startTutor()
  })

  if (!d.cards.length) return <p className="quiet lead">The tutor asks about your own cards. <a href="#cards">Make some</a> or <button onClick={addSample}>add a sample deck</button>.</p>

  if (!running) {
    return (
      <>
        <Scope />
        <p className="question">{!cards.length ? "No cards here yet." : t.phase === "done" ? (t.asked ? `${t.right} of ${t.asked} right.` : "That's every card.") : "Get quizzed out loud."}</p>
        <p className="quiet">{t.phase === "done" ? t.asked ? "Your answers have updated when each card comes back." : "Nothing was graded." : g.status === "ready" ? "Answer in your own words. Ask for a hint, or why something is true." : "Without the language model, answers are only checked for key words."}</p>
        <div className="controls">
          <button className="primary" disabled={!cards.length} onClick={() => (t.starting ? stopTutor() : void startTutor())}>{t.starting ? "Cancel" : t.phase === "done" ? "Go again" : "Start"}</button>
          <span className={t.starting ? undefined : "keys"}>{t.starting ? (e.status === "loading" ? `Loading speech recognition, ${Math.round(e.progress * 100)}%` : "Waiting for the microphone") : "or press space"}</span>
        </div>
        {t.error && <p className="error" role="alert">{t.error}</p>}
        {(g.status === "absent" || g.status === "failed") && <p className="quiet">{g.status === "failed" ? <>{g.reason} <button onClick={loadGemma}>Try again</button></> : <>For real conversation, <button onClick={loadGemma}>download it once, {MODEL_GB} GB</button>.</>}</p>}
      </>
    )
  }

  const status = { asking: "Asking", listening: t.muted ? "Type your answer" : "Listening", thinking: "Thinking", replying: "" }[t.phase as "asking"]
  const revealed = (t.verdict === "right" || t.verdict === "wrong") && t.phase === "replying"
  return (
    <div className="review">
      {t.item && <Face item={t.item} shown={revealed ? Infinity : 0} />}
      <div className="talk">
        {t.said && <p className="said">{t.said}</p>}
        {t.reply && (t.phase === "replying" || t.phase === "listening") && <p className="reply">{t.reply}</p>}
        {status && !(t.phase === "listening" && t.said) && <p className={t.phase === "listening" || t.phase === "thinking" ? "quiet pulse" : "quiet"}>{status}</p>}
      </div>
      <Answer />
      {t.error && <p className="error" role="alert">{t.error}</p>}
      <div className="controls">
        <button onClick={skipCard}>Skip</button>
        <button onClick={stopTutor}>End</button>
        {(t.phase === "asking" || t.phase === "replying") && <button onClick={interruptTutor}>Interrupt</button>}
        {t.asked > 0 && <span>{t.right} of {t.asked} right</span>}
      </div>
    </div>
  )
}

function Answer() {
  const [text, setText] = useState("")
  return (
    <form className="compose" onSubmit={e => { e.preventDefault(); if (text.trim() && answerByTyping(text.trim())) setText("") }}>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Or type your answer" aria-label="Type your answer" onKeyDown={e => { if (e.key === "Escape") stopTutor() }} />
    </form>
  )
}
