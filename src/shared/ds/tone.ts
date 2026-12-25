export type Tone = 'neutral' | 'pos' | 'neg' | 'warn' | 'accent'
/** A change's tone: a gain, a loss, or neither within `edge`. */
export const toneOf = (v: number, edge = 0.25) => (v > edge ? 'pos' : v < -edge ? 'neg' : 'neutral')
/** Text colour per tone, for figures; a chip adds a hairline and a wash of the same colour. */
export const TONE_TEXT: Record<Tone | 'muted', string> = {
  neutral: 'text-ff-text',
  pos: 'text-ff-pos',
  neg: 'text-ff-neg',
  warn: 'text-ff-warn',
  accent: 'text-ff-accent',
  muted: 'text-ff-muted',
}
export const TONE_CHIP: Record<Tone, string> = {
  neutral: 'border-ff-line bg-ff-sunken text-ff-text2',
  pos: 'border-ff-pos/25 bg-ff-pos/8 text-ff-pos',
  neg: 'border-ff-neg/25 bg-ff-neg/8 text-ff-neg',
  warn: 'border-ff-warn/30 bg-ff-warn/10 text-ff-warn',
  accent: 'border-ff-accent/25 bg-ff-accent/8 text-ff-accent',
}

export const TONE: Record<Tone, string> = {
  neutral: 'bg-ff-sunken text-ff-text2',
  pos: 'bg-ff-pos/10 text-ff-pos',
  neg: 'bg-ff-neg/10 text-ff-neg',
  warn: 'bg-ff-warn/15 text-ff-warn',
  accent: 'bg-ff-accent/10 text-ff-accent',
}
