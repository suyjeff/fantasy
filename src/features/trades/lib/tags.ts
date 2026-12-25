import type { TradeIdea } from '@/engine/trades'

/**
 * The tag a few suggestions carry, one each: the most points for you and the most even deal of the whole search, and
 * the likeliest yes of those `shown` (on screen, as they first read).
 */
export const tradeTags = (ideas: TradeIdea[], shown: TradeIdea[], chance: (i: TradeIdea) => number) => {
  const out = new Map<TradeIdea, string>()
  const tag = (xs: TradeIdea[], by: (a: TradeIdea, b: TradeIdea) => number, text: string) => {
    const top = [...xs].sort(by)[0]
    if (top && !out.has(top)) out.set(top, text)
  }
  tag(ideas, (a, b) => b.myGain - a.myGain, 'Best for you')
  // Between two as likely, the better for you, so the tag stays put when the sort changes.
  tag(shown, (a, b) => chance(b) - chance(a) || b.myGain - a.myGain, 'Easiest sell')
  tag(ideas, (a, b) => b.mutual - a.mutual, 'Most even')
  return out
}
