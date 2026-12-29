/** What didn't load, as the app says it: what it means for what is on screen, and not how it was worked out. The website says the
 *  same at length (src/data/loadLeague.ts, espn.ts). Null is left out, since nobody could do anything with it. */
const SAID: [RegExp, string | ((...m: string[]) => string) | null][] = [
  [/^Sleeper’s stats didn’t load/, 'Player stats didn’t load. Free agent values are rough.'],
  [/^Player stats are missing for (.+? weeks?)\./, (_, weeks) => `Player stats are missing for ${weeks}.`],
  [/^Last year’s stats didn’t load/, 'Last year’s stats didn’t load. Some players have no value yet.'],
  [/^No scoring data available yet/, 'Player values appear after week 1.'],
  [/^Season not started/, 'Player values are from last season until week 1.'],
  [/^Injury history unavailable/, 'Injury history didn’t load. Chances to play are rough.'],
  [/^Projections unavailable/, 'Projections didn’t load. Trade values use past results.'],
  [/^This ESPN league scores by categories/, 'This league scores by categories. It’s shown here as points.'],
  [/^ESPN lineup slots with no counterpart here are left out: (.+)$/, (_, slots) => `Some lineup slots aren’t supported: ${slots}`],
  [/^(\d+) ESPN scoring rules? ha(?:s|ve) no match/, (_, n) => `${n} scoring ${n === '1' ? 'rule isn’t' : 'rules aren’t'} in projections.`],
  [/^ESPN’s .+ has no separate Sleeper stat/, null],
  [/^ESPN stat \S+ scores /, null],
]
export const warningsOf = (all: string[]): string[] =>
  all.flatMap((text) => {
    const found = SAID.find(([is]) => is.test(text))
    if (!found) return [text]
    const [is, say] = found
    return say == null ? [] : [typeof say === 'string' ? say : say(...(text.match(is) as string[]))]
  })
