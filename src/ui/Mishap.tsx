import { Component, type ReactNode } from "react"

/** Shown instead of a blank page if the interface itself fails. The deck is in storage and unaffected. */
export class Mishap extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="mishap">
        <p>Something broke on this page. Your cards are saved.</p>
        <button className="primary" onClick={() => location.reload()}>Reload</button>
      </main>
    )
  }
}
