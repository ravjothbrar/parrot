import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { addDoc, addFolder, addSample, deck, quickDoc, removeDoc, removeFolder, renameFolder, type Doc, type Folder } from "../app/deck"
import { startDictation } from "../app/dictate"
import { chooseDirectory, chooseFiles, importFiles, restoreBackup, saveBackup } from "../app/files"
import { useKeys } from "../app/keys"
import { items } from "../lib/cards"
import { dueAt } from "../lib/schedule"
import { search } from "../lib/search"
import { useStore } from "../lib/store"
import { CardView } from "./CardView"
import { Rows } from "./Document"

const open = (doc: string) => { location.hash = `cards/${doc}` }
function talk() {
  const doc = quickDoc()
  void startDictation(doc)
  open(doc)
}

/** Every folder, with its documents hanging off it. */
export function Library() {
  const { folders, docs, cards } = useStore(deck)
  const [fresh, setFresh] = useState("")
  const [query, setQuery] = useState("")
  const [news, setNews] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  useKeys(key => (key === " " ? talk() : key === "/" && box.current ? box.current.focus() : false))
  const bringIn = async (files: Promise<File[]>, folder?: string) => {
    const chosen = await files
    if (chosen.length) setNews(await importFiles(chosen, folder).catch(() => "Those files could not be read."))
  }
  return (
    <>
      <p className="transcript empty">Think out loud. Get flashcards.</p>
      <div className="controls">
        <button className="primary" onClick={talk}>Start talking</button>
        <span className="keys">or press space</span>
      </div>
      {cards.length > 0 && (
        <div className="compose search">
          <input ref={box} type="search" value={query} placeholder="Search your cards" aria-label="Search your cards" onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Escape") { setQuery(""); e.currentTarget.blur() } }} />
        </div>
      )}
      {query.trim() ? <Results query={query} /> : <>
      <section aria-labelledby="folders">
        <h2><span id="folders">Folders</span><span className="side"><button onClick={() => void bringIn(chooseDirectory())}>Import a folder</button><button onClick={() => setFresh(addFolder())}>New folder</button></span></h2>
        {folders.length === 0
          ? <p className="quiet rowless">Folders hold documents, and documents hold your cards. <button onClick={() => open(addSample())}>Add a sample</button></p>
          : <Rows>{folders.map(f => <FolderRow key={f.id} folder={f} docs={docs.filter(d => d.folder === f.id)} fresh={fresh === f.id} bringIn={bringIn} />)}</Rows>}
      </section>
      <p className="quiet keepsafe">
        {cards.length > 0 && <button onClick={saveBackup}>Back up</button>}
        <button onClick={() => void restoreBackup().then(said => said && setNews(said), () => setNews("That file could not be read."))}>Restore a backup</button>
      </p>
      <p className="quiet" role="status">{news}</p>
      </>}
    </>
  )
}

/** At most this many, since nobody reads further than that. */
const MOST = 50
function Results({ query }: { query: string }) {
  const { cards, docs } = useStore(deck), wanted = useDeferredValue(query)
  const found = useMemo(() => search(cards, wanted), [cards, wanted])
  return (
    <section aria-labelledby="results">
      <h2><span id="results" role="status">{found.length === 0 ? "Nothing found" : `${found.length} found${found.length > MOST ? `, showing ${MOST}` : ""}`}</span></h2>
      <Rows label="Found">
        {found.slice(0, MOST).map(c => (
          <li key={c.id}>
            <div className="body"><CardView body={c} /></div>
            <div className="side quiet"><a href={`#cards/${c.doc}/${c.id}`}>{docs.find(d => d.id === c.doc)?.name || "Untitled"}</a></div>
          </li>
        ))}
      </Rows>
    </section>
  )
}

function FolderRow({ folder: f, docs, fresh, bringIn }: { folder: Folder; docs: Doc[]; fresh: boolean; bringIn: (files: Promise<File[]>, folder: string) => Promise<void> }) {
  const name = useRef<HTMLInputElement>(null)
  useEffect(() => { if (fresh) name.current!.focus() }, [fresh])
  return (
    <li className="folder">
      <input ref={name} value={f.name} placeholder="Untitled folder" aria-label="Folder name" onChange={e => renameFolder(f.id, e.target.value)}
        onKeyDown={e => { if ((e.key === "Enter" && !e.nativeEvent.isComposing) || e.key === "Escape") e.currentTarget.blur() }} />
      <div className="side">
        <span className="actions"><button onClick={() => removeFolder(f.id)}>Delete</button><button onClick={() => void bringIn(chooseFiles(), f.id)}>Import files</button></span>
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
