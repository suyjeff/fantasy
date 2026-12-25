import { lastName } from '@/shared/lib/names'
import { pronouns } from '@/shared/lib/pronoun'
import { BASE_AVAILABILITY, spanText, type ContextNote, type PlayerContext } from '@/engine/context'
import type { PlayerMap } from '@/data/types'
import { Reasons, cx, pct, type Reason } from '@/shared/ds'

const last = (name: string | undefined, id: string) => (name ? lastName(name) : id)

/** Weeks in words: "wk 15", "wks 15–17", "wks 14, 16". */
export const weekRange = (weeks: number[]) => {
  if (!weeks.length) return ''
  const sorted = [...weeks].sort((a, b) => a - b)
  const contiguous = sorted.every((w, i) => i === 0 || w === sorted[i - 1] + 1)
  if (sorted.length === 1) return `wk ${sorted[0]}`
  return contiguous ? `wks ${sorted[0]}–${sorted[sorted.length - 1]}` : `wks ${sorted.join(', ')}`
}

type Tone = 'warn' | 'bad' | 'good' | 'info'
const TONES: Record<Tone, string> = {
  warn: 'bg-ff-warn/15 text-ff-warn',
  bad: 'bg-ff-neg/10 text-ff-neg',
  good: 'bg-ff-pos/10 text-ff-pos',
  info: 'bg-ff-sunken text-ff-text2',
}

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

export const ContextNotes = ({ context, players, max = 4 }: { context?: PlayerContext; players: PlayerMap; max?: number }) => {
  if (!context?.notes.length) return null
  const notes = [...context.notes].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).slice(0, max)
  return (
    <span className="flex flex-wrap gap-1">
      {notes.map((n, i) => {
        const d = describeNote(n, players)
        return (
          <span key={i} title={d.title} className={cx('inline-block max-w-full cursor-help truncate whitespace-nowrap rounded-xs px-1.5 py-px text-10.5 font-medium leading-16', TONES[d.tone])}>
            {d.label}
          </span>
        )
      })}
    </span>
  )
}

/** How a game count compares with his usual, in words: "about twice", "about half". */
const times = (r: number) =>
  r >= 2.6 ? 'about three times' : r >= 1.8 ? 'about twice' : r >= 1.3 ? 'well above' : r > 1 ? 'above' : r <= 0.4 ? 'under half' : r <= 0.65 ? 'about half' : 'below'

/**
 * A note as an assessment, for an expanded row: what it means in a few words, then the one number that matters.
 * The chips above keep the raw figures; this says what to make of them.
 */
export const explainNote = (note: ContextNote, players: PlayerMap): { tone: Tone; label: string; text: string } => {
  const who = (ids: string[]) => ids.map((id) => last(players[id]?.name, id)).join(' and ')
  switch (note.kind) {
    case 'status':
      return {
        tone: 'warn',
        label: note.play >= 0.7 ? `${note.status}, likely plays` : note.play >= 0.35 ? `${note.status}, a real doubt` : `${note.status}, likely sits`,
        text: `${pct(note.play)} to play in wk ${note.week}`,
      }
    case 'history':
      return { tone: 'bad', label: 'Misses games', text: `Played ${note.played} of ${note.games} ${spanText(note.span)}` }
    case 'bump':
      return { tone: 'good', label: `More work with ${who(note.from)} out`, text: `About +${note.pts.toFixed(1)} pts a week while ${note.from.length > 1 ? 'they miss' : `${pronouns(players[note.from[0]]?.pos).he} misses`} games` }
    case 'temporary':
      return { tone: 'warn', label: 'A short-term role', text: `Featured while ${who(note.behind)} is out (${weekRange(note.weeks)}), smaller after` }
    case 'returns':
      return note.week ? { tone: 'bad', label: `Out until wk ${note.week}`, text: 'Nothing from him before then' } : { tone: 'bad', label: 'Out, no return date', text: 'Not projected to play again' }
    case 'usage': {
      const r = note.last / Math.max(1, note.prior)
      const up = note.last > note.prior
      const rb = note.carryover >= 0.33
      const label = up
        ? rb && note.last >= 16 && note.lastSnaps >= 0.6
          ? 'Featured back now'
          : note.lastSnaps >= 0.75
            ? 'Role growing'
            : 'A spike, likely to cool'
        : note.injury
          ? 'Fewer touches, maybe the injury'
          : 'Role shrinking'
      return { tone: up ? 'good' : 'warn', label, text: `${note.last} touches last game, ${times(r)} his usual` }
    }
    case 'playoffs':
      return {
        tone: note.vsNormal > 0 ? 'good' : 'warn',
        label: note.vsNormal > 0 ? 'Soft playoff schedule' : 'Tough playoff schedule',
        text: `${note.vsNormal > 0 ? '+' : '−'}${Math.abs(Math.round(note.vsNormal * 100))}% on a usual week, ${weekRange(note.weeks)}`,
      }
  }
}

/** Every note as an assessment with its tone, for an expanded row or a justification list. */
export const contextReasons = (context: PlayerContext | undefined, players: PlayerMap): Reason[] =>
  context
    ? [...context.notes]
        .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
        .map((n) => {
          const d = explainNote(n, players)
          return {
            label: d.label,
            text: d.text,
            tone: d.tone === 'bad' ? 'neg' : d.tone === 'good' ? 'pos' : d.tone === 'warn' ? 'warn' : 'neutral',
          } satisfies Reason
        })
    : []

/** A player table's expandable rows: his notes in full, for each who has any. */
export const contextExpand = (context: Record<string, PlayerContext>, players: PlayerMap) => ({
  canExpand: (r: { id: string }) => !!context[r.id]?.notes.length,
  expand: (r: { id: string }) => <Reasons items={contextReasons(context[r.id], players)} />,
})

/** Opponents in the fantasy playoff weeks, the schedule people actually trade for. */
export const PlayoffSchedule = ({ context, weeks }: { context?: PlayerContext; weeks: number[] }) => {
  if (!context || !weeks.length) return null
  const games = weeks.map((w) => context.schedule.find((s) => s.week === w))
  if (games.every((g) => !g)) return null
  return (
    <span className="num whitespace-nowrap text-xs">
      {games.map((g, i) => (
        <span key={weeks[i]} className={g && !g.opp ? 'text-ff-neg' : ''}>
          {i > 0 && <span className="text-ff-line2"> · </span>}
          {g ? (g.opp ?? 'BYE') : '–'}
        </span>
      ))}
    </span>
  )
}
