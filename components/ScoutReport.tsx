import React, { useMemo } from 'react'
import { scoutTeam, type ScoutFact, type Scouting } from '../lib/scout'
import { Callout } from './Callout'
import { useFantasy } from './FantasyContext'
import { Panel, cx, fmtSigned } from './ui'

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
  const { data, analysis, models } = useFantasy()
  return useMemo(() => scoutTeam(data, analysis, models, rosterId), [data, analysis, models, rosterId])
}

const Fact = ({ f }: { f: ScoutFact }) => {
  const good = f.value > 0
  return (
    <li className="flex items-start gap-3 border-b border-ff-line/60 px-3 py-2 last:border-b-0">
      <span className={cx('mt-0.5 w-[62px] shrink-0 text-right', good ? 'text-ff-pos' : 'text-ff-neg')}>
        {f.unit === 'rank' ? (
          <span className="font-mono text-[10.5px] uppercase tracking-wide">{good ? 'easy' : 'hard'}</span>
        ) : (
          <>
            <span className="num text-[16px] font-medium leading-none">{fmtSigned(f.value, 1)}</span>
            <span className="ml-0.5 font-mono text-[9.5px] text-ff-muted">{f.unit === 'wins' ? 'W' : '/wk'}</span>
          </>
        )}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[12.5px] text-ff-text">{f.label}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-ff-muted">
          {f.detail}
        </span>
      </span>
    </li>
  )
}

/** A column's head: which way it cuts, then what its numbers (right under it) are measured against, as a table's
 *  header names its column. */
const GroupHead = ({ tone, children }: { tone: 'pos' | 'neg'; children: React.ReactNode }) => (
  <div className={cx('flex items-baseline gap-2 border-b border-ff-line/60 px-3 py-1.5', tone === 'pos' ? 'bg-ff-pos/[0.05]' : 'bg-ff-neg/[0.05]')}>
    <span className={cx('ff-label', tone === 'pos' ? 'text-ff-pos' : 'text-ff-neg')}>{children}</span>
    <span className="ff-label text-ff-muted">vs avg team</span>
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
          <Callout kind="insight" compact>
            <span className="text-[13px] text-ff-text">{s.summary}</span>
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
            <p className="px-3 py-2 text-[11.5px] text-ff-muted">Nothing stands out above average.</p>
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
            <p className="px-3 py-2 text-[11.5px] text-ff-muted">No real hole.</p>
          )}
        </div>
      </div>
    </Panel>
  )
}

export default ScoutReport
