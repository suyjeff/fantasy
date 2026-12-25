import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { SimTeam } from '@/engine/forecast'
import { seasonStories, simInputFor, simulateOnce, type Story, type Trace } from '@/engine/playoffSim'
import { useFantasy } from '@/shared/store/fantasy'
import { Bracket, CHAOS, Delta, Feed, Headline, Standings, setupKey } from './PlayoffLab'
import PlayoffOddsLink from '@/shared/ui/PlayoffOddsLink'
import TeamName from '@/shared/ui/TeamName'
import WhatIf from './WhatIf'
import { useLevers, usePlayoffPicks, useScenario } from './usePlayoffOdds'
import {
  Avatar,
  Button,
  Empty,
  Meter,
  PageHeader,
  Panel,
  Stat,
  StatGrid,
  TabSection,
  Tabs,
  cx,
  fmt,
  odds,
  probShade,
  reducedMotion,
  usePhone,
  type PageChange,
  HapticSwitch,
  Footnote,
  ChevronIcon,
} from '@/shared/ds'
import { haptic } from '@/shared/lib/haptics'
import { OddsGrid } from '@/features/power/PowerView'
import { usePlayoffs, type Playoffs } from '@/shared/hooks/usePlayoffs'
import { BracketBoard, OddsTable, type OddsCol } from '@/shared/ui/playoffs/BracketBoard'
import { ChampionBanner, PlayoffHome, PreviewCard, RecapLine } from './PlayoffBanner'
import { BowlStakes, FinalStandings, RoundGames, TitleOdds, TitleTrail } from './Road'
import { History } from './History'
import { StickyScroll } from '@/shared/shell/StickyScroll'
import { bowlName, onPath, type BGame, type Bracket as BracketT } from '@/engine/bracket'
import { whoIsIn, type BracketLayout } from '@/engine/bracketView'
import { shortRound } from '@/engine/playoffMode'

// What if is a page of its own on phones only; on wide screens it sits beside the race. Once the playoffs start the
// page is the bracket: the race and its tools are over.
type Sub = 'race' | 'whatif' | 'season' | 'seeds' | 'bracket' | 'history'
const SUBS: Sub[] = ['race', 'whatif', 'season', 'seeds', 'bracket', 'history']
const LIVE_SUBS: Sub[] = ['bracket', 'history']
const NONE: Record<string, number> = {}
/** The picks the paths sheet last sent here, once brought into view (so a later visit does not jump). */
let shownFor: unknown = null

/**
 * The playoff race, simulated. The race is everyone's odds from thousands of seasons played out; "What if" fixes
 * results in the weeks left and reruns the race as if they had happened; "Simulate" plays one season whole,
 * bracket and stories, under the same picks.
 */
const PlayoffsView = ({
  sub,
  onSub,
  bracketView = null,
  onBracketView,
}: {
  sub: string | null
  onSub: PageChange
  /** The bracket's saved view (prefs): a list of rounds or the mapped bracket; null, whichever fits. */
  bracketView?: BracketLayout | null
  onBracketView?: (v: BracketLayout) => void
}) => {
  const { data, models, analysis } = useFantasy('data', 'models', 'analysis')
  const stacked = usePhone()
  const po = usePlayoffs()
  const set = po.phase === 'playoffs' || po.phase === 'done'
  // ESPN has no past seasons to read.
  const past = data.provider !== 'espn'
  const subs = (set ? LIVE_SUBS : SUBS).filter((s) => s !== 'history' || past)
  const picked = subs.find((s) => s === sub) ?? (set ? 'bracket' : 'race')
  const tab: Sub = picked === 'whatif' && !stacked ? 'race' : picked
  const f = models.forecast ?? undefined
  const input = models.forecastInput
  const me = analysis.myRosterId
  const nPlayoff = Math.min(input.playoffTeams, analysis.teams.length)

  const [picks, setPicks] = usePlayoffPicks()
  const { locks, chaos, from } = picks
  const live = useScenario(f, locks, chaos, me)
  // Swings under your picks for the numbers; with nothing picked for the order, so the list holds still while you pick.
  const whatIfShown = tab === 'whatif' || (!stacked && tab === 'race')
  const current = useLevers(f, locks, chaos, me, whatIfShown)
  const untouchedLevers = useLevers(f, NONE, 'normal', me, whatIfShown)
  const baseline = (f?.sim ?? {}) as Record<number, SimTeam>
  const scenario = live.sim
  const pending = live.pending
  const nLocks = Object.keys(locks).length
  const tweaked = nLocks > 0 || chaos !== 'normal'
  const reset = () => setPicks({ locks: {}, chaos: 'normal', from: null })

  // Picks filled in from the paths sheet: show What if and focus it, since the button that sent you here went with
  // the sheet. On a phone What if is its own tab, so wait until it shows.
  useEffect(() => {
    if (!from || shownFor === picks || (stacked && tab !== 'whatif')) return
    shownFor = picks
    const el = document.getElementById('whatif')
    el?.focus({ preventScroll: true })
    if (!stacked) el?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [from, stacked, tab]) // eslint-disable-line react-hooks/exhaustive-deps

  // One season, played out on demand, with a running tally of how you did across the seasons played.
  const [run, setRun] = useState(0)
  const [trace, setTrace] = useState<{ t: Trace; stories: Story[]; setup: string } | null>(null)
  const [tally, setTally] = useState({ n: 0, in: 0, titles: 0 })
  const play = () => {
    if (!f) return
    const t = simulateOnce(simInputFor(f, { locks, chaos: CHAOS[chaos] }), Math.floor(Math.random() * 1e9))
    setTrace({ t, stories: seasonStories(t, me, 7), setup: setupKey(locks, chaos) })
    setRun((r) => r + 1)
    const mineRow = me != null ? t.standings.find((r) => r.rosterId === me) : null
    setTally((x) => ({ n: x.n + 1, in: x.in + (mineRow && mineRow.seed <= t.nPlayoff ? 1 : 0), titles: x.titles + (t.champion === me ? 1 : 0) }))
  }
  const stale = trace && trace.setup !== setupKey(locks, chaos)

  const rows = useMemo(
    () =>
      [...analysis.teams].map((t) => t.rosterId).sort((a, b) => (scenario[b]?.playoffs ?? 0) - (scenario[a]?.playoffs ?? 0) || (scenario[b]?.wins ?? 0) - (scenario[a]?.wins ?? 0)),
    [analysis.teams, scenario],
  )

  const view = { layout: bracketView, onLayout: onBracketView }
  if (set) return <PlayoffsLive po={po} sub={sub} tab={tab} past={past} onSub={onSub} stacked={stacked} view={view} />

  if (!f)
    return (
      <>
        <PageHeader title="Playoffs" />
        <div className="ff-page-body">
          <Empty title="No forecast yet">The race needs projections for the weeks ahead. Check back once they&apos;re out.</Empty>
        </div>
      </>
    )

  const mine: SimTeam | undefined = me != null ? scenario[me] : undefined
  const base: SimTeam | undefined = me != null ? baseline[me] : undefined
  const likelySeed = mine ? mine.seeds.indexOf(Math.max(...mine.seeds.slice(1))) : null
  const fav = [...rows].sort((a, b) => (scenario[b]?.title ?? 0) - (scenario[a]?.title ?? 0))[0]
  const bubble = rows.filter((id) => !scenario[id]?.clinch).sort((a, b) => Math.abs((scenario[a]?.playoffs ?? 0) - 0.5) - Math.abs((scenario[b]?.playoffs ?? 0) - 0.5))[0]
  const chaosLabel = { calm: 'calm luck', normal: '', chaos: 'chaos luck' }[chaos]

  // ---- The race: everyone's odds, the scenario's change against the model beside each. ----
  const race = (
    <Panel
      title="The race"
      pad={false}
      actions={pending || tweaked ? <span className={cx(pending && 'ff-pulse')}>{pending ? 'Updating' : 'with your picks'}</span> : undefined}
    >
      <p className="border-b border-ff-line px-3 py-2 text-12.5 leading-normal text-ff-text2">
        {fav != null && (
          <>
            <TeamName id={fav} avatar={false} plain className="font-medium" /> {(scenario[fav]?.title ?? 0) >= 0.25 ? 'is the clear title favorite' : 'leads an open title race'} at{' '}
            {odds(scenario[fav]?.title ?? 0)}.{' '}
          </>
        )}
        {bubble != null && (
          <>
            On the bubble: <TeamName id={bubble} avatar={false} plain className="font-medium" />, {odds(scenario[bubble]?.playoffs ?? 0)} to get in.
          </>
        )}
      </p>
      <StickyScroll fade={false}>
        <table className="w-full border-separate border-spacing-0 text-12">
          <thead>
            <tr className="ff-label">
              <th className="ff-stick sticky inset-s-0 z-10 h-7 border-b border-ff-line bg-ff-panel ps-3 pe-2 text-start font-normal">
                <span className="ff-stick-name">team</span>
              </th>
              <th data-col="seeds" className="hidden h-7 border-b border-ff-line px-2 text-start font-normal sm:table-cell" title="Chance of each finishing seed, 1 on the left">
                seed 1 → {analysis.teams.length}
              </th>
              <th data-col="wins" className="h-7 border-b border-ff-line px-2 text-end font-normal">wins</th>
              <th data-col="playoffs" className="h-7 border-b border-ff-line px-2 text-end font-normal">playoffs</th>
              <th data-col="title" className="h-7 border-b border-ff-line ps-2 pe-3 text-end font-normal">title</th>
            </tr>
          </thead>
          <tbody className={cx('transition-opacity', pending && 'opacity-70')}>
            {rows.map((id, i) => {
              const s = scenario[id]
              const b = baseline[id]
              return (
                <tr key={id} className={cx(i === nPlayoff - 1 && i < rows.length - 1 && 'ff-cut-row')}>
                  <td className="ff-stick sticky inset-s-0 z-1 h-8 border-b border-ff-line/60 bg-ff-panel ps-3 pe-2">
                    <span className="ff-stick-name">
                      <span className="flex max-w-[180px]">
                        <TeamName id={id} size={16} />
                      </span>
                    </span>
                  </td>
                  <td className="hidden h-8 border-b border-ff-line/60 px-2 sm:table-cell">
                    <span className="flex gap-px" aria-label={`Most likely seed ${s ? s.seeds.indexOf(Math.max(...s.seeds.slice(1))) : '–'}`}>
                      {(s?.seeds.slice(1) ?? []).map((p, k) => (
                        <span
                          key={k}
                          title={`${odds(p)} to finish ${k + 1}`}
                          className={cx('h-3.5 w-2.5 transition-colors', k + 1 === nPlayoff && 'me-[3px]')}
                          style={{ background: probShade(p) ?? 'rgb(var(--ff-line) / 0.5)' }}
                        />
                      ))}
                    </span>
                  </td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text2">{fmt(s?.wins)}</td>
                  <td className="h-8 whitespace-nowrap border-b border-ff-line/60 px-2 text-end">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <Meter value={s?.playoffs ?? 0} max={1} width={48} thin className="max-md:hidden" />
                      <span className="num w-10 text-end text-ff-text">{tweaked ? odds(s?.playoffs, s?.clinch) : <PlayoffOddsLink rosterId={id}>{odds(s?.playoffs, s?.clinch)}</PlayoffOddsLink>}</span>
                      {tweaked && <Delta v={(s?.playoffs ?? 0) - (b?.playoffs ?? 0)} />}
                    </span>
                  </td>
                  <td className="h-8 whitespace-nowrap border-b border-ff-line/60 ps-2 pe-3 text-end">
                    <span className="num inline-block w-10 text-end text-ff-text2">{odds(s?.title)}</span>
                    {tweaked && <Delta v={(s?.title ?? 0) - (b?.title ?? 0)} />}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </StickyScroll>
      <Footnote inset label="How to read the seeds">
        Teams above the dashed line make the playoffs. Darker seed cells are likelier.
        {tweaked ? ' Green and red show what your picks change.' : ''}
      </Footnote>
    </Panel>
  )

  // ---- What if: fix results in the weeks left. ----
  const whatIf = (
    <div id="whatif" tabIndex={-1} role="region" aria-label="What if" className="scroll-mt-4 outline-hidden">
      <WhatIf f={f} input={input} me={me} picks={picks} setPicks={setPicks} scenario={live} levers={current.levers} baseLevers={untouchedLevers.levers} refining={current.refining} />
    </div>
  )

  // ---- One season, played out whole. ----
  const season = (
    <Panel title="Simulate" pad={false} actions={trace ? <span className="num">season #{trace.t.seed.toString(36).toUpperCase()}</span> : <span>one of thousands</span>}>
      <div className="flex flex-wrap items-center gap-3 border-b border-ff-line px-3 py-2.5">
        <Button variant="primary" onClick={play} className="transition-colors">
          {trace ? 'Simulate again' : 'Simulate'}
        </Button>
        <span className="min-w-0 flex-1 text-12 text-ff-muted">
          {stale
            ? 'Your picks changed since this season. Simulate again to use them.'
            : `Plays every game left once, then the bracket${nLocks || chaosLabel ? `, with ${[nLocks ? `your ${nLocks} pick${nLocks === 1 ? '' : 's'}` : '', chaosLabel].filter(Boolean).join(' and ')}` : ''}. The odds average thousands of these.`}
        </span>
      </div>
      {trace && <Headline t={trace.t} run={run} tally={tally} />}
      {trace ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="border-b border-ff-line lg:border-b-0 lg:border-e">
            <div className="ff-label px-3 pb-1 pt-2.5">What happened</div>
            <Feed stories={trace.stories} run={run} />
          </div>
          <div className="min-w-0">
            <div className="ff-label px-3 pt-2.5">Bracket</div>
            <Bracket t={trace.t} run={run} />
            <div className="border-t border-ff-line">
              <div className="ff-label flex justify-between px-3 pb-1 pt-2.5">
                <span>Final standings</span>
                <span>
                  record, pts
                </span>
              </div>
              <Standings t={trace.t} />
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 px-3 py-8 text-center text-12.5 text-ff-muted">
          <span className="mx-auto flex gap-1" aria-hidden>
            {analysis.teams.slice(0, 6).map((t) => (
              <Avatar key={t.rosterId} src={t.avatar} name={t.name} size={24} />
            ))}
          </span>
          One simulated season: final standings, a bracket and what happened.
        </div>
      )}
    </Panel>
  )

  return (
    <>
      <PageHeader
        title="Playoffs"
        tabs={
          <Tabs<Sub>
            requested={sub}
            value={tab}
            onChange={onSub}
            stacked={stacked}
            items={[
              { key: 'race', label: 'The race', mark: !stacked && nLocks ? `${nLocks} picks` : undefined },
              ...(stacked ? [{ key: 'whatif' as const, label: 'What if', mark: nLocks ? `${nLocks} picks` : undefined }] : []),
              { key: 'bracket', label: 'Bracket' },
              { key: 'season', label: 'Simulate' },
              { key: 'seeds', label: 'Every seed' },
              ...(past ? [{ key: 'history' as const, label: 'Champions' }] : []),
            ]}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        <TabSection id="race" active={tab === 'race'}>
          {po.phase === 'preview' && <PreviewCard p={po} />}
          {po.phase === 'preview' && po.winners && (
            <Panel
              title="Bracket"
              pad={false}
              actions={
                <button type="button" onClick={() => onSub('bracket')} className="inline-flex h-ctl-sm items-center gap-1 font-sans text-12 text-ff-text2 hover:text-ff-text">
                  Full bracket
                  <ChevronIcon dir="right" size={10} />
                </button>
              }
            >
              <div className="ff-po-ground px-3 py-3">
                <BracketBoard b={po.winners} o={po.odds} compact note={whoIsIn(po.winners, true)} />
              </div>
            </Panel>
          )}
          {mine && me != null && (
            <StatGrid>
              <Stat
                label="Your playoff odds"
                value={tweaked ? odds(mine.playoffs, mine.clinch) : <PlayoffOddsLink>{odds(mine.playoffs, mine.clinch)}</PlayoffOddsLink>}
                meter={mine.playoffs}
                vs={tweaked && base ? { d: Math.round((mine.playoffs - base.playoffs) * 100), digits: 0, suffix: '%', ref: 'with your picks', title: `${odds(base.playoffs, base.clinch)} without them` } : undefined}
                sub={`on pace for ${fmt(mine.wins)} wins`}
              />
              <Stat label="Bye" value={odds(mine.bye)} hint="The chance to skip round one." />
              <Stat label="Title" value={odds(mine.title)} sub={`final ${odds(mine.final)}`} />
              <Stat label="Most likely seed" value={likelySeed ? `#${likelySeed}` : '–'} sub={likelySeed ? `${odds(mine.seeds[likelySeed])} of seasons` : undefined} />
            </StatGrid>
          )}
          {tweaked && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-ff-accent/40 bg-ff-accent/6 px-3 py-2 text-12.5 text-ff-text2">
              <span className="ff-label text-ff-accent!">Scenario</span>
              <span className="min-w-0 flex-1">
                {[nLocks ? `${nLocks} result${nLocks === 1 ? '' : 's'} picked` : '', chaosLabel].filter(Boolean).join(', ')}. Odds below assume these.
              </span>
              <Button size="sm" variant="ghost" onClick={reset} className="text-ff-text2! hover:text-ff-text!">
                Reset
              </Button>
            </div>
          )}
          <div className="ff-grid-gap grid grid-cols-1 items-start xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            {race}
            {!stacked && whatIf}
          </div>
        </TabSection>
        <TabSection id="whatif" active={tab === 'whatif'}>
          {whatIf}
        </TabSection>
        <TabSection id="season" active={tab === 'season'}>
          {season}
        </TabSection>
        <TabSection id="seeds" active={tab === 'seeds'}>
          <OddsGrid onTeam={() => {}} />
        </TabSection>
        <TabSection id="bracket" active={tab === 'bracket'}>
          {po.winners ? <BracketPanels po={po} {...view} /> : <Empty title="No bracket">This league has no playoffs set.</Empty>}
        </TabSection>
        <TabSection id="history" active={tab === 'history'}>
          <History />
        </TabSection>
      </div>
    </>
  )
}

/** Everyone's odds through the bracket: once it is set, played out from here; before, from the season's simulations. */
const useOddsCols = (po: Playoffs): OddsCol[] => {
  const { models } = useFantasy('models')
  const f = models.forecast
  const b = po.winners
  if (!b) return []
  const set = po.phase === 'playoffs' || po.phase === 'done'
  const outBy = (t: number) => {
    for (const rd of b.rounds) if (rd.games.some((g) => onPath(g) && g.loser === t)) return rd.index
    return null
  }
  const title: OddsCol = {
    key: 'title',
    label: 'title',
    get: (t) => ({
      p: po.title(t),
      settled: b.champion != null ? (b.champion === t ? 'in' : 'out') : set ? (outBy(t) != null ? 'out' : null) : f?.sim[t]?.clinch === 'out' ? 'out' : null,
    }),
  }
  if (set) {
    const reach = po.odds?.reach ?? {}
    // A round is settled for a team once it is placed in it, or once it is out before it.
    const placed = (t: number, r: number) => b.rounds[r].games.some((g) => onPath(g) && (g.a.team === t || g.b.team === t)) || (r === 0 && b.byes.includes(t))
    return [
      ...b.rounds
        // Only rounds still ahead: the one being played is settled for everyone.
        .filter((r) => r.index > po.round)
        .map<OddsCol>((r) => ({
          key: `r${r.index}`,
          label: shortRound(r.name),
          get: (t) => {
            const o = outBy(t)
            if (o != null && o < r.index) return { p: 0, settled: 'out' }
            return { p: reach[t]?.[r.index] ?? 0, settled: placed(t, r.index) ? 'in' : null }
          },
        })),
      title,
    ]
  }
  const reach = po.reach?.reach
  return [
    { key: 'in', label: 'playoffs', get: (t) => ({ p: f?.sim[t]?.playoffs ?? null, settled: f?.sim[t]?.clinch ?? null }) },
    ...(b.byes.length ? [{ key: 'bye', label: 'bye', get: (t: number) => ({ p: f?.sim[t]?.bye ?? null, settled: f?.sim[t]?.clinch === 'out' ? ('out' as const) : null }) }] : []),
    ...b.rounds
      .filter((r) => r.index > 0)
      .map<OddsCol>((r) => ({ key: `r${r.index}`, label: shortRound(r.name), get: (t) => ({ p: reach ? (reach[t]?.[r.index] ?? 0) : null, settled: f?.sim[t]?.clinch === 'out' ? 'out' : null }) })),
    title,
  ]
}

/**
 * The bracket and everyone's odds through it: before the playoffs, as the standings would seed it; during them, as
 * played. Where the league has a bowl, the tabs across the top are the panel's heading and the switch between them.
 */
const BracketPanels = ({ po, show = 'both', layout, onLayout }: { po: Playoffs; show?: 'both' | 'bracket' | 'odds'; layout?: BracketLayout | null; onLayout?: (l: BracketLayout) => void }) => {
  const { openTeam, openBracket } = useFantasy('openTeam', 'openBracket')
  // In the toilet bowl yourself, its bracket is the one shown first.
  const [side, setSide] = useState<'winners' | 'losers'>(() => (po.phase === 'playoffs' && po.mine.kind === 'missed' && po.losers ? 'losers' : 'winners'))
  const cols = useOddsCols(po)
  const ids = useId()
  const set = po.phase === 'playoffs' || po.phase === 'done'
  const b: BracketT | null = side === 'losers' && po.losers ? po.losers : po.winners
  if (!b || !po.winners) return null
  const o = side === 'losers' ? po.bowl : po.odds
  const open = (g: BGame) => openBracket?.(side, g.id)
  const rows = set ? po.order.filter((t) => po.winners!.seeds[t] != null) : [...po.order].sort((x, y) => (po.title(y) ?? 0) - (po.title(x) ?? 0) || po.order.indexOf(x) - po.order.indexOf(y))
  const bowlTab = bowlName(po.losers)
  const board = <BracketBoard b={b} o={o} live={po.live} onOpen={open} current={set && side === 'winners' ? po.round : undefined} layout={layout} onLayout={onLayout} note={whoIsIn(b, !set)} />
  return (
    <>
      {show !== 'odds' &&
        (po.losers ? (
          <section className="min-w-0 border border-ff-line bg-ff-panel" aria-label="Bracket">
            <BracketTabs
              ids={ids}
              value={side}
              onChange={setSide}
              tabs={[
                { key: 'winners', label: 'Title bracket' },
                { key: 'losers', label: bowlTab },
              ]}
            />
            <div role="tabpanel" id={`${ids}-panel`} aria-labelledby={`${ids}-${side}`} className="ff-po-ground px-3 pb-3 pt-2">
              {board}
            </div>
          </section>
        ) : (
          <Panel title="Bracket" pad={false}>
            <div className="ff-po-ground px-3 pb-3 pt-2">{board}</div>
          </Panel>
        ))}
      {show !== 'bracket' && cols.length > 0 && (
        <Panel title={set ? 'Odds from here' : 'Odds to reach each round'} pad={false}>
          <OddsTable rows={rows} cols={cols} seeds={set ? po.winners.seeds : Object.fromEntries(po.order.map((t, i) => [t, i + 1]))} onTeam={openTeam} />
        </Panel>
      )}
    </>
  )
}

type Side = 'winners' | 'losers'
/**
 * Tabs the width of the panel, in place of its header: each half names a bracket in the header's mono label, the one
 * shown in ink over a 2px rule. One tab stop; the arrows, Home and End move between them.
 */
const BracketTabs = ({ ids, value, onChange, tabs }: { ids: string; value: Side; onChange: (s: Side) => void; tabs: { key: Side; label: string }[] }) => {
  const list = useRef<HTMLDivElement>(null)
  const onKey = (e: React.KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.key === value)
    const i = e.key === 'ArrowRight' ? (at + 1) % tabs.length : e.key === 'ArrowLeft' ? (at + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1
    if (i < 0) return
    e.preventDefault()
    onChange(tabs[i].key)
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-tab="${tabs[i].key}"]`)?.focus())
  }
  return (
    <div ref={list} role="tablist" aria-label="Bracket" onKeyDown={onKey} className="grid border-b border-ff-line" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map((t) => {
        const on = t.key === value
        return (
          <button
            key={t.key}
            id={`${ids}-${t.key}`}
            type="button"
            role="tab"
            data-tab={t.key}
            aria-selected={on}
            aria-controls={`${ids}-panel`}
            tabIndex={on ? 0 : -1}
            onClick={() => {
              if (!on) haptic.tick()
              onChange(t.key)
            }}
            className={cx(
              'ff-label relative flex h-ctl-lg min-w-0 items-center justify-center px-3 transition-colors focus-visible:-outline-offset-2',
              on ? 'text-ff-text!' : 'hover:bg-ff-raised/60 hover:text-ff-text2!',
            )}
          >
            <span className="truncate">{t.label}</span>
            <span aria-hidden className={cx('absolute inset-x-0 -bottom-px h-0.5', on ? 'bg-ff-text' : 'bg-transparent')} />
            <HapticSwitch when={!on} />
          </button>
        )
      })}
    </div>
  )
}

/**
 * The page once the playoffs are on: your road, this round's games, the title odds and how they moved, the bracket,
 * everyone's odds from here and the toilet bowl; once it is over, the champion, the final standings and the bracket.
 */
const PlayoffsLive = ({ po, sub, tab, past, onSub, stacked, view }: { po: Playoffs; sub: string | null; tab: Sub; past: boolean; onSub: PageChange; stacked: boolean; view: { layout: BracketLayout | null; onLayout?: (l: BracketLayout) => void } }) => {
  const { analysis, openRecap, openBracket } = useFantasy('analysis', 'openRecap', 'openBracket')
  const w = po.winners!
  const done = po.phase === 'done'
  const rd = w.rounds[po.round]
  const live = Object.keys(po.live).length > 0 && rd?.games.some((g) => g.state === 'live')
  const open = openBracket ? (side: 'winners' | 'losers', g: BGame) => openBracket(side, g.id) : undefined
  const moved = po.trail().length >= 2
  const bowlFirst = !done && po.mine.kind === 'missed' && !!po.losers
  const titlePanel = (
    <Panel title={done ? 'Title odds by round' : 'Title odds'} pad={false} actions={!done && moved ? <span>± since {po.trail()[po.trail().length - 2].label.toLowerCase()}</span> : undefined}>
      {!done && <TitleOdds p={po} />}
      {moved && (
        <div className={cx(!done && 'border-t border-ff-line')}>
          <TitleTrail p={po} />
        </div>
      )}
    </Panel>
  )
  return (
    <>
      <PageHeader
        title="Playoffs"
        meta={done ? `${analysis.teamById[w.champion ?? -1]?.name ?? ''} won the title` : `${rd?.name ?? ''} · wk ${rd?.weeks.join('–') ?? ''}${live ? ' · live' : ''}`}
        tabs={
          <Tabs<Sub>
            requested={sub}
            value={tab}
            onChange={onSub}
            stacked={stacked}
            items={[
              { key: 'bracket', label: 'Bracket' },
              ...(past ? [{ key: 'history' as const, label: 'Champions' }] : []),
            ]}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        <TabSection id="bracket" active={tab === 'bracket'}>
          {done ? <ChampionBanner p={po} /> : <PlayoffHome p={po} />}
          {!done && openRecap && <RecapLine b={w} onOpen={openRecap} />}
          {/* In the toilet bowl yourself, its race comes first. */}
          {bowlFirst && <BowlStakes p={po} onOpen={open ? (g) => open('losers', g) : undefined} />}
          {done ? (
            <div className="ff-grid-gap grid grid-cols-1 items-start lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <FinalStandings p={po} />
              {titlePanel}
            </div>
          ) : (
            <div className="ff-grid-gap grid grid-cols-1 items-start xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <Panel title={`This round · ${rd?.name ?? ''}`} pad={false} actions={<span className="num">wk {rd?.weeks.join('–')}</span>}>
                <div className="ff-po-ground p-3">
                  <RoundGames p={po} onOpen={open} />
                </div>
              </Panel>
              {titlePanel}
            </div>
          )}
          <BracketPanels po={po} show="bracket" {...view} />
          <div className="ff-grid-gap grid grid-cols-1 items-start xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            {!done && <BracketPanels po={po} show="odds" />}
            {po.losers && !done && !bowlFirst && <BowlStakes p={po} onOpen={open ? (g) => open('losers', g) : undefined} />}
          </div>
        </TabSection>
        <TabSection id="history" active={tab === 'history'}>
          <History />
        </TabSection>
      </div>
    </>
  )
}

export default PlayoffsView
