import React, { useEffect, useMemo, useState } from 'react'
import PlayoffOddsLink from '@/shared/ui/PlayoffOddsLink'
import type { Analysis } from '@/engine/analysis'
import { chance } from '@/shared/lib/format'
import { seedOrder } from '@/engine/forecast'
import { opponentsByWeek, RESULTS_PRIOR_GAMES, type PowerWeights } from '@/engine/power'
import type { LeagueData } from '@/data/useLeagueData'
import { DivergingStacks, Legend } from '@/shared/ui/charts'
import ModelExplainer, { type RankingModel } from './ModelExplainer'
import {
  Footnote,
  Avatar,
  Badge,
  CenterMeter,
  Meter,
  Num,
  PageHeader,
  Panel,
  Segmented,
  Sparkline,
  N,
  Stat,
  StatGrid,
  Swap,
  Table,
  TabSection,
  Tabs,
  usePhone,
  cx,
  fmt,
  fmtSigned,
  luckNote,
  odds,
  pct,
  probShade,
  simOdds,
  type Column,
  type PageChange,
} from '@/shared/ds'
import { useFantasy } from '@/shared/store/fantasy'
import TeamName from '@/shared/ui/TeamName'
import { Crown, PowerBanner, type RevealPending } from '@/shared/ui/RevealBanner'
import { dropsLabel, type Recap } from '@/engine/recap'
import { StickyScroll } from '@/shared/shell/StickyScroll'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import { PlayoffStatus, outRow } from '@/shared/ui/playoffs/Status'

type Sub = 'rankings' | 'standings' | 'schedule'
const SUBS: Sub[] = ['rankings', 'standings', 'schedule']
type RankModel = RankingModel

export const COMPONENTS: { key: keyof PowerWeights; label: string; slot: string }[] = [
  { key: 'allPlay', label: 'All-play', slot: 's1' },
  { key: 'points', label: 'Scoring', slot: 's2' },
  { key: 'recent', label: 'Recent form', slot: 's3' },
  { key: 'roster', label: 'Roster', slot: 's4' },
  { key: 'efficiency', label: 'Efficiency', slot: 's5' },
]

/** A team in a table: the app's one team name, with its manager underneath. */
const TeamCell = ({ analysis, rosterId, sub }: { analysis: Analysis; rosterId: number; sub?: React.ReactNode }) => {
  const t = analysis.teamById[rosterId]
  return (
    <span className="flex max-w-[200px]">
      <TeamName id={rosterId} size={22} sub={sub ?? (t.owner && t.owner !== t.name ? t.owner : undefined)} className="text-13" />
    </span>
  )
}

const PowerView = ({
  data,
  analysis,
  sub,
  onSub,
  onTeam,
  weights,
  recap,
  pending,
  onReveal,
  onPrime,
}: {
  data: LeagueData
  analysis: Analysis
  sub: string | null
  onSub: PageChange
  onTeam: (rosterId: number) => void
  weights: PowerWeights
  /** The latest week's power-rank reveal, replayed from the banner. */
  recap?: Recap | null
  /** The next week's reveal while it is on its way: the banner says when it drops and shows nothing of it. */
  pending?: RevealPending | null
  onReveal?: () => void
  /** Work the reveal's odds out ahead of time, while its banner is on screen (useReveal prime). */
  onPrime?: () => void
}) => {
  const tab: Sub = SUBS.includes(sub as Sub) ? (sub as Sub) : 'rankings'
  const stacked = usePhone()
  // Wide screens keep all six figures above the tabs. A phone page gets the ones that belong to it.
  const here = (page: Sub) => !stacked || tab === page
  const [view, setView] = useState<'table' | 'breakdown'>('table')
  // The rankings already count a week whose reveal has not dropped, so they would give it away: hold them back
  // behind a notice until it drops, unless the viewer chooses to look.
  const spoiled = !!pending && data.regularWeeks.includes(pending.week)
  // The banner is showing this week's reveal, a tap from opening: its odds are worked out now, in idle moments.
  const bannerShown = !!(recap || pending) && !!onReveal && here('rankings')
  useEffect(() => {
    if (bannerShown && recap) onPrime?.()
  }, [bannerShown, recap, onPrime])
  const [peek, setPeek] = useState(false)
  const held = spoiled && !peek
  // A different week coming up is a fresh reveal to hold back.
  const pendingWeek = pending?.week
  useEffect(() => setPeek(false), [pendingWeek])
  const { models } = useFantasy('models')
  const forecast = models.forecast
  // Once the bracket is set, seeds and who is still alive replace the race's projected wins and playoff odds, and the
  // title odds are the bracket's.
  const po = usePlayoffs()
  const set = po.set
  const poRow = (r: { rosterId: number }) => cx(r.rosterId === myRosterId && 'ff-mine', set && outRow(po.status(r.rosterId)))
  const [rankModel, setRankModel] = useState<RankModel>(forecast ? 'forecast' : 'composite')
  const { seasonById, powerById, strength, myRosterId, teams } = analysis
  const played = data.regularWeeks.length
  const maxStrength = Math.max(...Object.values(strength), 0.0001)
  const playoffTeams = Number(data.league.settings?.playoff_teams ?? 0)

  const leagueAvgPpg = useMemo(() => {
    const xs = teams.map((t) => seasonById[t.rosterId]?.ppg ?? 0).filter((x) => x > 0)
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0
  }, [teams, seasonById])

  // The playoff order: by record, except that a league with divisions seeds each division's winner first.
  const divisions = models.forecastInput.divisions
  const standings = useMemo(
    () =>
      seedOrder(
        teams,
        (t) => seasonById[t.rosterId].wins + seasonById[t.rosterId].ties / 2,
        (t) => seasonById[t.rosterId].pf,
        divisions ? (t) => divisions[t.rosterId] : undefined,
      ),
    [teams, seasonById, divisions],
  )

  const weightSum = COMPONENTS.reduce((a, c) => a + Math.max(0, weights[c.key]), 0) || 1
  const me = myRosterId != null ? { season: seasonById[myRosterId], power: powerById[myRosterId] } : null
  const forecastOrder = useMemo(() => (forecast ? [...forecast.ratings].sort((a, b) => b.rating - a.rating).map((r) => r.rosterId) : []), [forecast])
  const eloOrder = useMemo(() => [...teams].sort((a, b) => (models.eloRated[b.rosterId] ?? 0) - (models.eloRated[a.rosterId] ?? 0)).map((t) => t.rosterId), [teams, models.eloRated])
  const rankIn = (order: number[], id: number) => order.indexOf(id) + 1
  // Rating bars grow from the league average, so a gap shows at its real size rather than stretched end to end.
  const ratingAvg = forecast ? forecast.ratings.reduce((a, r) => a + r.rating, 0) / (forecast.ratings.length || 1) : 0
  const ratingReach = forecast ? Math.max(15, ...forecast.ratings.map((r) => Math.abs(r.rating - ratingAvg))) : 1

  const forecastColumns: Column<{ rosterId: number }>[] = [
    { key: 'rank', label: '#', sort: (r) => -rankIn(forecastOrder, r.rosterId), render: (r) => <span className="num text-ff-muted">{rankIn(forecastOrder, r.rosterId)}</span> },
    { key: 'team', label: 'Team', sticky: true, sort: (r) => analysis.teamById[r.rosterId].name, render: (r) => <TeamCell analysis={analysis} rosterId={r.rosterId} /> },
    {
      key: 'rating',
      label: 'Rating',
      align: 'right',
      title: 'Projected points a week from here: best lineup, injuries and byes counted, times efficiency',
      sort: (r) => forecast!.byId[r.rosterId].rating,
      render: (r) => (
        <span className="inline-flex items-center justify-end gap-2">
          <span className="max-sm:hidden">
            <CenterMeter value={(forecast!.byId[r.rosterId].rating - ratingAvg) / ratingReach} width={48} />
          </span>
          <span className="w-10 text-ff-text">{fmt(forecast!.byId[r.rosterId].rating)}</span>
        </span>
      ),
    },
    { key: 'proj', label: 'Lineup', align: 'right', title: 'Best lineup, projected points a week', sort: (r) => forecast!.byId[r.rosterId].projected, render: (r) => fmt(forecast!.byId[r.rosterId].projected) },
    { key: 'eff', label: 'Eff', align: 'right', title: 'Points scored for every point the best lineup was projected. Covers lineup calls and how a roster beats or misses its projections.', sort: (r) => forecast!.byId[r.rosterId].efficiency, render: (r) => pct(forecast!.byId[r.rosterId].efficiency) },
    {
      key: 'form',
      label: 'Form',
      align: 'right',
      hideBelow: 'md',
      title: 'Points a week over its own projections lately. Shown but not counted; it adds noise.',
      sort: (r) => forecast!.byId[r.rosterId].form,
      render: (r) => <span className="text-ff-muted">{fmtSigned(forecast!.byId[r.rosterId].form)}</span>,
    },
    {
      key: 'record',
      label: 'W-L',
      align: 'right',
      sort: (r) => seasonById[r.rosterId].wins + seasonById[r.rosterId].ties / 2,
      render: (r) => `${seasonById[r.rosterId].wins}-${seasonById[r.rosterId].losses}`,
    },
    ...(set
      ? ([
          { key: 'seed', label: 'Seed', align: 'right', hideBelow: 'sm', sort: (r) => -(po.status(r.rosterId)?.seed ?? 99), render: (r) => <span className="text-ff-text2">{po.status(r.rosterId)?.seed ?? '–'}</span> },
          { key: 'po', label: 'Playoffs', align: 'right', sort: (r) => po.title(r.rosterId) ?? 0, render: (r) => <PlayoffStatus s={po.status(r.rosterId)} /> },
          { key: 'title', label: 'Title', align: 'right', sort: (r) => po.title(r.rosterId) ?? 0, render: (r) => odds(po.title(r.rosterId), po.status(r.rosterId)?.kind === 'champion' ? 'in' : (po.title(r.rosterId) ?? 0) === 0 ? 'out' : null) },
        ] as Column<{ rosterId: number }>[])
      : ([
          { key: 'xw', label: 'Proj W', align: 'right', hideBelow: 'sm', title: 'Projected wins at season end', sort: (r) => forecast!.sim[r.rosterId].wins, render: (r) => fmt(forecast!.sim[r.rosterId].wins) },
          { key: 'po', label: 'Playoffs', align: 'right', sort: (r) => forecast!.sim[r.rosterId].playoffs, render: (r) => <span className={forecast!.sim[r.rosterId].playoffs >= 0.5 ? 'text-ff-text' : 'text-ff-muted'}><PlayoffOddsLink rosterId={r.rosterId}>{simOdds(forecast!.sim[r.rosterId], 'playoffs')}</PlayoffOddsLink></span> },
          { key: 'title', label: 'Title', align: 'right', sort: (r) => forecast!.sim[r.rosterId].title, render: (r) => simOdds(forecast!.sim[r.rosterId], 'title') },
        ] as Column<{ rosterId: number }>[])),
    { key: 'elo', label: 'Elo', align: 'right', hideBelow: 'xl', sort: (r) => models.eloRated[r.rosterId] ?? 1500, render: (r) => <span className="text-ff-muted">{Math.round(models.eloRated[r.rosterId] ?? 1500)}</span> },
  ]

  const eloColumns: Column<{ rosterId: number }>[] = [
    { key: 'rank', label: '#', sort: (r) => -rankIn(eloOrder, r.rosterId), render: (r) => <span className="num text-ff-muted">{rankIn(eloOrder, r.rosterId)}</span> },
    { key: 'team', label: 'Team', sticky: true, render: (r) => <TeamCell analysis={analysis} rosterId={r.rosterId} /> },
    { key: 'elo', label: 'Elo', align: 'right', sort: (r) => models.eloRated[r.rosterId] ?? 1500, render: (r) => <span className="text-ff-text">{Math.round(models.eloRated[r.rosterId] ?? 1500)}</span> },
    {
      key: 'prior',
      label: 'Preseason',
      align: 'right',
      title: "Last season's final Elo, pulled a third of the way back to 1500",
      sort: (r) => models.eloPrior[r.rosterId] ?? 1500,
      render: (r) => <span className="text-ff-muted">{Math.round(models.eloPrior[r.rosterId] ?? 1500)}</span>,
    },
    { key: 'delta', label: 'Season', align: 'right', title: 'Gained or lost from results this season', sort: (r) => (models.elo.final[r.rosterId] ?? 1500) - (models.eloPrior[r.rosterId] ?? 1500), render: (r) => <Num value={(models.elo.final[r.rosterId] ?? 1500) - (models.eloPrior[r.rosterId] ?? 1500)} signed digits={0} /> },
    {
      key: 'lineup',
      label: 'Lineup',
      align: 'right',
      title: 'Credit for the lineup ahead against an avg one. Preseason + season + lineup = Elo',
      sort: (r) => (models.eloRated[r.rosterId] ?? 1500) - (models.elo.final[r.rosterId] ?? 1500),
      render: (r) => <Num value={(models.eloRated[r.rosterId] ?? 1500) - (models.elo.final[r.rosterId] ?? 1500)} signed digits={0} />,
    },
    { key: 'record', label: 'W-L', align: 'right', render: (r) => `${seasonById[r.rosterId].wins}-${seasonById[r.rosterId].losses}` },
    { key: 'pf', label: 'PF/G', align: 'right', render: (r) => fmt(seasonById[r.rosterId].ppg) },
  ]
  const order = rankModel === 'forecast' ? forecastOrder : rankModel === 'elo' ? eloOrder : analysis.power.map((p) => p.rosterId)
  const standingRank = myRosterId != null ? standings.findIndex((t) => t.rosterId === myRosterId) + 1 : null

  const powerColumns: Column<{ rosterId: number }>[] = [
    { key: 'rank', label: '#', sort: (r) => -powerById[r.rosterId].rank, render: (r) => <span className="num text-ff-muted">{powerById[r.rosterId].rank}</span> },
    { key: 'team', label: 'Team', sticky: true, sort: (r) => analysis.teamById[r.rosterId].name, render: (r) => <TeamCell analysis={analysis} rosterId={r.rosterId} /> },
    {
      key: 'score',
      label: 'Power',
      align: 'right',
      title: 'Chance to beat an avg team in a given week; 50 is avg. Blends all-play record, scoring, recent form, roster and lineup efficiency.',
      sort: (r) => powerById[r.rosterId].score,
      render: (r) => (
        <span className="inline-flex items-center justify-end gap-2">
          <span className="max-sm:hidden">
            <CenterMeter value={(powerById[r.rosterId].score - 50) / 30} width={48} />
          </span>
          <span className="w-7 text-ff-text">{fmt(powerById[r.rosterId].score, 0)}</span>
        </span>
      ),
    },
    {
      key: 'margin',
      label: 'vs avg',
      align: 'right',
      hideBelow: 'sm',
      title: 'Points a week above or below an avg team',
      sort: (r) => powerById[r.rosterId].margin,
      render: (r) => <Num value={powerById[r.rosterId].margin} signed digits={1} />,
    },
    {
      key: 'record',
      label: 'W-L',
      align: 'right',
      sort: (r) => seasonById[r.rosterId].wins + seasonById[r.rosterId].ties / 2,
      render: (r) => {
        const s = seasonById[r.rosterId]
        return s.games ? `${s.wins}-${s.losses}${s.ties ? `-${s.ties}` : ''}` : '–'
      },
    },
    { key: 'allplay', label: 'All-play', align: 'right', title: 'Win rate if you played every team every week', sort: (r) => seasonById[r.rosterId].allPlayPct, render: (r) => (seasonById[r.rosterId].games ? pct(seasonById[r.rosterId].allPlayPct) : '–') },
    {
      key: 'luck',
      label: 'Luck',
      align: 'right',
      title: 'Wins minus what the all-play record says you should have',
      sort: (r) => seasonById[r.rosterId].luck,
      render: (r) => (seasonById[r.rosterId].games ? <Num value={seasonById[r.rosterId].luck} signed /> : '–'),
    },
    { key: 'pf', label: 'PF/G', align: 'right', sort: (r) => seasonById[r.rosterId].ppg, render: (r) => fmt(seasonById[r.rosterId].ppg) },
    { key: 'recent', label: 'L3', align: 'right', hideBelow: 'md', title: 'Points per game over the last three weeks', sort: (r) => seasonById[r.rosterId].recentPpg, render: (r) => fmt(seasonById[r.rosterId].recentPpg) },
    {
      key: 'roster',
      label: 'Roster',
      align: 'right',
      hideBelow: 'md',
      title: 'Roster strength from here: the best lineup plus some credit for the bench',
      sort: (r) => strength[r.rosterId],
      render: (r) => (
        <span className="inline-flex items-center justify-end gap-2">
          <Meter value={strength[r.rosterId]} max={maxStrength} width={40} />
          <span className="w-10">{fmtSigned(strength[r.rosterId], 2)}</span>
        </span>
      ),
    },
    { key: 'eff', label: 'Eff', align: 'right', hideBelow: 'lg', title: 'Points scored as a share of the best lineup possible', sort: (r) => seasonById[r.rosterId].efficiency, render: (r) => pct(seasonById[r.rosterId].efficiency) },
    { key: 'sos', label: 'Sched', align: 'right', hideBelow: 'lg', title: 'Avg power of the opponents left; 50 is avg', sort: (r) => powerById[r.rosterId].sos ?? -1, render: (r) => fmt(powerById[r.rosterId].sos, 0) },
    {
      key: 'spark',
      label: 'Weekly',
      hideBelow: 'sm',
      render: (r) => {
        const s = seasonById[r.rosterId]
        return <Sparkline points={s.weeks.map((w) => w.points)} projected={s.weeks.map((w) => models.expectedPast[r.rosterId]?.[w.week])} labels={s.weeks.map((w) => `Wk ${w.week}`)} width={84} />
      },
    },
  ]

  return (
    <>
      {/* The Teams page: every team ranked, the standings and the schedule left. A team's own page is under it too
          (#teams/3, TeamsView), opened from the team sheet that every row here opens. */}
      <PageHeader
        title="Teams"
        tabs={
          <Tabs<Sub>
            requested={sub}
            value={tab}
            onChange={onSub}
            stacked={stacked}
            items={[
              { key: 'rankings', label: 'Power Rank' },
              { key: 'standings', label: 'Standings' },
              { key: 'schedule', label: 'Schedule' },
            ]}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        {(recap || pending) && onReveal && here('rankings') && <PowerBanner recap={recap ?? null} pending={pending ?? null} analysis={analysis} onOpen={onReveal} />}
        {me && (
          <StatGrid>
            {here('rankings') && <Stat
                label="Your rank"
                value={held ? '–' : `#${rankIn(order, myRosterId!)}`}
                unit={held ? undefined : `of ${order.length}`}
                sub={held ? 'held until the reveal' : rankModel === 'forecast' ? `${fmt(forecast?.byId[myRosterId!]?.rating)} pts/wk` : rankModel === 'elo' ? `Elo ${Math.round(models.eloRated[myRosterId!] ?? 1500)}` : `power ${fmt(me.power.score, 0)}`}
                hint={!held && rankModel !== 'forecast' && rankModel !== 'elo' ? 'Power: the chance to beat an avg team in a week; 50 is avg.' : undefined}
              />}
            {set && here('rankings') && (
              <Stat
                label="Title odds"
                value={odds(po.title(myRosterId!), po.status(myRosterId!)?.kind === 'champion' ? 'in' : (po.title(myRosterId!) ?? 0) === 0 ? 'out' : null)}
                meter={po.title(myRosterId!) ?? 0}
                sub={(() => {
                  const st = po.status(myRosterId!)
                  return st ? (st.win != null && st.kind === 'alive' ? `${st.label} · ${odds(st.win)} to advance` : st.label) : undefined
                })()}
              />
            )}
            {forecast && !set && here('rankings') && (
              <Stat
                label="Playoff odds"
                value={held ? '–' : <PlayoffOddsLink>{simOdds(forecast.sim[myRosterId!], 'playoffs')}</PlayoffOddsLink>}
                meter={held ? undefined : forecast.sim[myRosterId!].playoffs}
                sub={held ? 'held until the reveal' : `title ${simOdds(forecast.sim[myRosterId!], 'title')}`}
              />
            )}
            {here('standings') && (
              <Stat
                label="Standing"
                value={standingRank ? `#${standingRank}` : '–'}
                unit={standingRank ? `of ${order.length}` : undefined}
                flag={
                  standingRank && playoffTeams && set
                    ? (() => {
                        const st = po.status(myRosterId!)
                        return st ? { text: st.label.toLowerCase(), tone: st.kind === 'out' || st.kind === 'bowl' ? 'warn' : 'pos' } : undefined
                      })()
                    : standingRank && playoffTeams
                    ? standingRank <= playoffTeams
                      ? { text: 'playoff spot', tone: 'pos' }
                      : { text: `${standingRank - playoffTeams} spot${standingRank - playoffTeams === 1 ? '' : 's'} out`, tone: 'warn' }
                    : undefined
                }
                hint={playoffTeams && !set ? `The top ${playoffTeams} make the playoffs.` : undefined}
              />
            )}
            {here('standings') && <Stat label="Record" value={`${me.season.wins}-${me.season.losses}${me.season.ties ? `-${me.season.ties}` : ''}`} sub={`all-play ${pct(me.season.allPlayPct)}`} />}
            {here('standings') && <Stat label="Points per game" value={fmt(me.season.ppg)} unit="pts" vs={{ d: me.season.ppg - leagueAvgPpg, ref: 'vs avg', title: `League avg ${fmt(leagueAvgPpg)}` }} />}
            {!forecast && here('standings') && <Stat label="Luck" value={fmtSigned(me.season.luck, 1)} unit="W" {...luckNote(me.season.luck)} hint="Wins above or below what your scoring earned." />}
            {here('schedule') && !set && (
              <Stat
                label="Schedule ahead"
                value={fmt(me.power.sos, 0)}
                flag={me.power.sos != null && Math.abs(me.power.sos - 50) >= 1 ? { text: me.power.sos > 50 ? 'harder than avg' : 'easier than avg', tone: me.power.sos > 50 ? 'warn' : 'pos' } : undefined}
                sub={me.power.sos != null && Math.abs(me.power.sos - 50) < 1 ? 'avg' : undefined}
                hint="Your opponents' avg power; 50 is avg."
              />
            )}
          </StatGrid>
        )}

        <TabSection id="rankings" active={tab === 'rankings'}>
          <div>
            <Panel
              title={rankModel !== 'composite' ? 'Power rankings' : view === 'table' ? 'Power rankings' : 'Where each score comes from'}
              pad={false}
              actions={
                <>
                  {/* The composite's own picker opens to the left, so the model picker never moves under the pointer. */}
                  <span className={cx('ff-reveal-x', rankModel === 'composite' && 'is-open')} aria-hidden={rankModel !== 'composite'}>
                    <span>
                      <Segmented
                        size="sm"
                        label="Composite view"
                        value={view}
                        onChange={setView}
                        options={[
                          { key: 'table', label: 'Table' },
                          { key: 'breakdown', label: 'Breakdown' },
                        ]}
                      />
                    </span>
                  </span>
                  <Segmented<RankModel>
                    size="sm"
                    label="Ranking model"
                    value={rankModel}
                    onChange={setRankModel}
                    options={[
                      ...(forecast ? [{ key: 'forecast' as const, label: 'Forecast', title: 'Projected points a week times lineup efficiency. The most accurate of the three.' }] : []),
                      { key: 'composite', label: 'Composite', title: 'All-play, scoring, form, roster and efficiency, weighted' },
                      { key: 'elo', label: 'Elo', title: 'Results only, carried over from last season' },
                    ]}
                  />
                </>
              }
            >
              {spoiled && pending && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ff-line bg-ff-sunken/50 px-3 py-2 max-sm:py-2.5">
                  <Crown size={15} outline />
                  <p className="min-w-0 flex-1 text-12.5 leading-snug text-ff-text2">
                    {held ? 'Rankings update' : 'These rankings already count'} when Week {pending.week} drops, <span className="whitespace-nowrap font-mono text-11 text-ff-muted">{dropsLabel(pending.gate)}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setPeek((v) => !v)}
                    className="h-ctl-sm shrink-0 border border-ff-line2 px-2.5 font-mono text-10.5 uppercase tracking-[0.08em] text-ff-text2 hover:bg-ff-raised hover:text-ff-text"
                  >
                    {held ? 'Show anyway' : 'Hide again'}
                  </button>
                </div>
              )}
              {/* Not drawn at all while held: a blurred table still shows which row is yours and the moves' colours. */}
              {!held && (
              <div>
                <Swap k={`${rankModel}-${view}`}>
                  {rankModel === 'forecast' && forecast ? (
                    <Table rows={forecastOrder.map((rosterId) => ({ rosterId }))} columns={forecastColumns} rowKey={(r) => r.rosterId} onRowClick={(r) => onTeam(r.rosterId)} rowClass={poRow} />
                  ) : rankModel === 'elo' ? (
                    <Table rows={eloOrder.map((rosterId) => ({ rosterId }))} columns={eloColumns} rowKey={(r) => r.rosterId} onRowClick={(r) => onTeam(r.rosterId)} rowClass={poRow} />
                  ) : view === 'table' ? (
                    <Table
                      rows={analysis.power.map((p) => ({ rosterId: p.rosterId }))}
                      columns={powerColumns}
                      rowKey={(r) => r.rosterId}
                      onRowClick={(r) => onTeam(r.rosterId)}
                      rowClass={poRow}
                    />
                  ) : (
                    <div className="space-y-3 p-3">
                      <Legend items={COMPONENTS.map((c) => ({ label: c.label, slot: c.slot, value: `${Math.round((Math.max(0, weights[c.key]) / weightSum) * 100)}%` }))} />
                      <DivergingStacks
                        parts={COMPONENTS}
                        rows={analysis.power.map((p) => ({
                          key: p.rosterId,
                          label: (
                            <span className={p.rosterId === myRosterId ? 'font-medium text-ff-accent' : ''}>
                              <span className="num me-1.5 text-ff-muted">{p.rank}</span>
                              {analysis.teamById[p.rosterId].name}
                            </span>
                          ),
                          values: COMPONENTS.map((c) => (p.components[c.key] * Math.max(0, weights[c.key])) / weightSum),
                          total: p.score,
                        }))}
                        label={(score) => fmt(score, 0)}
                      />
                      <p className="text-11.5 text-ff-muted">
                        Each bar is how much a part moves the score. Right helps, left hurts; <N>50</N> is avg. After <N>{played}</N>{' '}
                        {played === 1 ? 'game' : 'games'} results count <N>{Math.round((played / (played + RESULTS_PRIOR_GAMES)) * 100)}%</N>; roster counts in full. Weights are in Tuning.
                      </p>
                    </div>
                  )}
                </Swap>
              </div>
              )}
            </Panel>
            <ModelExplainer model={rankModel === 'forecast' && !forecast ? 'composite' : rankModel} />
          </div>
        </TabSection>

        <TabSection id="standings" active={tab === 'standings'}>
          <Panel title="Standings" pad={false} actions={divisions && playoffTeams ? <span>division winners seed first</span> : null}>
            <Table
              rows={standings.map((t, i) => ({ rosterId: t.rosterId, seed: i + 1 }))}
              rowKey={(r) => r.rosterId}
              onRowClick={(r) => onTeam(r.rosterId)}
              rowClass={(r) => cx(r.rosterId === myRosterId && 'ff-mine', r.seed === playoffTeams && r.seed < standings.length && 'ff-cut-row', set && outRow(po.status(r.rosterId)))}
              columns={[
                { key: 'seed', label: '#', render: (r) => <span className="num text-ff-muted">{r.seed}</span> },
                { key: 'team', label: 'Team', sticky: true, render: (r) => <TeamCell analysis={analysis} rosterId={r.rosterId} /> },
                {
                  key: 'wl',
                  label: 'W-L',
                  align: 'right',
                  render: (r) => {
                    const s = seasonById[r.rosterId]
                    return `${s.wins}-${s.losses}${s.ties ? `-${s.ties}` : ''}`
                  },
                },
                { key: 'pf', label: 'PF', align: 'right', render: (r) => fmt(seasonById[r.rosterId].pf, 1) },
                ...(set
                  ? [{ key: 'po', label: 'Playoffs', align: 'right' as const, render: (r: { rosterId: number }) => <PlayoffStatus s={po.status(r.rosterId)} /> }]
                  : forecast
                    ? [{ key: 'po', label: 'Playoffs', align: 'right' as const, render: (r: { rosterId: number }) => <PlayoffOddsLink rosterId={r.rosterId}>{simOdds(forecast.sim[r.rosterId], 'playoffs')}</PlayoffOddsLink> }]
                    : []),
                { key: 'pa', label: 'PA', align: 'right', hideBelow: 'md', render: (r) => fmt(seasonById[r.rosterId].pa, 1) },
                {
                  key: 'ap',
                  label: 'All-play',
                  align: 'right',
                  render: (r) => `${fmt(seasonById[r.rosterId].allPlayWins, 0)}-${fmt(seasonById[r.rosterId].allPlayLosses, 0)}`,
                },
                { key: 'xw', label: 'Earned W', align: 'right', hideBelow: 'md', title: 'Wins the scores earned, by all-play', render: (r) => fmt(seasonById[r.rosterId].expectedWins, 1) },
                { key: 'luck', label: 'Luck', align: 'right', hideBelow: 'md', render: (r) => <Num value={seasonById[r.rosterId].luck} signed /> },
                { key: 'streak', label: 'Strk', align: 'right', hideBelow: 'md', render: (r) => seasonById[r.rosterId].streak || '–' },
                {
                  // The last five results, as the old teams list showed them (the streak alone hides a W-L-W-L run).
                  key: 'form',
                  label: 'Last 5',
                  hideBelow: 'lg',
                  render: (r) => (
                    <span className="flex gap-0.5" role="img" aria-label={(seasonById[r.rosterId]?.weeks ?? []).slice(-5).map((w) => w.result ?? '–').join(' ')}>
                      {(seasonById[r.rosterId]?.weeks ?? []).slice(-5).map((w) => (
                        <span
                          key={w.week}
                          aria-hidden
                          title={`Week ${w.week}: ${w.result ?? '–'} ${fmt(w.points)}–${fmt(w.opponentPoints)}`}
                          className={cx('flex size-4 items-center justify-center font-mono text-9 font-medium', w.result === 'W' ? 'bg-ff-pos/15 text-ff-pos' : w.result === 'L' ? 'bg-ff-neg/10 text-ff-neg' : 'bg-ff-sunken text-ff-muted')}
                        >
                          {w.result ?? '–'}
                        </span>
                      ))}
                    </span>
                  ),
                },
                // The power rank is the reveal's own news, so it waits with it.
                ...(held ? [] : [{ key: 'power', label: 'Power', align: 'right' as const, hideBelow: 'sm' as const, render: (r: { rosterId: number; seed: number }) => <span className="text-ff-muted">#{powerById[r.rosterId].rank}</span> }]),
              ]}
            />
          </Panel>
        </TabSection>

        <TabSection id="schedule" active={tab === 'schedule'}>
          <ScheduleGrid data={data} analysis={analysis} onTeam={onTeam} />
        </TabSection>
      </div>
    </>
  )
}

/** Seed probabilities from the season simulation, one row per team, plus the odds that matter. */
export const OddsGrid = ({ onTeam }: { onTeam?: (id: number) => void }) => {
  const { models, analysis, data } = useFantasy('models', 'analysis', 'data')
  const f = models.forecast!
  const n = analysis.teams.length
  const cut = Number(data.league.settings?.playoff_teams ?? 0)
  const rows = [...analysis.teams]
    .map((t) => ({ id: t.rosterId, mean: f.sim[t.rosterId].seeds.reduce((a, p, i) => a + p * i, 0) }))
    .sort((a, b) => a.mean - b.mean)
  return (
    <Panel title="Where each team finishes" pad={false} actions={<span>darker is likelier</span>}>
      <StickyScroll fade={false}>
        <table className="w-full border-separate border-spacing-0 text-12">
          <thead>
            <tr>
              <th className="ff-label ff-stick sticky inset-s-0 z-10 h-8 border-b border-ff-line bg-ff-panel px-3 text-start font-normal">
                <span className="ff-stick-name">team</span>
              </th>
              {Array.from({ length: n }, (_, i) => (
                <th key={i} data-col={`seed${i + 1}`} className={cx('ff-label h-8 w-11 border-b border-ff-line text-center font-normal', i + 1 === cut && 'border-e border-e-ff-line2')}>
                  {i + 1}
                </th>
              ))}
              {['wins', 'playoffs', 'bye', 'final', 'title'].map((k) => (
                <th key={k} data-col={k} className="ff-label h-8 border-b border-ff-line px-2 text-end font-normal">
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id }) => {
              const s = f.sim[id]
              return (
                <tr key={id} onClick={onTeam ? () => onTeam(id) : undefined} className="hover:bg-ff-raised">
                  <td className="ff-stick sticky inset-s-0 z-1 h-8 border-b border-ff-line/60 bg-ff-panel px-3">
                    <span className="ff-stick-name">
                      <span className="flex max-w-[180px]">
                        <TeamName id={id} avatar={false} />
                      </span>
                    </span>
                  </td>
                  {Array.from({ length: n }, (_, i) => {
                    const p = s.seeds[i + 1] ?? 0
                    return (
                      <td
                        key={i}
                        title={`${analysis.teamById[id].name}: ${odds(p)} to finish ${i + 1}`}
                        className={cx('num h-8 border-b border-ff-line/60 text-center text-10.5', p >= 0.25 ? 'text-ff-panel' : p >= 0.02 ? 'text-ff-text2' : 'text-ff-muted/50', i + 1 === cut && 'border-e border-e-ff-line2')}
                        style={{ background: probShade(p) }}
                      >
                        {p >= 0.005 ? chance(p).replace('%', '') : '·'}
                      </td>
                    )
                  })}
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text2">{fmt(s.wins)}</td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text"><PlayoffOddsLink rosterId={s.rosterId}>{simOdds(s, 'playoffs')}</PlayoffOddsLink></td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text2">{simOdds(s, 'bye')}</td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text2">{simOdds(s, 'final')}</td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text">{simOdds(s, 'title')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </StickyScroll>
      <Footnote inset label="How to read the odds">
        <N>100%</N> and <N>0%</N> only once clinched. The rule after seed <N>{cut}</N> is the playoff line.
      </Footnote>
    </Panel>
  )
}

/** Remaining regular-season opponents, shaded by how strong each one is. */
const ScheduleGrid = ({ data, analysis, onTeam }: { data: LeagueData; analysis: Analysis; onTeam: (id: number) => void }) => {
  const { teams, powerById, myRosterId, teamById } = analysis
  const weeks = data.futureWeeks
  const short = (name: string) => (name.length > 9 ? `${name.slice(0, 8)}…` : name)
  const rows = [...teams].sort((a, b) => (powerById[b.rosterId].sos ?? 0) - (powerById[a.rosterId].sos ?? 0))
  const byWeek = useMemo(() => opponentsByWeek(data.matchupsByWeek, weeks), [data.matchupsByWeek, weeks])
  if (!weeks.length) return <Panel title="Schedule left">The regular season is over.</Panel>
  return (
    <Panel title="Schedule left, hardest first" pad={false}>
      <StickyScroll fade={false}>
        <table className="w-full border-separate border-spacing-0.5 text-11.5">
          <thead>
            <tr>
              <th className="ff-stick sticky inset-s-0 z-10 bg-ff-panel px-2 py-1.5 text-start font-mono text-10.5 font-normal uppercase tracking-wider text-ff-muted">
                <span className="ff-stick-name">Team</span>
              </th>
              <th data-col="avg" className="px-1 font-mono text-10.5 font-normal uppercase tracking-wider text-ff-muted">Avg</th>
              {weeks.map((w) => (
                <th key={w} data-col={`wk${w}`} className="px-1 font-mono text-10.5 font-normal text-ff-muted">
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const opps = byWeek[t.rosterId] ?? {}
              return (
                <tr key={t.rosterId}>
                  <td className="ff-stick sticky inset-s-0 z-10 bg-ff-panel px-2 py-1">
                    <span className="ff-stick-name">
                      <button onClick={() => onTeam(t.rosterId)} className={cx('block max-w-[140px] truncate text-start hover:underline', t.rosterId === myRosterId ? 'font-medium text-ff-accent' : 'text-ff-text')}>
                        {t.name}
                      </button>
                    </span>
                  </td>
                  <td className="num px-1 text-center text-ff-text">{fmt(powerById[t.rosterId].sos, 0)}</td>
                  {weeks.map((w) => {
                    const opp = opps[w]
                    if (opp == null) return <td key={w} className="h-8 rounded-1 bg-ff-sunken text-center text-ff-muted">–</td>
                    const score = powerById[opp]?.score ?? 50
                    return (
                      <td
                        key={w}
                        title={`Week ${w}: ${teamById[opp]?.name} (power ${fmt(score, 0)})`}
                        className={cx('h-8 min-w-16 rounded-1 px-1 text-center', opp === myRosterId ? 'font-medium text-ff-accent ring-1 ring-inset ring-ff-accent/60' : 'text-ff-text')}
                        // Scores bunch around 50 (a coin flip against an average team), so shade the 35–65 band across the full range.
                        style={{ background: `rgb(var(--ff-accent) / ${(0.06 + Math.max(0, Math.min(1, (score - 35) / 30)) * 0.55).toFixed(2)})` }}
                      >
                        {short(teamById[opp]?.name ?? '?')}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </StickyScroll>
      {/* The table's only key: on a narrow phone the badge takes a line of its own rather than squeezing the swatch. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-ff-line px-3 py-2 text-11 text-ff-muted">
        weaker
        <span className="h-2 w-28 shrink-0" style={{ background: 'linear-gradient(to right, rgb(var(--ff-accent) / 0.06), rgb(var(--ff-accent) / 0.61))' }} />
        stronger
        <Badge className="sm:ms-2">avg = opponents&apos; average power</Badge>
      </div>
    </Panel>
  )
}

export default PowerView
