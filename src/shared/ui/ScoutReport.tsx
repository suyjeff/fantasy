import React, { useMemo } from 'react'
import { scoutTeam, type ScoutFact, type Scouting } from '@/engine/scout'
import { Callout, Panel, cx, fmtSigned } from '@/shared/ds'
import { useFantasy } from '@/shared/store/fantasy'

/** The facts the summary line is built on: the biggest help and the biggest hurt. */
const leads = (s: Scouting) => [s.strengths[0], s.weaknesses[0]].filter(Boolean)

/**
 * The players the summary line is about, to mark where a roster is shown: the starters of a room it names, or the
 * players behind its injury cost. Luck, schedule and lineup calls are about the team, not a player. The facts carry
 * their players.
 */
export const scoutPlayers = (s: Scouting) => new Set(leads(s).flatMap((f) => f.players ?? []))

/** A team's scouting report, for a page that marks the players it names. */
export const useScout = (rosterId: number) => {
  const { data, analysis, models } = useFantasy('data', 'analysis', 'models')
  return useMemo(() => scoutTeam(data, analysis, models, rosterId), [data, analysis, models, rosterId])
}

/** The figure column, a table's: one fixed width for the head and every row, all starting at its left edge. The head
 *  carries the unit, points a week; only a figure in another unit (luck, in wins) says its own. The number sits in a
 *  slot as wide as the widest it shows ("−12.3": five mono figures, 5ch), a quarter of the figures' em (4px) before it. */
const ROW = 'grid grid-cols-[minmax(0,1fr)_96px] items-baseline gap-3 px-3'
const NUM = 'w-[5ch] shrink-0 text-start'

const Fact = ({ f }: { f: ScoutFact }) => {
  const good = f.value > 0
  return (
    <li className={cx(ROW, 'border-b border-ff-line/60 py-2 last:border-b-0')}>
      <span className="min-w-0 leading-tight">
        <span className="block text-12.5 text-ff-text">{f.label}</span>
        <span className="mt-0.5 block text-11 leading-snug text-ff-muted">{f.detail}</span>
      </span>
      <span className={cx('flex items-baseline', good ? 'text-ff-pos' : 'text-ff-neg')}>
        {f.unit === 'rank' ? (
          <span className="font-mono text-10.5 uppercase tracking-wide">{good ? 'easy' : 'hard'}</span>
        ) : (
          <>
            <span className={cx(NUM, 'num text-15 font-medium leading-none')}>{fmtSigned(f.value, 1)}</span>
            {f.unit === 'wins' ? <span className="ms-1 font-mono text-10 leading-none text-ff-muted">wins</span> : <span className="sr-only"> pts a week</span>}
          </>
        )}
      </span>
    </li>
  )
}

/** A column's head, as a table's: which way it cuts over the facts, and what the figures are measured against over
 *  the figure column, from the same left edge as the figures. */
const GroupHead = ({ tone, children }: { tone: 'pos' | 'neg'; children: React.ReactNode }) => (
  <div className={cx(ROW, 'border-b border-ff-line/60 py-1.5', tone === 'pos' ? 'bg-ff-pos/5' : 'bg-ff-neg/5')}>
    <span className={cx('ff-label', tone === 'pos' ? 'text-ff-pos' : 'text-ff-neg')}>{children}</span>
    <span className="ff-label text-ff-muted">pts/wk vs avg</span>
  </div>
)

/**
 * Why a team is good or bad: the few facts that explain most of it, each
 * sized in points per week against an average team where it can be. A page that already scouted the team passes
 * the result in; one that did not leaves it to the report.
 */
const ScoutReport = ({ rosterId, mine, scout }: { rosterId: number; mine?: boolean; scout?: Scouting }) =>
  scout ? <Report s={scout} mine={mine} /> : <ScoutOwn rosterId={rosterId} mine={mine} />

const ScoutOwn = ({ rosterId, mine }: { rosterId: number; mine?: boolean }) => <Report s={useScout(rosterId)} mine={mine} />

const Report = ({ s, mine }: { s: Scouting; mine?: boolean }) => {
  if (!s.strengths.length && !s.weaknesses.length) return null
  return (
    <Panel title={mine ? 'Strengths and weaknesses' : 'Scouting report'} pad={false}>
      {s.summary && (
        <div className="border-b border-ff-line">
          <Callout kind="insight" variant="bare">
            <span className="text-13 text-ff-text">{s.summary}</span>
          </Callout>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x sm:divide-ff-line">
        <div>
          <GroupHead tone="pos">Helping</GroupHead>
          {s.strengths.length ? (
            <ul>
              {s.strengths.map((f) => (
                <Fact key={f.key} f={f} />
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-11.5 text-ff-muted">Nothing stands out above avg.</p>
          )}
        </div>
        <div className="border-t border-ff-line sm:border-t-0">
          <GroupHead tone="neg">Hurting</GroupHead>
          {s.weaknesses.length ? (
            <ul>
              {s.weaknesses.map((f) => (
                <Fact key={f.key} f={f} />
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-11.5 text-ff-muted">No real hole.</p>
          )}
        </div>
      </div>
    </Panel>
  )
}

export default ScoutReport
