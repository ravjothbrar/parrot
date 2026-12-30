import { useEffect, useRef, useState } from "react"
import { addDoc, addFolder, addSample, deck, quickDoc, removeDoc, removeFolder, renameFolder, type Doc, type Folder } from "../app/deck"
import { startDictation } from "../app/dictate"
import { useKeys } from "../app/keys"
import { items } from "../lib/cards"
import { dueAt } from "../lib/schedule"
import { useStore } from "../lib/store"
import { Rows } from "./Document"

const open = (doc: string) => { location.hash = `cards/${doc}` }
function talk() {
  const doc = quickDoc()
  void startDictation(doc)
  open(doc)
}

/** Every folder, with its documents hanging off it. */
export function Library() {
  const { folders, docs } = useStore(deck)
  const [fresh, setFresh] = useState("")
  useKeys(key => (key === " " ? talk() : false))
  return (
    <>
      <p className="transcript empty">Think out loud. Get flashcards.</p>
      <div className="controls">
        <button className="primary" onClick={talk}>Start talking</button>
        <span className="keys">or press space</span>
      </div>
      <section aria-labelledby="folders">
        <h2><span id="folders">Folders</span><button onClick={() => setFresh(addFolder())}>New folder</button></h2>
        {folders.length === 0
          ? <p className="quiet rowless">Folders hold documents, and documents hold your cards. <button onClick={() => open(addSample())}>Add a sample</button></p>
          : <Rows>{folders.map(f => <FolderRow key={f.id} folder={f} docs={docs.filter(d => d.folder === f.id)} fresh={fresh === f.id} />)}</Rows>}
      </section>
    </>
  )
}

function FolderRow({ folder: f, docs, fresh }: { folder: Folder; docs: Doc[]; fresh: boolean }) {
  const name = useRef<HTMLInputElement>(null)
  useEffect(() => { if (fresh) name.current!.focus() }, [fresh])
  return (
    <li className="folder">
      <input ref={name} value={f.name} placeholder="Untitled folder" aria-label="Folder name" onChange={e => renameFolder(f.id, e.target.value)}
        onKeyDown={e => { if ((e.key === "Enter" && !e.nativeEvent.isComposing) || e.key === "Escape") e.currentTarget.blur() }} />
      <div className="side">
        <span className="actions"><button onClick={() => removeFolder(f.id)}>Delete</button></span>
        <button onClick={() => open(addDoc(f.id))}>New document</button>
      </div>
      {docs.length > 0 && <ul className="branch">{docs.map(d => <DocRow key={d.id} doc={d} />)}</ul>}
    </li>
  )
}

function DocRow({ doc }: { doc: Doc }) {
  const { cards, pending, passages, reviews } = useStore(deck)
  const mine = cards.filter(c => c.doc === doc.id)
  const due = mine.flatMap(items).filter(i => (dueAt(reviews, i.key) ?? Infinity) <= Date.now()).length
  const suggested = pending.filter(p => p.doc === doc.id && "body" in p).length
  const waiting = passages.some(p => p.doc === doc.id)
  const state = [suggested && `${suggested} suggested`, waiting && "notes waiting", due && `${due} due`, `${mine.length} ${mine.length === 1 ? "card" : "cards"}`]
  return (
    <li>
      <a href={`#cards/${doc.id}`}>{doc.name || "Untitled"}</a>
      <div className="side">
        <span className="rest">{state.filter(Boolean).join(", ")}</span>
        <span className="actions"><button onClick={() => removeDoc(doc.id)}>Delete</button></span>
      </div>
    </li>
  )
}
