import React, { useMemo, useState } from 'react'
import type { Analysis } from '@/engine/analysis'
import type { LeagueData } from '@/data/useLeagueData'
import { ProjectionChart } from '@/shared/ui/charts'
import { useFantasy } from '@/shared/store/fantasy'
import PlayerName from '@/shared/ui/PlayerName'
import FreeAgentPick from '@/shared/ui/FreeAgentPick'
import ScoutReport, { scoutPlayers, useScout } from '@/shared/ui/ScoutReport'
import TeamName from '@/shared/ui/TeamName'
import {
  Avatar,
  Badge,
  Dropdown,
  Num,
  PageHeader,
  Panel,
  Segmented,
  Stat,
  StatGrid,
  Swap,
  Table,
  TabSection,
  type PageChange,
  Tabs,
  usePhone,
  fmt,
  fmtSigned,
  luckNote,
  pct,
  Footnote,
  ChevronIcon,
} from '@/shared/ds'
import RosterTable, { type Basis } from '@/shared/ui/RosterTable'
import { MineTag } from '@/shared/ui/AvailabilityChip'

// Phones get a page per section, so the team's summary (figures, scout) is a page of its own there.
// Wide screens show it above the tabs, and a link to the phone-only page lands on the roster.
type Inner = 'overview' | 'roster' | 'results' | 'slots'
const INNERS: Inner[] = ['overview', 'roster', 'results', 'slots']

type TeamsProps = { data: LeagueData; analysis: Analysis; sub: string | null; page: string | null; onPage: PageChange; onTeam: (id: number | null) => void }

/** A team's own page under Teams (#teams/3/results). The teams list itself is the Teams page's tabs (PowerView). */
const TeamsView = ({ data, analysis, sub, page, onPage, onTeam }: TeamsProps) => {
  const requested = sub ? Number(sub) : NaN
  if (!analysis.teamById[requested]) return null
  return <TeamPage data={data} analysis={analysis} rosterId={requested} page={page} onPage={onPage} onTeam={onTeam} />
}

/** One team in full: roster, results and lineup slots, with a switcher to move between teams. */
const TeamPage = ({ data, analysis, rosterId, page, onPage, onTeam }: Omit<TeamsProps, 'sub'> & { rosterId: number }) => {
  const { teamById, seasonById, powerById, myRosterId, needs } = analysis
  const team = teamById[rosterId]
  const season = seasonById[rosterId]
  const power = powerById[rosterId]
  // The page within the team lives in the route after the team (#teams/3/results). Null: the default for the screen.
  const inner = INNERS.find((k) => k === page) ?? null
  const stacked = usePhone()
  const tab: Inner = stacked ? inner ?? 'overview' : !inner || inner === 'overview' ? 'roster' : inner
  const [basis, setBasis] = useState<Basis>('ahead')
  // The players the scouting line is built on, marked where they stand in the roster.
  const scout = useScout(rosterId)
  const scouted = useMemo(() => scoutPlayers(scout), [scout])
  const players = data.players
  const { models } = useFantasy('models')
  const expected = models.expectedPast[rosterId] ?? {}
  const ahead = models.forecast?.byId[rosterId]?.byWeek ?? {}
  const chartWeeks = [...data.regularWeeks, ...data.futureWeeks.filter((w) => ahead[w] != null)]
  const scored: Record<number, number> = Object.fromEntries(season.weeks.map((w) => [w.week, w.points]))

  // The league's averages, so each figure reads as above or below.
  const league = useMemo(() => {
    const all = analysis.teams.map((t) => seasonById[t.rosterId]).filter((x) => x && x.games > 0)
    const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
    return { ppg: mean(all.map((x) => x.ppg)), eff: mean(all.map((x) => x.efficiency)), lineup: mean(analysis.teams.map((t) => needs[t.rosterId]?.lineup ?? 0).filter((x) => x > 0)) }
  }, [analysis.teams, seasonById, needs])

  // Teams in power order, for the switcher and prev/next.
  const order = [...analysis.teams].sort((a, b) => (powerById[a.rosterId]?.rank ?? 99) - (powerById[b.rosterId]?.rank ?? 99))
  const at = order.findIndex((t) => t.rosterId === rosterId)
  const step = (d: number) => onTeam(order[(at + d + order.length) % order.length].rosterId)
  // In the header on wide screens; on phones its own full-width row above the page, where the top bar names the section.
  const switcher = (
    <div className="flex w-full items-center gap-1 md:w-auto">
      <button type="button" onClick={() => onTeam(null)} className="h-ctl-sm shrink-0 px-2 font-mono text-11 text-ff-text2 hover:bg-ff-raised hover:text-ff-text">
        <ChevronIcon dir="left" size={10} /> All teams
      </button>
      {/* One small control step, frame included: the steppers and the picker fill it. */}
      <span className="flex h-ctl-sm min-w-0 flex-1 items-stretch border border-ff-line bg-ff-panel md:flex-none">
        <button type="button" onClick={() => step(-1)} aria-label="Previous team" className="flex w-ctl-sm items-center justify-center border-e border-ff-line text-ff-muted hover:bg-ff-raised hover:text-ff-text">
          <ChevronIcon dir="left" />
        </button>
        <Dropdown
          label="Team"
          className="min-w-0 flex-1"
          // A block, so it sits at the frame's top rather than on a text line's baseline.
          buttonClassName="block"
          value={String(rosterId)}
          onChange={(v) => onTeam(Number(v))}
          options={order.map((t) => ({ value: String(t.rosterId), label: t.name, text: t.name, sub: `#${powerById[t.rosterId]?.rank ?? '–'} · ${seasonById[t.rosterId]?.wins ?? 0}-${seasonById[t.rosterId]?.losses ?? 0}` }))}
          menuClassName="inset-e-0! inset-s-auto! w-60"
          renderButton={(cur, open) => (
            <span className="flex h-[calc(var(--ff-ctl-sm)-2px)] w-full items-center gap-1.5 px-2 text-start text-12 text-ff-text hover:bg-ff-raised md:w-[190px]">
              <span className="min-w-0 flex-1 truncate">{cur?.label}</span>
              <ChevronIcon open={open} className="text-ff-muted" />
            </span>
          )}
        />
        <button type="button" onClick={() => step(1)} aria-label="Next team" className="flex w-ctl-sm items-center justify-center border-s border-ff-line text-ff-muted hover:bg-ff-raised hover:text-ff-text">
          <ChevronIcon dir="right" />
        </button>
      </span>
    </div>
  )

  return (
    <>
      <PageHeader
        mobileTitle
        meta={team.owner && team.owner !== team.name ? `@${team.owner}` : undefined}
        title={
          <span className="inline-flex items-center gap-2">
            <Avatar src={team.avatar} name={team.name} size={20} />
            {team.name}
            {rosterId === myRosterId && <MineTag short />}
          </span>
        }
        actions={stacked ? undefined : switcher}
        tabs={
          <>
            <Tabs<Inner>
              requested={page}
              value={tab}
              onChange={onPage}
              stacked={stacked}
              items={[
                ...(stacked ? [{ key: 'overview' as Inner, label: 'Overview' }] : []),
                { key: 'roster', label: 'Roster', count: team.players.length },
                { key: 'results', label: 'Results', count: season.weeks.length },
                { key: 'slots', label: 'Lineup slots' },
              ]}
            />
          </>
        }
      />
      <div className="ff-page-body ff-stack">
        {stacked && switcher}
        {(!stacked || tab === 'overview') && (
          <>
        <StatGrid>
          <Stat
            label="Power rank"
            value={`#${power.rank}`}
            unit={`of ${analysis.teams.length}`}
            flag={{ text: `power ${fmt(power.score, 0)}`, tone: power.score >= 55 ? 'pos' : power.score <= 45 ? 'neg' : 'muted' }}
            hint="Power: the chance to beat an avg team in a week; 50 is avg."
          />
          <Stat label="Record" value={`${season.wins}-${season.losses}${season.ties ? `-${season.ties}` : ''}`} sub={`all-play ${fmt(season.allPlayWins, 0)}-${fmt(season.allPlayLosses, 0)}`} hint="All-play: the record against every team, every week." />
          <Stat
            label="Points per game"
            value={fmt(season.ppg)}
            unit="pts"
            vs={league.ppg ? { d: season.ppg - league.ppg, ref: 'vs avg', title: `League avg ${fmt(league.ppg)}` } : undefined}
            hint={`Last 3 weeks: ${fmt(season.recentPpg)} a game.${league.ppg ? ` League avg ${fmt(league.ppg)}.` : ''}`}
          />
          <Stat label="Luck" value={fmtSigned(season.luck, 1)} unit="W" {...luckNote(season.luck)} hint="Wins above or below what the team's scoring earned." />
          <Stat
            label="Lineup efficiency"
            value={pct(season.efficiency)}
            vs={league.eff ? { d: (season.efficiency - league.eff) * 100, digits: 0, suffix: '%', ref: 'vs avg', title: `League avg ${pct(league.eff)}` } : undefined}
            hint="The share of the best lineup's points the team started."
          />
          <Stat
            label="Lineup strength"
            value={fmt(needs[rosterId]?.lineup)}
            unit="pts/wk"
            vs={needs[rosterId] && league.lineup ? { d: needs[rosterId].lineup - league.lineup, ref: 'vs avg', title: `League avg ${fmt(league.lineup)}` } : undefined}
            hint={`Best lineup's projected points a week, rest of season.${needs[rosterId]?.worstPos ? ` Thinnest at ${needs[rosterId].worstPos}.` : ''}`}
          />
        </StatGrid>

        {/* Your own moves to make are on My team; this page is your team as the league sees it. */}
        <ScoutReport rosterId={rosterId} scout={scout} mine={rosterId === myRosterId} />
          </>
        )}

        <TabSection id="roster" active={tab === 'roster'}>
          <Panel
            title="Roster"
            pad={false}
            actions={
              <Segmented
                size="sm"
                value={basis}
                onChange={setBasis}
                options={[
                  { key: 'ahead', label: 'Ahead', title: 'Rest of season' },
                  { key: 'todate', label: 'To date', title: 'Season to date' },
                ]}
              />
            }
          >
            <Swap k={basis}>
              <RosterTable data={data} analysis={analysis} rosterId={rosterId} basis={basis} marked={scouted} />
            </Swap>
          </Panel>
        </TabSection>

        <TabSection id="results" active={tab === 'results'}>
          <Panel title="Weekly results" pad={false} actions={<span>scored vs projected</span>}>
            {chartWeeks.length > 0 && (
              <div className="border-b border-ff-line px-2 pb-2 pt-3">
                <ProjectionChart weeks={chartWeeks} actual={chartWeeks.map((w) => scored[w] ?? null)} projected={chartWeeks.map((w) => expected[w] ?? ahead[w] ?? null)} />
                <div className="mt-1.5 px-1">
                  <Footnote label="How projected is figured">
                    Projected is the best lineup on pre-game projections, times how well this manager sets lineups. A bye or empty slot left in shows as a miss. Dashed weeks are ahead.
                  </Footnote>
                </div>
              </div>
            )}
            <Table
              rows={season.weeks}
              rowKey={(w) => w.week}
              defaultSort="week"
              defaultDesc={false}
              empty="No games played yet."
              columns={[
                { key: 'week', label: 'Wk', sort: (w) => w.week, render: (w) => <span className="num text-ff-muted">{w.week}</span> },
                {
                  key: 'res',
                  label: '',
                  render: (w) => <Badge tone={w.result === 'W' ? 'pos' : w.result === 'L' ? 'neg' : 'neutral'}>{w.result ?? '–'}</Badge>,
                },
                { key: 'opp', label: 'Opponent', sticky: true, render: (w) => (w.opponentId != null ? <TeamName id={w.opponentId} size={18} /> : <span className="text-ff-muted">bye</span>) },
                { key: 'score', label: 'Score', align: 'right', render: (w) => `${fmt(w.points)} – ${fmt(w.opponentPoints)}` },
                {
                  key: 'proj',
                  label: 'vs proj',
                  align: 'right',
                  hideBelow: 'sm',
                  title: 'Points over or under the pre-game projection',
                  sort: (w) => (expected[w.week] != null ? w.points - expected[w.week] : -999),
                  render: (w) => (expected[w.week] != null ? <Num value={w.points - expected[w.week]} signed /> : <span className="text-ff-muted">–</span>),
                },
                { key: 'margin', label: 'Margin', align: 'right', sort: (w) => w.points - (w.opponentPoints ?? 0), render: (w) => <Num value={w.points - (w.opponentPoints ?? 0)} signed /> },
                { key: 'opt', label: 'Best', align: 'right', hideBelow: 'sm', title: 'Best lineup that could have been started', render: (w) => fmt(w.optimalPoints) },
                { key: 'left', label: 'Benched', align: 'right', hideBelow: 'sm', title: 'Points left on the bench', render: (w) => <span className={w.optimalPoints - w.points > 10 ? 'text-ff-warn' : ''}>{fmt(w.optimalPoints - w.points)}</span> },
                {
                  key: 'ap',
                  label: 'All-play',
                  align: 'right',
                  hideBelow: 'md',
                  render: (w) => {
                    const others = (analysis.teamWeeks[w.week] ?? []).filter((t) => t.rosterId !== w.rosterId)
                    const wins = others.filter((t) => t.points < w.points).length
                    return `${wins}-${others.length - wins}`
                  },
                },
              ]}
            />
          </Panel>
        </TabSection>

        <TabSection id="slots" active={tab === 'slots'}>
          <Panel title="Lineup slots" actions={<span>pts/wk from here</span>} pad={false}>
            <Table
              rows={needs[rosterId]?.slots ?? []}
              rowKey={(s) => s.index}
              columns={[
                { key: 'slot', label: 'Slot', render: (s) => <span className="font-mono text-11 text-ff-text2">{s.slot.replace('SUPER_FLEX', 'SF')}</span> },
                { key: 'who', label: 'Starter', sticky: true, render: (s) => (s.starter ? <PlayerName player={players[s.starter]} id={s.starter} size={22} /> : <FreeAgentPick eligible={s.eligible} week={data.horizon[0]?.week} />) },
                { key: 'pts', label: 'Pts/wk', align: 'right', render: (s) => <span className="text-ff-text">{fmt(s.pts)}</span> },
                { key: 'lg', label: 'League', align: 'right', render: (s) => fmt(s.leagueAvg) },
                { key: 'gap', label: 'vs lg', align: 'right', render: (s) => <Num value={s.gap} signed /> },
              ]}
            />
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-ff-line px-3 py-2 text-11.5 text-ff-muted">
              <span>An avg starter would add a week:</span>
              {Object.entries(needs[rosterId]?.byPos ?? {})
                .sort((a, b) => b[1] - a[1])
                .map(([pos, v]) => (
                  <span key={pos}>
                    <span className="font-mono text-ff-text2">{pos}</span> <span className="num">{fmt(v)}</span>
                  </span>
                ))}
            </div>
          </Panel>
        </TabSection>
      </div>
    </>
  )
}

export default TeamsView
