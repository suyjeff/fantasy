import type { PlayerContext } from '@/engine/context'
import { type Tone, sortedNotes, describeNote, contextReasons } from '@/engine/contextNotes'
import type { PlayerMap } from '@/data/types'
import { Reasons, cx } from '@/shared/ds'

const TONES: Record<Tone, string> = {
  warn: 'bg-ff-warn/15 text-ff-warn',
  bad: 'bg-ff-neg/10 text-ff-neg',
  good: 'bg-ff-pos/10 text-ff-pos',
  info: 'bg-ff-sunken text-ff-text2',
}

export const ContextNotes = ({ context, players, max = 4 }: { context?: PlayerContext; players: PlayerMap; max?: number }) => {
  if (!context?.notes.length) return null
  const notes = sortedNotes(context).slice(0, max)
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
