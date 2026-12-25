import React, { useEffect, useMemo, useState } from 'react'
import type { Analysis } from '@/engine/analysis'
import { optimalLineup, type LineupPlayer } from '@/engine/lineup'
import { availabilityDrag } from '@/engine/scout'
import { providerName, type LeagueData } from '@/data/useLeagueData'
import { ContextNotes, contextReasons } from '@/shared/ui/ContextNotes'
import { useFantasy } from '@/shared/store/fantasy'
import PlayerName from '@/shared/ui/PlayerName'
import FreeAgentPick from '@/shared/ui/FreeAgentPick'
import { InsightMark } from '@/shared/ui/InsightMark'
import { pairSwaps } from '@/engine/swaps'
import ScoutReport, { scoutPlayers, useScout } from '@/shared/ui/ScoutReport'
import MovesPanel from '@/shared/ui/Moves'
import { NewsBlurb } from '@/shared/ui/PlayerNews'
import { useNews } from '@/shared/hooks/useNews'
import type { NewsItem } from '@/data/news'
import {
  Button,
  Empty,
  Num,
  PageHeader,
  Panel,
  REASON_MARK,
  Segmented,
  Stat,
  StatGrid,
  Swap,
  Table,
  TabSection,
  GridFill,
  Tabs,
  ago,
  cx,
  fmt,
  fmtSigned,
  luckNote,
  pct,
  rankFlag,
  simOdds,
  usePhone,
  type PageChange,
  type Reason,
  Footnote,
  Callout,
  ArrowIcon,
  BOX_LINE,
  WeekScore,
  TextButton,
  odds,
} from '@/shared/ds'
import { AskGm } from '@/features/assistant/AsgmButtons'
import { lastName, possessive } from '@/shared/lib/names'
import RosterTable, { type Basis } from '@/shared/ui/RosterTable'
import PlayoffOddsLink from '@/shared/ui/PlayoffOddsLink'
import { PlayoffStat } from '@/shared/ui/playoffs/Status'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import { useSlate } from '@/shared/hooks/useSlate'
import { boxScore, useWeekNow } from '@/shared/hooks/useWeekNow'
import { useOneGame } from '@/shared/hooks/useOneGame'
import { newsAgo } from '@/shared/lib/labels'
import { mean } from '@/shared/lib/num'

// Three questions, a page each. Overview: what to do now and why the team is where it is. Lineup: who starts this
// week, slot by slot, and how strong each slot is against the league. Roster: every player, bench and IR included,
// and what each is worth. Lineup and slots were once two pages over the same nine rows; they are one now.
type Sub = 'overview' | 'news' | 'lineup' | 'roster'
// Wide screens keep the news under Overview; on phones it is a page of its own.
const WIDE_SUBS: Sub[] = ['overview', 'lineup', 'roster']
const PHONE_SUBS: Sub[] = ['overview', 'news', 'lineup', 'roster']
const NO_IDS: string[] = []
/** "4–19": a player's bad week to his good week. */
const RangeText = ({ r }: { r: { low: number; high: number } }) => (
  <span className="num ms-1 text-11 text-ff-muted" title="A bad week to a good week">
    {fmt(r.low, 0)}–{fmt(r.high, 0)}
  </span>
)

/** Old page keys, kept so links to them still land: slot strength now lives in the lineup. */
const MOVED: Record<string, Sub> = { slots: 'lineup' }

/**
 * One player's news as a card on two columns: the portrait and each reason's square share the narrow one, and the
 * name, his line and every reason's words start on the same edge of the wide one.
 */
const NewsCard = ({ id, data, item }: { id: string; data: LeagueData; item?: NewsItem }) => {
  const players = data.players
  const why = contextReasons(data.context[id], players).slice(0, 3)
  const flagged = players[id].newsAt
  return (
    <div className="min-w-0 bg-ff-panel px-3 py-2.5">
      {/* With a headline the story is the news; without one, only that Sleeper flagged it. */}
      <PlayerName player={players[id]} id={id} size={24} sub={item ? undefined : flagged ? newsAgo(ago(flagged)) : undefined} />
      {item && <NewsBlurb item={item} className="mt-2 ps-8" />}
      {why.length ? (
        <ul className="mt-2 space-y-2">
          {why.map((r, i) => {
            const m = REASON_MARK[r.tone ?? 'neutral']
            return (
              <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-2">
                {/* 18px square on the label's 18px line, centred under the portrait. */}
                <span className={cx('flex size-[18px] items-center justify-center justify-self-center font-mono text-12 font-semibold leading-none', m.cls)}>
                  <span aria-hidden>{m.glyph}</span>
                  {m.sr && <span className="sr-only">{m.sr}</span>}
                </span>
                <span className="min-w-0">
                  <span className="block text-12.5 font-medium leading-18 text-ff-text">{r.label}</span>
                  <span className="mt-0.5 block text-12 leading-[1.45] text-ff-text2">{r.text}</span>
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="mt-1.5 ps-8 text-12 leading-[1.45] text-ff-muted">No status or role change yet.</p>
      )}
    </div>
  )
}

const MeView = ({
  data,
  analysis,
  sub,
  onSub,
  onTeam,
}: {
  data: LeagueData
  analysis: Analysis
  sub: string | null
  onSub: PageChange
  onTeam: (id: number) => void
}) => {
  // Phones get a page per section. A phone-only key opened on a wide screen (or a link to a section with
  // nothing in it, like news on a quiet day) lands on Overview, which holds it there.
  const stacked = usePhone()
  const { openPlayer, models, core } = useFantasy('openPlayer', 'models', 'core')
  const myOdds = analysis.myRosterId != null ? models.forecast?.sim[analysis.myRosterId] : undefined
  const po = usePlayoffs()
  const [basis, setBasis] = useState<Basis>('ahead')
  const [slotBasis, setSlotBasis] = useState<Basis>('ahead')
  const { myRosterId, teamById, needs, slots } = analysis
  const players = data.players
  const me = myRosterId != null ? teamById[myRosterId] : null
  const scout = useScout(myRosterId ?? -1)
  const scouted = useMemo(() => scoutPlayers(scout), [scout])
  // The week as played, for the lineup: each starter's game state, score and box score once he has kicked off.
  const { slate, proj: slateProj } = useSlate(data, core)
  const weekNow = useWeekNow(slate, slateProj)
  // Playoff mode: one game, win or go home. The lineup likeliest to win it, leaning on ceiling or floor.
  const one = useOneGame()

  // A link to a page that moved lands on its new home, in place rather than as a step to go Back to.
  const moved = sub != null ? MOVED[sub] : undefined
  useEffect(() => {
    if (moved) onSub(moved, { replace: true })
  }, [moved, onSub])

  // ---- This week's lineup against Sleeper's projections ----
  const lineupCheck = useMemo(() => {
    if (!me || !data.projections) return null
    const proj = data.projections
    const toLP = (ids: string[]): LineupPlayer[] => ids.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: proj[id] ?? 0 }))
    const starters = (me.roster.starters ?? []).filter((s) => s && s !== '0')
    const current = starters.reduce((a, id) => a + (proj[id] ?? 0), 0)
    const best = optimalLineup(slots, toLP(me.players))
    // One list of changes feeds the Lineup badge, the Overview stat and the table, so they cannot disagree.
    const plan = pairSwaps(slots, me.roster.starters ?? [], best.assignments)
    return { current, best: best.total, plan, changes: plan.count }
  }, [me, data.projections, players, slots])

  // ---- Fresh news: players on your roster Sleeper flagged in the day before the player file was pulled ----
  // The file refreshes once a day (Sleeper asks for no more), so the window is anchored to it rather than to now.
  const newsAsOf = useMemo(() => Object.values(players).reduce((a, p) => Math.max(a, p.newsAt ?? 0), 0), [players])
  // ESPN's headlines come on their own clock, so a player with a story from the last day counts even if Sleeper has not flagged him.
  const espn = useNews(me?.players ?? NO_IDS, players)
  const { fresh, stories } = useMemo(() => {
    const stories: Record<string, NewsItem> = {}
    if (!me) return { fresh: [] as string[], stories }
    const flagCut = newsAsOf - 24 * 3600_000
    const storyCut = Date.now() - 24 * 3600_000
    // When each player's news landed: his latest story if it is from the last day, else Sleeper's flag if that is.
    const landed: Record<string, number> = {}
    for (const id of me.players) {
      if (!players[id]) continue
      const story = espn[id]?.[0]
      if (story && story.at > storyCut) stories[id] = story
      const flag = newsAsOf && (players[id].newsAt ?? 0) > flagCut ? players[id].newsAt! : 0
      const at = Math.max(stories[id]?.at ?? 0, flag)
      if (at) landed[id] = at
    }
    return { fresh: Object.keys(landed).sort((a, b) => landed[b] - landed[a]), stories }
  }, [me, players, newsAsOf, espn])

  // ---- Headline numbers ----
  const kpis = useMemo(() => {
    if (!me || !data.horizon.length) return null
    const lineups = analysis.teams.map((t) => needs[t.rosterId]?.lineup ?? 0).sort((a, b) => b - a)
    const mine = needs[me.rosterId]?.lineup ?? 0
    const avg = mean(lineups)
    const hole = needs[me.rosterId]?.worstPos
    return { mine, rank: lineups.indexOf(mine) + 1, avg, drag: -availabilityDrag(data, analysis, me.players), hole, holePts: hole ? needs[me.rosterId].byPos[hole] : 0 }
  }, [me, data, analysis, needs])

  // ---- Slot strength: ahead (horizon) or to date (results), against the league ----
  const slotStrength = useMemo(() => {
    if (!me) return []
    if (slotBasis === 'ahead') {
      return (needs[me.rosterId]?.slots ?? []).map((s) => {
        const all = analysis.teams.map((t) => needs[t.rosterId]?.slots[s.index]?.pts ?? 0).sort((a, b) => b - a)
        return { mine: s.pts, league: s.leagueAvg, rank: all.findIndex((v) => v <= s.pts) + 1 }
      })
    }
    const weeks = data.valueWeeks
    if (!weeks.length) return []
    const perTeam = analysis.teams.map((t) => {
      const sums = slots.map(() => 0)
      for (const w of weeks) {
        const pts = data.weekPoints[w] ?? {}
        optimalLineup(slots, t.players.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: pts[id] ?? 0 }))).assignments.forEach((p, i) => (sums[i] += p?.pts ?? 0))
      }
      return { rosterId: t.rosterId, avg: sums.map((x) => x / weeks.length) }
    })
    const mineRow = perTeam.find((t) => t.rosterId === me.rosterId)!
    return slots.map((_, i) => {
      const all = perTeam.map((t) => t.avg[i]).sort((a, b) => b - a)
      return { mine: mineRow.avg[i], league: mean(all), rank: all.findIndex((v) => v <= mineRow.avg[i]) + 1 }
    })
  }, [me, slotBasis, needs, analysis.teams, data.valueWeeks, data.weekPoints, slots, players])

  // ---- The lineup as set, slot by slot, each with the swap it needs and how strong the slot is ----
  const lineupRows = useMemo(() => {
    if (!me) return []
    const set = me.roster.starters ?? []
    // Each slot whose starter the projected best lineup sits gets the incoming player who is eligible for that slot.
    // A change that needs players moved between slots has no single slot to sit in: it is noted on the slot the best
    // lineup seats him in, and the starter it sits is flagged, so every change still shows on a row.
    const plan = lineupCheck?.plan
    const swapAt = new Map(plan?.swaps.map((w) => [w.slot, w.in]))
    const shiftAt = new Map(plan?.unplaced.map((u) => [u.slot, u.id]))
    const sitAt = new Set(plan?.stuck.map((x) => x.slot))
    return slots.map((slot, i) => {
      const id = set[i] && set[i] !== '0' ? set[i] : null
      const swap = swapAt.get(i) ?? null
      const shift = shiftAt.get(i) ?? null
      const sit = sitAt.has(i)
      return { i, slot: slot.name.replace('SUPER_FLEX', 'SF'), eligible: slot.eligible, id, swap, shift, sit, flag: !!(swap || shift || sit), strength: slotStrength[i] }
    })
  }, [me, slots, lineupCheck, slotStrength])

  if (!me) {
    return (
      <>
        <PageHeader title="My team" />
        <div className="ff-page-body">
          <Empty title="You’re not in this league">Pick one of your leagues from the menu.</Empty>
        </div>
      </>
    )
  }
  const season = analysis.seasonById[me.rosterId]
  const pages = (stacked ? PHONE_SUBS : WIDE_SUBS).filter((k) => (k === 'news' ? !!fresh.length : true))
  const want = moved ?? sub
  const tab: Sub = pages.includes(want as Sub) ? (want as Sub) : 'overview'
  const proj = data.projections
  const week = data.projectionWeek ?? data.horizon[0]?.week
  // This week's lineup once its games have started: scores and box scores beside the projections.
  const weekOn = weekNow.started && week === slate.week
  const played = (id: string | null) => {
    const w = weekOn && id ? weekNow.of(id) : null
    return w && w.kind !== 'proj' ? boxScore(w.line, players[id!]?.pos ?? '').join(' · ') || null : null
  }
  const swaps = lineupRows.filter((r) => r.swap)
  // A start the projections barely separate: the starter and the bench player who could take his slot, within a point.
  // Only those get an Ask GM; a clear call needs no second opinion.
  const surname = (id: string) => (players[id] ? lastName(players[id].name) : id)
  const closeCall = (() => {
    if (!proj || weekOn) return null
    const set = new Set(lineupRows.map((r) => r.id).filter(Boolean))
    const bench = me.players.filter((id) => !set.has(id) && players[id] && (proj[id] ?? 0) > 0)
    let best: { start: string; bench: string; gap: number } | null = null
    for (const r of lineupRows) {
      if (!r.id || r.swap || r.shift) continue
      for (const b of bench) {
        if (!players[b].fpos.some((f) => r.eligible.includes(f))) continue
        const gap = (proj[r.id] ?? 0) - (proj[b] ?? 0)
        if (gap >= 0 && gap < 1 && (!best || gap < best.gap)) best = { start: r.id, bench: b, gap }
      }
    }
    return best
  })()
  const lineupCtx = week != null ? { view: 'me/overview', label: `Your lineup, wk ${week}`, focus: { kind: 'lineup' as const, rosterId: me.rosterId, week, label: `Week ${week} lineup` } } : undefined
  const shifts = lineupRows.filter((r) => r.shift)
  // Every change the best lineup makes, whether or not it fits one slot: the one number the badge and the stat share.
  const changes = lineupCheck?.changes ?? 0
  const n = analysis.teams.length

  // Where it goes, said on the button: the team's page under Teams, as the rest of the league sees it.
  const teamPageTitle = 'Your team as the rest of the league sees it, under Teams'
  const teamLink = (
    <Button size="sm" variant="outline" onClick={() => onTeam(me.rosterId)} title={teamPageTitle}>
      Open team page
      <ArrowIcon size={12} />
    </Button>
  )
  // On a phone it closes the Overview page: a full-width action, as a sheet's footer action is there, naming the team.
  const teamLinkWide = (
    <Button variant="outline" onClick={() => onTeam(me.rosterId)} title={teamPageTitle} className="w-full justify-between! gap-3 px-3!">
      <span className="min-w-0 truncate">
        Open <span className="font-medium">{possessive(me.name)}</span> team page
      </span>
      <ArrowIcon size={14} className="text-ff-text2" />
    </Button>
  )

  const newsPanel = fresh.length > 0 ? (
    <Panel title="Recent news on your roster" actions={<span>{Object.keys(stories).length ? 'headlines from ESPN' : `updated ${ago(newsAsOf)} ago`}</span>} pad={false}>
      <div className="grid grid-cols-1 gap-px bg-ff-line/60 sm:grid-cols-2 2xl:grid-cols-3">
        {fresh.map((id) => (
          <NewsCard key={id} id={id} data={data} item={stories[id]} />
        ))}
        <GridFill n={fresh.length} wide="2xl" />
      </div>
      <Footnote inset label="About the news">
        {Object.keys(stories).length
          ? `For a player without a headline, read the news in ${providerName(data.provider)}.`
          : `ESPN's headlines didn't load. Read the news in ${providerName(data.provider)}.`}{' '}
        Select a name to set your read.
      </Footnote>
    </Panel>
  ) : null

  const lineupPanel = (
    <Panel
      title={`Week ${week ?? ''} lineup`}
      pad={false}
      actions={
        <Segmented
          size="sm"
          value={slotBasis}
          onChange={setSlotBasis}
          options={[
            { key: 'ahead', label: 'Ahead', title: 'Rest of season' },
            { key: 'todate', label: 'To date', title: 'Season so far' },
          ]}
        />
      }
    >
      {lineupCheck &&
        (changes ? (
          <div className="border-b border-ff-line">
            <Callout kind="insight" variant="bare">
              <ul className="space-y-0.5 text-ff-text">
                {swaps.map((r) => {
                  // Within a point and a half, the projections alone don't settle it: worth a second opinion.
                  const close = r.id && proj ? Math.abs((proj[r.swap!] ?? 0) - (proj[r.id] ?? 0)) < 1.5 : false
                  return (
                    <li key={r.i}>
                      Start {players[r.swap!]?.name} <span className="num text-ff-text2">{fmt(proj?.[r.swap!])}</span>
                      {r.id ? (
                        <>
                          {' '}over {players[r.id]?.name} <span className="num text-ff-text2">{fmt(proj?.[r.id])}</span>
                        </>
                      ) : (
                        <> in the empty {r.slot} slot</>
                      )}
                      {close && r.id && (
                        <AskGm
                          // Inline beside the call it asks about; its overhang past the 18px line (24px capsule, 28px on
                          // phones) taken back in margin, so every line of the list keeps the same rhythm.
                          className="my-[-3px] ms-2 align-[1px] max-md:my-[-5px]"
                          prompt={`Start ${players[r.swap!]?.name} or ${players[r.id]?.name} at ${r.slot} in week ${week}? They project ${fmt(proj?.[r.swap!])} and ${fmt(proj?.[r.id])}.`}
                          context={lineupCtx}
                        />
                      )}
                    </li>
                  )
                })}
                {shifts.map((r) => (
                  <li key={`shift-${r.i}`}>
                    Start {players[r.shift!]?.name} <span className="num text-ff-text2">{fmt(proj?.[r.shift!])}</span> at {r.slot}, moving other starters to fit
                  </li>
                ))}
              </ul>
            </Callout>
          </div>
        ) : (
          <div className="flex items-center gap-2 border-b border-ff-line px-3 py-2 text-12.5 text-ff-pos">
            <span className="size-1.5 shrink-0 bg-ff-pos" />
            Your lineup is already the best one.
          </div>
        ))}
      {one?.lean && (
        <p className="border-b border-ff-line px-3 py-2 text-12.5 text-ff-text2">
          <span className="num font-medium text-ff-text">{odds(one.p)}</span> to win vs <span className="text-ff-text">{analysis.teamById[one.opponent]?.name}</span>: lean on <span className="font-medium text-ff-text">{one.lean}</span>.
        </p>
      )}
      {closeCall && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-ff-line px-3 py-2 text-12.5 text-ff-text2">
          <span className="ff-label text-ff-warn!">Close call</span>
          <span className="min-w-0">
            {surname(closeCall.start)} <span className="num text-ff-text">{fmt(proj?.[closeCall.start])}</span>
            {one && <RangeText r={one.range(closeCall.start)} />} over {surname(closeCall.bench)} <span className="num text-ff-text">{fmt(proj?.[closeCall.bench])}</span>
            {one && <RangeText r={one.range(closeCall.bench)} />}
          </span>
          <AskGm
            className="ms-auto"
            prompt={`${players[closeCall.start]?.name} or ${players[closeCall.bench]?.name} this week? The projections have them ${fmt(proj?.[closeCall.start])} to ${fmt(proj?.[closeCall.bench])}.${one ? ` It's a playoff game and I'm ${odds(one.p)} to win.` : ''}`}
            context={lineupCtx}
          />
        </div>
      )}
      <Table
        dense
        rows={lineupRows}
        rowKey={(r) => r.i}
        columns={[
          { key: 'slot', label: 'Slot', render: (r) => <span className="font-mono text-11 text-ff-text2">{r.slot}</span> },
          {
            key: 'who',
            label: 'Starter',
            sticky: true,
            render: (r) => (
              <div className="min-w-0">
                {r.id ? (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <PlayerName player={players[r.id]} id={r.id} size={22} className="min-w-0" />
                    {r.flag && <InsightMark />}
                  </span>
                ) : r.flag ? (
                  <span className="flex items-center gap-1.5 text-ff-muted">
                    empty <InsightMark />
                  </span>
                ) : (
                  <FreeAgentPick eligible={r.eligible} week={week} />
                )}
                {/* The swap, under the man it replaces: on the portrait's right edge, so it reads as part of his row. */}
                {r.swap && (
                  <div className="mt-1 whitespace-normal ps-[30px] text-11.5 leading-tight text-ff-text2">
                    Start{' '}
                    <TextButton tone="ink" onClick={() => openPlayer(r.swap!)}>
                      {players[r.swap]?.name ?? r.swap}
                    </TextButton>{' '}
                    instead
                    {proj && (
                      <>
                        ,{' '}
                        <Num value={(proj[r.swap] ?? 0) - (r.id ? (proj[r.id] ?? 0) : 0)} signed />
                      </>
                    )}
                  </div>
                )}
                {!r.swap && r.shift && (
                  <div className="mt-1 whitespace-normal ps-[30px] text-11.5 leading-tight text-ff-text2">
                    Start{' '}
                    <TextButton tone="ink" onClick={() => openPlayer(r.shift!)}>
                      {players[r.shift]?.name ?? r.shift}
                    </TextButton>{' '}
                    here, moving other starters to fit
                  </div>
                )}
                {!r.swap && !r.shift && r.sit && <div className="mt-1 whitespace-normal ps-[30px] text-11.5 leading-tight text-ff-text2">Bench him: another starter fills the slot</div>}
                {played(r.id) && (
                  <div className={cx('mt-0.5 w-0 min-w-full whitespace-normal ps-[30px] md:truncate', BOX_LINE)} title={played(r.id)!}>
                    {played(r.id)}
                  </div>
                )}
              </div>
            ),
          },
          ...(proj
            ? [
                {
                  key: 'pts',
                  label: weekOn ? 'Pts' : 'Proj',
                  align: 'right' as const,
                  title: weekOn ? `Week ${week} score` : `Projected for week ${week}`,
                  render: (r: (typeof lineupRows)[number]) => {
                    if (!r.id) return null
                    const w = weekOn ? weekNow.of(r.id) : null
                    return <WeekScore s={w ?? { kind: 'proj', value: proj[r.id] ?? 0, proj: proj[r.id] ?? 0 }} short={stacked} />
                  },
                },
              ]
            : []),
          ...(one && !weekOn
            ? [
                {
                  key: 'range',
                  label: 'Range',
                  align: 'right' as const,
                  hideBelow: 'lg' as const,
                  title: 'A bad week to a good week (20th to 80th percentile)',
                  render: (r: (typeof lineupRows)[number]) => (r.id ? <span className="num text-ff-text2">{fmt(one.range(r.id).low, 0)}–{fmt(one.range(r.id).high, 0)}</span> : null),
                },
              ]
            : []),
          { key: 'ctx', label: '', hideBelow: 'lg', render: (r) => (r.id ? <ContextNotes context={data.context[r.id]} players={players} max={1} /> : null) },
          {
            key: 'mine',
            label: 'Best/wk',
            align: 'right',
            hideBelow: 'sm',
            title: slotBasis === 'ahead' ? 'Points a week your best lineup gets from this slot, rest of season' : 'Points a week your best lineup got from this slot, season so far',
            render: (r) => fmt(r.strength?.mine),
          },
          { key: 'lg', label: 'League', align: 'right', hideBelow: 'md', title: 'The same slot on an avg team', render: (r) => fmt(r.strength?.league) },
          { key: 'gap', label: 'vs lg', align: 'right', title: 'Your slot against the league avg', sort: (r) => (r.strength ? r.strength.mine - r.strength.league : 0), render: (r) => (r.strength ? <Num value={r.strength.mine - r.strength.league} signed /> : null) },
          {
            key: 'rank',
            label: 'Rank',
            title: "Your slot's rank in the league",
            align: 'right',
            sort: (r) => -(r.strength?.rank ?? 99),
            render: (r) => (r.strength ? <span className={cx(r.strength.rank <= 3 ? 'text-ff-pos' : r.strength.rank > n - 3 ? 'text-ff-neg' : 'text-ff-text2')}>{r.strength.rank}/{n}</span> : null),
          },
        ]}
      />
      <Footnote inset label="About the lineup">
        Starters as set in {providerName(data.provider)}. The last columns rate each slot as your best lineup fills it, against the rest of the league.
      </Footnote>
    </Panel>
  )

  const rosterPanel = (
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
      {/* The scouting line, so the players it is built on can be marked where they stand in the roster. */}
      {scout.summary && (
        <div className="border-b border-ff-line">
          <Callout kind="insight" variant="bare">
            <span className="text-13 text-ff-text">{scout.summary}</span>
          </Callout>
        </div>
      )}
      <Swap k={basis}>
        <RosterTable data={data} analysis={analysis} rosterId={me.rosterId} basis={basis} marked={scouted} />
      </Swap>
    </Panel>
  )

  return (
    <>
      {/* On a wide screen the link sits beside the title; on a phone it would be a row of its own under the tabs on
          every page, so it closes the Overview page instead. */}
      <PageHeader
        title={me.name}
        actions={stacked ? undefined : teamLink}
        tabs={
          <Tabs<Sub>
            requested={want}
            value={tab}
            onChange={onSub}
            stacked={stacked}
            items={[
              { key: 'overview', label: 'Overview' },
              ...(stacked && newsPanel ? [{ key: 'news' as Sub, label: 'News', count: fresh.length }] : []),
              { key: 'lineup', label: 'Lineup', mark: changes ? `${changes} swap${changes === 1 ? '' : 's'}` : undefined },
              { key: 'roster', label: 'Roster', count: me.players.length },
            ]}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        <TabSection id="overview" active={tab === 'overview'}>
          {kpis && (
            <StatGrid>
              <Stat
                label="Lineup strength"
                value={fmt(kpis.mine)}
                unit="pts/wk"
                flag={rankFlag(kpis.rank, n)}
                hint={`Your best lineup's projected points a week, rest of season. League avg ${fmt(kpis.avg)} (${fmtSigned(kpis.mine - kpis.avg, 1)}).`}
              />
              <Stat label="Injury cost" value={fmtSigned(-kpis.drag, 1)} unit="pts/wk" tone={kpis.drag > 1.5 ? 'neg' : undefined} hint="Points a week your lineup loses to games its players are expected to miss." />
              <Stat
                label="Biggest hole"
                value={kpis.hole ?? '–'}
                tone={kpis.hole ? 'warn' : undefined}
                vs={kpis.hole ? { d: -kpis.holePts, ref: 'vs avg' } : undefined}
                hint={kpis.hole ? `An avg ${kpis.hole} would add ${fmt(kpis.holePts, 1)} pts/wk to your lineup.` : undefined}
              />
              <Stat
                label="All-play"
                value={pct(season.allPlayPct)}
                meter={season.allPlayPct}
                hint={`Your win rate if you played every team every week.${Math.abs(season.luck) >= 0.5 ? ` Your record has ${fmt(Math.abs(season.luck), 1)} ${season.luck > 0 ? 'more' : 'fewer'} wins than your scoring earned.` : ''}`}
                {...luckNote(season.luck, true)}
              />
              {lineupCheck ? (
                <Stat
                  label="Best lineup"
                  value={fmt(lineupCheck.best)}
                  unit="pts"
                  vs={changes && lineupCheck.best - lineupCheck.current >= 0.05 ? { d: lineupCheck.best - lineupCheck.current, ref: `with ${changes} swap${changes === 1 ? '' : 's'}` } : undefined}
                  sub={changes ? undefined : 'no swaps'}
                  hint={`Your best lineup's projected points in week ${data.projectionWeek}${changes ? `, against ${fmt(lineupCheck.current)} as set` : ', as set'}.`}
                />
              ) : (
                <Stat label="Points per game" value={fmt(season.ppg)} unit="pts" />
              )}
              {po.set ? <PlayoffStat rosterId={me.rosterId} /> : myOdds && <Stat label="Playoff odds" value={<PlayoffOddsLink>{simOdds(myOdds, 'playoffs')}</PlayoffOddsLink>} meter={myOdds.playoffs} sub={`title ${simOdds(myOdds, 'title')}`} />}
            </StatGrid>
          )}
          <MovesPanel rosterId={me.rosterId} />
          <ScoutReport scout={scout} mine />
          {!stacked && newsPanel}
          {stacked && teamLinkWide}
        </TabSection>
        {stacked && (
          <TabSection id="news" active={tab === 'news'}>
            {newsPanel}
          </TabSection>
        )}
        <TabSection id="lineup" active={tab === 'lineup'}>
          {lineupPanel}
        </TabSection>
        <TabSection id="roster" active={tab === 'roster'}>
          {rosterPanel}
        </TabSection>
      </div>
    </>
  )
}

export default MeView
