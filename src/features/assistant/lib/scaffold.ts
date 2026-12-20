// The app's own label on a verdict, as a model sometimes copies it onto an answer's first line. Shared by the answer's
// rendering (src/features/assistant/text.ts) and the answer check (validate.ts), so both read the same first line.

/**
 * The app's label on a verdict ("Call for Waiver Wolves (you): start Smith", "Verdict: decline"): it is the app's note
 * to the model, never the manager's words. Only at the very start, so a later "Verdict:" line is still a labelled line,
 * and "Call it a coin flip: …" is left alone.
 */
export const SCAFFOLD = /^\s*(?:call(?: for [^:\n]{1,80})?|verdict|bottom line|answer)\s*:\s*/i

/** The answer without that label, its first word capitalised as the start of the sentence it now is. */
export const unlabel = (text: string) => {
  const m = SCAFFOLD.exec(text)
  if (!m) return text
  const rest = text.slice(m[0].length)
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}
