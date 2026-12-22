import type { PlayerContext } from '@/engine/context'
import { cx } from '@/shared/ds'

const PER_ROW = 7

/** A player's opponents ahead, a cell a week, seven weeks a row at most two deep; the fantasy playoffs in the accent. */
const ScheduleStrip = ({ schedule }: { schedule: PlayerContext['schedule'] }) => {
  const weeks = schedule.slice(0, PER_ROW * 2)
  // Fewer than a row left: as many columns as weeks. A short second row is padded. Either way no empty cell shows the hairline fill.
  const pad = weeks.length > PER_ROW ? (PER_ROW - (weeks.length % PER_ROW)) % PER_ROW : 0
  return (
    <div className="grid gap-px border border-ff-line bg-ff-line" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(PER_ROW, weeks.length))}, minmax(0, 1fr))` }}>
      {weeks.map((s) => (
        <span
          key={s.week}
          className={cx('bg-ff-panel py-1 text-center font-mono text-10 leading-tight', s.playoff ? 'text-ff-accent' : s.opp ? 'text-ff-text2' : 'text-ff-muted')}
          title={s.playoff ? `Week ${s.week}, fantasy playoffs` : `Week ${s.week}`}
        >
          <span className="block text-8.5 text-ff-muted">{s.week}</span>
          {s.opp ?? 'BYE'}
        </span>
      ))}
      {Array.from({ length: pad }, (_, i) => (
        <span key={`pad-${i}`} aria-hidden className="bg-ff-panel" />
      ))}
    </div>
  )
}

export default ScheduleStrip
