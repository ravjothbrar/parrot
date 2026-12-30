import { loadEars } from "../ai/ears"
import { prepareSpeech } from "../ai/voice"

/**
 * Gets the two small models ready once the page has settled, so that the first word you say, and the first the tutor
 * says, don't wait for a download. Skipped when the browser asks sites to save data.
 */
export function loadAhead() {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (connection?.saveData) return
  const start = () => setTimeout(() => {
    loadEars({ ahead: true }).catch(() => {})
    prepareSpeech("Ready.")
  }, 500)
  if (document.readyState === "complete") start()
  else addEventListener("load", start, { once: true })
}
