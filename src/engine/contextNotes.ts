// A player's context (injuries, missed games, a role on the move) in words: the short labels on a row, and what to make
// of each in an open one.

import type { PlayerMap } from '@/data/types'
import type { Reason } from '@/shared/ds'
import { pct } from '@/shared/lib/format'
import { lastName } from '@/shared/lib/names'
import { pronouns } from '@/shared/lib/pronoun'
import { BASE_AVAILABILITY, spanText, type ContextNote, type PlayerContext } from './context'

const last = (name: string | undefined, id: string) => (name ? lastName(name) : id)

/** Weeks in words: "wk 15", "wks 15–17", "wks 14, 16". */
export const weekRange = (weeks: number[]) => {
  if (!weeks.length) return ''
  const sorted = [...weeks].sort((a, b) => a - b)
  const contiguous = sorted.every((w, i) => i === 0 || w === sorted[i - 1] + 1)
  if (sorted.length === 1) return `wk ${sorted[0]}`
  return contiguous ? `wks ${sorted[0]}–${sorted[sorted.length - 1]}` : `wks ${sorted.join(', ')}`
}

/** Weeks in a sentence, each run joined: "week 5", "weeks 15–17", "weeks 5–8 and 12–17". */
export const weekRuns = (weeks: number[]) => {
  const runs: [number, number][] = []
  for (const w of [...weeks].sort((a, b) => a - b)) {
    const run = runs[runs.length - 1]
    if (run && w <= run[1] + 1) run[1] = w
    else runs.push([w, w])
  }
  const parts = runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`))
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join('')
  return `${weeks.length === 1 ? 'week' : 'weeks'} ${list}`
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export type Tone = 'warn' | 'bad' | 'good' | 'info'

/** One note as a short label and the sentence behind it. */
export const describeNote = (note: ContextNote, players: PlayerMap): { tone: Tone; label: string; title: string } => {
  switch (note.kind) {
    case 'status':
      return {
        tone: 'warn',
        label: `${pct(note.play)} to play`,
        title: `Listed ${note.status} for week ${note.week}. We count him ${pct(note.play)} likely to play; teammates get the rest.`,
      }
    case 'history':
      return {
        tone: 'bad',
        label: `played ${note.played} of ${note.games}`,
        title: `Played ${note.played} of ${note.games} ${spanText(note.span)}. We expect him in ${pct(note.rate)} of games ahead; an avg starter plays ${Math.round(BASE_AVAILABILITY * 100)}%.`,
      }
    case 'bump': {
      const who = note.from.map((id) => last(players[id]?.name, id)).join(', ')
      return {
        tone: 'good',
        label: `+${note.pts.toFixed(1)} covering ${who}`,
        title: `About +${note.pts.toFixed(1)} pts a week from the games ${who} should miss.`,
      }
    }
    case 'temporary': {
      const who = note.behind.map((id) => last(players[id]?.name, id)).join(', ')
      return {
        tone: 'warn',
        label: `bigger role ${weekRange(note.weeks)} only`,
        title: `${note.during.toFixed(1)} a week while ${who} is out (${weekRange(note.weeks)}), about ${note.after.toFixed(1)} after. A window to sell high.`,
      }
    }
    case 'returns':
      return note.week
        ? { tone: 'bad', label: `out until wk ${note.week}`, title: `Back in week ${note.week}.` }
        : { tone: 'bad', label: 'out, no return date', title: 'Not projected to play in any week ahead.' }
    case 'usage': {
      const up = note.last > note.prior
      return {
        tone: up ? 'good' : 'warn',
        label: `touches ${Math.round(note.prior)}→${note.last}`,
        title: `Carries and targets: ${note.prior.toFixed(1)} a game before, ${note.last} last game, on ${pct(note.lastSnaps)} of snaps.${!up && note.injury ? ` Listed ${note.injury}, so it may be the injury, not a new role.` : ''}`,
      }
    }
    case 'playoffs':
      return {
        tone: note.vsNormal > 0 ? 'good' : 'warn',
        label: `playoffs ${note.vsNormal > 0 ? '+' : ''}${Math.round(note.vsNormal * 100)}%`,
        title: `Projected ${Math.abs(Math.round(note.vsNormal * 100))}% ${note.vsNormal > 0 ? 'above' : 'below'} a usual week in the fantasy playoffs (${weekRange(note.weeks)}).`,
      }
  }
}

const ORDER: ContextNote['kind'][] = ['returns', 'status', 'temporary', 'history', 'bump', 'usage', 'playoffs']

/** The notes that matter most first. */
export const sortedNotes = (context: PlayerContext) => [...context.notes].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))

const SPIKE = 'A spike, likely to cool'

/** How a game count compares with his usual, in words: "about twice", "about half". */
const times = (r: number) =>
  r >= 2.6 ? 'about three times' : r >= 1.8 ? 'about twice' : r >= 1.3 ? 'well above' : r > 1 ? 'above' : r <= 0.4 ? 'under half' : r <= 0.65 ? 'about half' : 'below'

/**
 * A note as an assessment, for an expanded row: what it means in a few words, then the one number that matters (`text`,
 * empty when the label says it all).
 * The chips above keep the raw figures; this says what to make of them.
 */
const explainNote = (note: ContextNote, players: PlayerMap): { tone: Tone; label: string; text: string } => {
  const who = (ids: string[]) => ids.map((id) => last(players[id]?.name, id)).join(' and ')
  switch (note.kind) {
    case 'status':
      return {
        tone: 'warn',
        label: note.status === 'Out' && note.play >= 0.35 ? 'Listed out' : note.play >= 0.7 ? `${note.status}, likely plays` : note.play >= 0.35 ? `${note.status}, might not play` : `${note.status}, likely sits`,
        text: `${pct(note.play)} to play in week ${note.week}`,
      }
    case 'history':
      return { tone: 'bad', label: `Missed ${note.games - note.played} of ${note.games} games`, text: capital(spanText(note.span)) }
    case 'bump':
      return { tone: 'good', label: `More work with ${who(note.from)} out`, text: `About ${note.pts.toFixed(1)} more points a week while ${note.from.length > 1 ? 'they are' : `${pronouns(players[note.from[0]]?.pos).he} is`} out` }
    case 'temporary':
      return { tone: 'warn', label: 'A short-term role', text: `Featured while ${who(note.behind)} ${note.behind.length > 1 ? 'are' : 'is'} out (${weekRuns(note.weeks)}), smaller after` }
    case 'returns':
      return note.week ? { tone: 'bad', label: `Out until week ${note.week}`, text: '' } : { tone: 'bad', label: 'Out, no return date', text: 'Not projected in the weeks ahead' }
    case 'usage': {
      const r = note.last / Math.max(1, note.prior)
      const up = note.last > note.prior
      const rb = note.carryover >= 0.33
      const label = up
        ? rb && note.last >= 16 && note.lastSnaps >= 0.6
          ? 'Lead running back now'
          : note.lastSnaps >= 0.75
            ? 'Role growing'
            : SPIKE
        : note.injury
          ? 'Smaller role, maybe the injury'
          : 'Role shrinking'
      // One big game says little about the weeks to come.
      return { tone: up && label !== SPIKE ? 'good' : 'warn', label, text: `${note.last} carries and targets last game, ${times(r)} his usual` }
    }
    case 'playoffs':
      return {
        tone: note.vsNormal > 0 ? 'good' : 'warn',
        label: note.vsNormal > 0 ? 'Easy playoff schedule' : 'Tough playoff schedule',
        text: `${Math.abs(Math.round(note.vsNormal * 100))}% ${note.vsNormal > 0 ? 'more' : 'fewer'} points than usual in ${weekRuns(note.weeks)}`,
      }
  }
}

/** Every note as an assessment with its tone, for an expanded row or a justification list. */
export const contextReasons = (context: PlayerContext | undefined, players: PlayerMap): Reason[] =>
  context
    ? sortedNotes(context)
        .map((n) => {
          const d = explainNote(n, players)
          return {
            label: d.label,
            text: d.text,
            tone: d.tone === 'bad' ? 'neg' : d.tone === 'good' ? 'pos' : d.tone === 'warn' ? 'warn' : 'neutral',
          } satisfies Reason
        })
    : []
