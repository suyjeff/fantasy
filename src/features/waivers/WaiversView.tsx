import React, { useEffect, useMemo, useState } from 'react'
import type { Analysis } from '@/engine/analysis'
import { waiverTargets } from '@/engine/search'
import { dropCandidates } from '@/engine/moves'
import { myPlayoffs } from '@/engine/playoffMode'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import { placeName } from '@/shared/ui/playoffs/BracketBoard'
import { bowlName } from '@/engine/bracket'
import type { LeagueData } from '@/data/useLeagueData'
import {
  impliedTotals,
  pointsAllowed,
  positionSpread,
  streamReasons,
  matchupTitle,
  streamRows,
  WEEKLY_STREAM,
  type Allowed,
  type StreamPos,
  type StreamRow,
  type TeamTotal,
} from '@/engine/waivers'
import { contextReasons } from '@/shared/ui/ContextNotes'
import { useFantasy } from '@/shared/store/fantasy'
import WaiverMoves from './WaiverMoves'
import FreeAgentBrowser from './FreeAgentBrowser'
import {
  Footnote,
  CenterMeter,
  Empty,
  N,
  Num,
  PageHeader,
  Panel,
  Reasons,
  Segmented,
  Stat,
  StatGrid,
  Table,
  TabSection,
  Tabs,
  usePhone,
  usePhoneCap,
  cx,
  fmt,
  fmtSigned,
  pct,
  type Column,
  type PageChange,
  type Reason,
} from '@/shared/ds'
import { useStatLines } from '@/shared/hooks/useStatLines'
import PlayerName from '@/shared/ui/PlayerName'

// Moves: what to do, grouped. Free agents: everyone you can add, to browse. Streamers: this week's matchups at the
// positions you churn. The old "All adds" page (#waivers/adds) is the free-agent browser now.
type Sub = 'moves' | 'available' | 'stream'
const SUBS: Sub[] = ['moves', 'available', 'stream']
const MOVED: Record<string, Sub> = { adds: 'available' }
const AHEAD = 3
const POS_LABEL: Record<StreamPos, string> = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' }

/** Stat lines (pts_allow, sacks, FGA, rush yards) for the weeks on screen. Cached a few hours, a few dozen KB a week. */

/** A matchup as a short tier word with its tone: easy, neutral, tough. */
const tier = (m: Allowed | null | undefined) => (!m ? null : m.index >= 1.12 ? 'easy' : m.index <= 0.88 ? 'tough' : 'avg')

const MatchupCell = ({ m, pos, n }: { m: Allowed | null; pos: StreamPos; n: number }) =>
  m ? (
    <span className="inline-flex items-center justify-end gap-2" title={matchupTitle(m, pos, n)}>
      <CenterMeter value={(m.index - 1) / 0.4} width={36} />
      <span className={cx('w-9', m.index >= 1.12 ? 'text-ff-pos' : m.index <= 0.88 ? 'text-ff-neg' : 'text-ff-text2')}>
        {m.index >= 1 ? '+' : '−'}
        {Math.round(Math.abs(m.index - 1) * 100)}%
      </span>
    </span>
  ) : (
    <span className="text-ff-muted">–</span>
  )

const TotalCell = ({ t, low }: { t: TeamTotal | null; low?: boolean }) =>
  t ? (
    <span
      title={t.source === 'market' ? 'From betting props' : 'From the Vegas line'}
    >
      <span className={cx(low ? (t.pts <= 19 ? 'text-ff-pos' : t.pts >= 26 ? 'text-ff-neg' : '') : t.pts >= 26 ? 'text-ff-pos' : t.pts <= 19 ? 'text-ff-neg' : '')}>
        {fmt(t.pts)}
      </span>
      {t.source === 'market' && <span className="ms-0.5 text-9 text-ff-accent">m</span>}
    </span>
  ) : (
    <span className="text-ff-muted">–</span>
  )

const WaiversView = ({ data, analysis, sub, onSub }: { data: LeagueData; analysis: Analysis; sub: string | null; onSub: PageChange }) => {
  const moved = sub ? MOVED[sub] : undefined
  const tab: Sub = moved ?? (SUBS.includes(sub as Sub) ? (sub as Sub) : 'moves')
  // An old link to a page that moved lands on its new name, without leaving the old one in history.
  useEffect(() => {
    if (moved) onSub(moved, { replace: true })
  }, [moved]) // eslint-disable-line react-hooks/exhaustive-deps
  // On a phone each tab is its own page, so pages are kept short and the small print folds away.
  const phone = usePhone()
  const { models } = useFantasy('models')
  const { players } = data
  const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const startable = useMemo(() => new Set(analysis.slots.flatMap((s) => s.eligible)), [analysis.slots])
  // Streaming is a weekly call at the spots the matchup moves most; backs and receivers are found in Free agents.
  const positions = WEEKLY_STREAM.filter((p) => startable.has(p))
  const [pos, setPos] = useState<StreamPos>(positions[positions.length - 1] ?? 'DEF')
  // A phone gets the top of each long table, and asks for more; a new position starts the streamers over.
  const streamCap = usePhoneCap(12, pos)
  // Playoff mode: only the weeks you still play count (a bye week, or any week once you're out, buys you nothing).
  const pm = useMemo(() => myPlayoffs(data, analysis.myRosterId), [data, analysis.myRosterId])
  // Out of the title race, a pickup is only worth this week's placement or bowl game, or nothing at all.
  const po = usePlayoffs()
  const st = analysis.myRosterId != null ? po.status(analysis.myRosterId) : null
  const lastGame = (st?.kind === 'out' || st?.kind === 'bowl') && st.game && st.game.state !== 'final' ? st.game.weeks : null
  const bracketWeeks = pm.on && pm.alive === true && pm.weeks.length ? pm.weeks : lastGame
  const poNote =
    !st || po.winners?.champion != null
      ? po.winners?.champion != null && po.set
        ? { title: 'The season is over', body: 'No games left to play.' }
        : null
      : st.kind === 'bye'
        ? { title: 'Bye this week', body: `Pickups count from week ${pm.weeks[0] ?? ''}.` }
        : (st.kind === 'out' || st.kind === 'bowl') && st.game && st.game.state !== 'final'
          ? { title: st.kind === 'bowl' ? `${bowlName(po.losers)} week` : `Playing for ${st.game.place != null && po.winners ? placeName(po.winners, st.game.place).toLowerCase() : 'a place'}`, body: 'Only this week counts.' }
          : st.kind === 'out' || st.kind === 'bowl'
            ? { title: 'Your season is over', body: 'No games left to play.' }
            : null
  const weeks = useMemo(
    () =>
      data.horizon
        .map((h) => h.week)
        .filter((w) => !data.playoffWeeks.length || w <= Math.max(...data.playoffWeeks))
        .filter((w) => !bracketWeeks || bracketWeeks.includes(w))
        .slice(0, AHEAD),
    [data.horizon, data.playoffWeeks, bracketWeeks],
  )
  const [picked, setWeek] = useState<number | null>(null)
  // The weeks roll over on a refresh; a pick that has passed falls back to the coming week.
  const week = picked != null && weeks.includes(picked) ? picked : (weeks[0] ?? 0)
  const lines = useStatLines(data.league.season, weeks)

  // Season-to-date matchup tables need this season's results against this season's schedule.
  const ownSeason = !data.pointsSource.startsWith('proxy')
  const allowed = useMemo(
    () => (ownSeason ? pointsAllowed(data.weekPoints, data.valueWeeks, players, data.schedule, pos) : {}),
    [ownSeason, data.weekPoints, data.valueWeeks, players, data.schedule, pos],
  )
  const starter = analysis.horizonStarter[pos] ?? 0
  const sd = useMemo(
    () => positionSpread(ownSeason ? data.weekPoints : {}, data.valueWeeks, players, pos, starter),
    [ownSeason, data.weekPoints, data.valueWeeks, players, pos, starter],
  )
  const totals = useMemo(
    () =>
      impliedTotals({
        week,
        schedule: data.schedule,
        statLines: lines[week] ?? null,
        market: data.market,
        players,
      }),
    [week, data.schedule, lines, data.market, players],
  )
  const posSlots = (data.league.roster_positions ?? []).filter((s) => s === pos).length || 1
  const mineLabel = posSlots > 1 ? `your weakest starting ${POS_LABEL[pos]}` : `your ${POS_LABEL[pos]}`
  const stream = useMemo(
    () =>
      streamRows({
        pos,
        week,
        aheadWeeks: weeks,
        players,
        rosteredBy: analysis.rosteredBy,
        myPlayers: me?.players ?? [],
        horizon: data.horizon,
        schedule: data.schedule,
        totals,
        allowed,
        statLines: lines[week] ?? null,
        starter,
        sd,
        trending: data.trending,
        starts: posSlots,
      }),
    [pos, week, weeks, players, analysis.rosteredBy, me, data.horizon, data.schedule, totals, allowed, lines, starter, sd, data.trending, posSlots],
  )
  const teamCount = Object.keys(data.schedule?.opp ?? {}).length || 32

  const picks = useMemo(() => {
    const r = stream.rows
    if (!r.length) return null
    const by = (f: (x: StreamRow) => number) => [...r].sort((a, b) => f(b) - f(a))[0]
    return {
      week: r[0],
      upside: by((x) => x.boom),
      hold: by((x) => x.ahead.reduce((a, w) => a + w.proj, 0)),
    }
  }, [stream.rows])

  // Everyone off the wire who would start for you, with the cut it forces already priced in. Every free agent with a
  // projection, not just the top of the pool: the browser's "For you" column reads a blank as "would not start", so
  // it must be one. The cheap screen drops nearly all of them first, so the whole pool costs a few milliseconds.
  const adds = useMemo(
    () => ((tab === 'available' || tab === 'moves') && me ? waiverTargets(data, analysis, { pool: Infinity, limit: Infinity, weeks: bracketWeeks ?? undefined }) : []),
    [tab, me, data, analysis, bracketWeeks],
  )
  const gains = useMemo(() => Object.fromEntries(adds.map((t) => [t.id, t.add])) as Record<string, number>, [adds])
  const trending = useMemo(() => Object.fromEntries(data.trending.map((t) => [t.player_id, t.count])), [data.trending])
  // Bench players to cut, weakest first, with the consensus price as a floor (src/engine/moves).
  const drops = useMemo(() => (me ? dropCandidates(analysis, me.rosterId, models.perceived) : []), [me, analysis, models.perceived])

  const posLabel = POS_LABEL[pos]
  const myProj = stream.mine
  const myOnBye = myProj && !(myProj.proj > 0)

  const streamCols: Column<StreamRow>[] = [
    {
      key: 'player',
      label: 'Player',
      sticky: true,
      sort: (r) => players[r.id]?.name ?? r.id,
      render: (r) => <PlayerName id={r.id} player={players[r.id]} size={24} sub={<span className="font-mono text-10">{r.opp ? `${r.home === false ? '@' : 'vs'} ${r.opp}` : 'BYE'}</span>} />,
    },
    {
      key: 'proj',
      label: 'Proj',
      align: 'right',
      sort: (r) => r.proj,
      render: (r) => <span className="text-ff-text">{fmt(r.proj)}</span>,
    },
    {
      key: 'vs',
      label: 'vs yours',
      align: 'right',
      // A constant offset from the projection: the headline tile carries it on phones.
      hideBelow: 'sm',
      title: `Points over ${mineLabel} this week`,
      sort: (r) => r.vsMine ?? -99,
      render: (r) => (r.vsMine != null ? <Num value={r.vsMine} signed /> : <span className="text-ff-muted">–</span>),
    },
    {
      key: 'boom',
      label: 'Boom',
      align: 'right',
      title: `Chance he scores ${fmt(starter)}+, what an avg ${posLabel} starter scores here`,
      sort: (r) => r.boom,
      render: (r) => pct(r.boom),
    },
    pos === 'DEF'
      ? {
          key: 'oppTotal',
          label: 'Opp total',
          align: 'right',
          title: 'Points his opponent is projected to score; lower is better. m = from betting props',
          sort: (r) => -(r.oppTotal?.pts ?? 99),
          render: (r) => <TotalCell t={r.oppTotal} low />,
        }
      : {
          key: 'teamTotal',
          label: 'Team total',
          align: 'right',
          title: 'Points his team is projected to score. m = from betting props',
          sort: (r) => r.teamTotal?.pts ?? 0,
          render: (r) => <TotalCell t={r.teamTotal} />,
        },
    {
      key: 'matchup',
      label: 'Matchup',
      align: 'right',
      hideBelow: 'sm',
      title:
        pos === 'DEF'
          ? 'Points this offense gives up to defenses, vs avg'
          : `Points this defense allows to ${pos}s, vs avg`,
      sort: (r) => r.matchup?.index ?? 0,
      render: (r) => <MatchupCell m={r.matchup} pos={pos} n={teamCount} />,
    },
    {
      key: 'ahead',
      label: `Next ${weeks.length}`,
      hideBelow: 'md',
      title: 'Opponent and projection each week, to tell a hold from a one-week stream',
      sort: (r) => r.ahead.reduce((a, w) => a + w.proj, 0),
      render: (r) => (
        <span className="flex gap-1">
          {r.ahead.map((w) => {
            const t = tier(w.matchup)
            return (
              <span
                key={w.week}
                title={`Wk ${w.week}: ${w.opp ?? 'bye'} · proj ${fmt(w.proj)}`}
                className={cx(
                  'inline-flex w-[52px] flex-col items-center border px-1 py-0.5 font-mono text-10 leading-tight',
                  w.week === week ? 'border-ff-accent/60' : 'border-ff-line',
                  t === 'easy' ? 'bg-ff-pos/10' : t === 'tough' ? 'bg-ff-neg/10' : '',
                )}
              >
                <span className="text-ff-text2">{w.opp ?? 'BYE'}</span>
                <span className="text-ff-muted">{w.proj > 0 ? fmt(w.proj) : '–'}</span>
              </span>
            )
          })}
        </span>
      ),
    },
    {
      key: 'adds',
      label: 'Sleeper adds',
      align: 'right',
      hideBelow: 'lg',
      title: 'Sleeper managers (all leagues) who added him in the last 24 hours',
      sort: (r) => r.trending,
      render: (r) => (r.trending ? r.trending.toLocaleString() : <span className="text-ff-muted">–</span>),
    },
  ]

  return (
    <>
      <PageHeader
        title="Waivers"
        tabs={
          <Tabs<Sub>
            items={[
              { key: 'moves', label: 'Moves' },
              { key: 'available', label: 'Free agents' },
              { key: 'stream', label: 'Streamers' },
            ]}
            value={tab}
            onChange={onSub}
            stacked={phone && !!me}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        {poNote && (
          <section aria-label="Playoffs" className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border border-ff-line bg-ff-panel px-3 py-2.5 text-12.5 leading-snug">
            <h2 className="font-medium text-ff-text">{poNote.title}</h2>
            <p className="min-w-0 text-ff-text2">{poNote.body}</p>
          </section>
        )}
        {!me && <Empty title="You’re not in this league">Pick one of your leagues from the menu.</Empty>}

        {me && (
          <TabSection id="moves" active={tab === 'moves'}>
            <WaiverMoves data={data} analysis={analysis} adds={adds} trending={trending} drops={drops} playoffWeeks={bracketWeeks} onBrowse={() => onSub('available')} onStream={() => onSub('stream')} />
          </TabSection>
        )}

        {me && (
          <TabSection id="available" active={tab === 'available'}>
            <FreeAgentBrowser data={data} analysis={analysis} gains={gains} trending={trending} playoffWeeks={bracketWeeks} />
          </TabSection>
        )}

        {me && (
          <TabSection id="stream" active={tab === 'stream'}>
            {data.horizonSource !== 'projections' ? (
              <Empty title="No projections">Streaming needs projections for the weeks ahead, and there are none right now.</Empty>
            ) : (
          <div className="ff-stack">
            <div className="flex flex-col gap-(--ff-gl) md:flex-row md:flex-wrap md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<StreamPos> label="Position" value={pos} onChange={setPos} options={positions.map((p) => ({ key: p, label: p }))} />
              {weeks.length > 1 && (
                <Segmented<string>
                  label="Week"
                  value={String(week)}
                  onChange={(w) => setWeek(Number(w))}
                  options={weeks.map((w) => ({
                    key: String(w),
                    label: `Wk ${w}`,
                  }))}
                />
              )}
            </div>
              <p className="text-12 leading-snug text-ff-muted md:max-w-[440px] md:text-end">
                One-week pickups chosen on matchup. For backs and receivers, see{' '}
                {/* Underlined at rest: in a sentence the accent alone sits too close to the text around it (1.4.1). */}
                <button type="button" onClick={() => onSub('available')} className="text-ff-accent underline decoration-ff-accent/50 underline-offset-2 hover:decoration-current">
                  Free agents
                </button>
                .
              </p>
            </div>
            {!positions.length ? (
              <Empty title="Nothing to stream">Your league&apos;s lineup has no QB, TE, K or DEF slot.</Empty>
            ) : (
              <>
                <StatGrid>
                  <Stat
                    label={posSlots > 1 ? `Your ${pos}${posSlots}` : `Your ${posLabel}`}
                    value={myProj ? fmt(myProj.proj) : '–'}
                    unit={myProj ? 'pts' : undefined}
                    flag={myOnBye ? { text: 'bye or out', tone: 'warn' } : undefined}
                    sub={myProj ? (players[myProj.id]?.name ?? myProj.id) : 'none rostered'}
                    hint={myOnBye && myProj ? `${players[myProj.id]?.name ?? myProj.id} is on a bye or out: you need one this week.` : undefined}
                  />
                  <Stat
                    label="Best this week"
                    value={picks ? fmt(picks.week.proj) : '–'}
                    unit={picks ? 'pts' : undefined}
                    sub={
                      picks ? (
                        // Who, then how far past yours: one line, the name first because it is what you act on.
                        <>
                          {players[picks.week.id]?.name}
                          {picks.week.vsMine != null && <span className={cx('num ms-1', picks.week.vsMine >= 0.05 ? 'text-ff-pos' : picks.week.vsMine <= -0.05 ? 'text-ff-neg' : 'text-ff-text2')}>{fmtSigned(picks.week.vsMine, 1)}</span>}
                        </>
                      ) : (
                        'no free agents projected'
                      )
                    }
                    hint={picks ? `${players[picks.week.id]?.name ?? ''}${picks.week.vsMine != null ? `, ${fmtSigned(picks.week.vsMine, 1)} pts against ${mineLabel}` : ''}.` : undefined}
                  />
                  {!phone && <Stat label="Most upside" value={picks ? pct(picks.upside.boom) : '–'} unit={picks ? 'to boom' : undefined} sub={picks ? players[picks.upside.id]?.name : undefined} />}
                  {!phone && (
                    <Stat
                      label={`Best ${weeks.length}-wk hold`}
                      value={picks ? fmt(picks.hold.ahead.reduce((a, w) => a + w.proj, 0)) : '–'}
                      unit={picks ? 'pts' : undefined}
                      sub={picks ? players[picks.hold.id]?.name : undefined}
                    />
                  )}
                </StatGrid>
                <Panel title={`Free-agent ${posLabel}s, week ${week}`} pad={false} actions={<span>{stream.rows.length > streamCap.limit ? `${streamCap.limit} of ${stream.rows.length}` : `${stream.rows.length} shown`}</span>}>
                  {stream.rows.length ? (
                    <Table
                      rows={stream.rows}
                      cap={streamCap}
                      rowKey={(r) => r.id}
                      columns={streamCols}
                      defaultSort="proj"
                      expand={(r) => {
                        const items: Reason[] = [...streamReasons(r, pos, teamCount), ...contextReasons(data.context[r.id], players)]
                        return items.length ? <Reasons items={items} /> : null
                      }}
                    />
                  ) : (
                    <div className="p-4 text-13 text-ff-muted">No free agent here has a week {week} projection.</div>
                  )}
                </Panel>
                <Footnote label="What the columns mean">
                  <span className="text-ff-text2">Proj</span> mixes betting props into next week. <span className="text-ff-text2">{pos === 'DEF' ? 'Opp total' : 'Team total'}</span>{' '}
                  {pos === 'DEF' ? 'is what the offense he faces should score' : 'is what his offense should score'} (<N>m</N> = from props, else the Vegas line).{' '}
                  <span className="text-ff-text2">Matchup</span> is what this opponent {pos === 'DEF' ? 'gives up to defenses' : `allows ${pos}s`} vs avg
                  {!ownSeason ? ' (needs this season’s results)' : ''}. <span className="text-ff-text2">Boom</span> is the chance of <N>{fmt(starter)}+</N>, what an avg starter scores. Green weeks ahead are easy, red tough.
                </Footnote>
              </>
            )}
          </div>
            )}
          </TabSection>
        )}

      </div>
    </>
  )
}

export default WaiversView
