import { deck, scope } from "../app/deck"
import { useStore } from "../lib/store"

/** Chooses between everything, one folder and one document. */
export function Scope() {
  const { folders, docs } = useStore(deck), chosen = useStore(scope)
  if (docs.length < 2) return null
  const known = [...folders, ...docs].some(x => x.id === chosen)
  return (
    <div className="crumbs">
      <select value={known ? chosen : ""} aria-label="What to practise" onChange={e => { scope.set(e.target.value); e.target.blur() }}>
        <option value="">Everything</option>
        {folders.flatMap(f => [
          <option key={f.id} value={f.id}>{f.name || "Untitled folder"}</option>,
          ...docs.filter(d => d.folder === f.id).map(d => <option key={d.id} value={d.id}>{`\u2003${d.name || "Untitled"}`}</option>),
        ])}
      </select>
    </div>
  )
}
