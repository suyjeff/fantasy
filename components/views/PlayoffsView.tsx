import React, { useEffect, useMemo, useState } from 'react'
import type { SimTeam } from '../../lib/forecast'
import { seasonStories, simInputFor, simulateOnce, type Story, type Trace } from '../../lib/playoffSim'
import { useFantasy } from '../FantasyContext'
import { Bracket, CHAOS, Delta, Feed, Headline, Standings, setupKey } from '../PlayoffLab'
import PlayoffOddsLink from '../PlayoffOddsLink'
import TeamName from '../TeamName'
import WhatIf from '../WhatIf'
import { useLevers, usePlayoffPicks, useScenario } from '../usePlayoffOdds'
import { Avatar, Button, Empty, Meter, PageHeader, Panel, Stat, StatGrid, TabSection, Tabs, cx, fmt, odds, probShade, reducedMotion, usePhone, type PageChange } from '../ui'
import { OddsGrid } from './PowerView'

// What if is a page of its own on phones only; on wide screens it sits beside the race.
type Sub = 'race' | 'whatif' | 'season' | 'seeds'
const SUBS: Sub[] = ['race', 'whatif', 'season', 'seeds']
const NONE: Record<string, number> = {}
/** The picks the paths sheet last sent here, once brought into view (so a later visit does not jump). */
let shownFor: unknown = null

/**
 * The playoff race, simulated. The race is everyone's odds from thousands of seasons played out; "What if" fixes
 * results in the weeks left and reruns the race as if they had happened; "Play a season" plays one season whole,
 * bracket and stories, under the same picks.
 */
const PlayoffsView = ({ sub, onSub }: { sub: string | null; onSub: PageChange }) => {
  const { models, analysis } = useFantasy()
  const stacked = usePhone()
  const picked: Sub = SUBS.includes(sub as Sub) ? (sub as Sub) : 'race'
  const tab: Sub = picked === 'whatif' && !stacked ? 'race' : picked
  const f = models.forecast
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
      <p className="border-b border-ff-line px-3 py-2 text-[12.5px] leading-[1.5] text-ff-text2">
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
      <div className="ff-scroll ff-scroll-x">
        <table className="w-full border-separate border-spacing-0 text-[12px]">
          <thead>
            <tr className="ff-label">
              <th className="sticky left-0 z-10 h-7 border-b border-ff-line bg-ff-panel pl-3 pr-2 text-left font-normal">team</th>
              <th className="hidden h-7 border-b border-ff-line px-2 text-left font-normal sm:table-cell" title="Chance of each finishing seed, 1 on the left">
                seed 1 → {analysis.teams.length}
              </th>
              <th className="h-7 border-b border-ff-line px-2 text-right font-normal">wins</th>
              <th className="h-7 border-b border-ff-line px-2 text-right font-normal">playoffs</th>
              <th className="h-7 border-b border-ff-line pl-2 pr-3 text-right font-normal">title</th>
            </tr>
          </thead>
          <tbody className={cx('transition-opacity', pending && 'opacity-70')}>
            {rows.map((id, i) => {
              const s = scenario[id]
              const b = baseline[id]
              return (
                <tr key={id} className={cx(i === nPlayoff - 1 && '[&>td]:border-dashed [&>td]:border-b-ff-line2')}>
                  <td className="sticky left-0 z-[1] h-8 border-b border-ff-line/60 bg-ff-panel pl-3 pr-2">
                    <span className="flex max-w-[180px]">
                      <TeamName id={id} size={16} />
                    </span>
                  </td>
                  <td className="hidden h-8 border-b border-ff-line/60 px-2 sm:table-cell">
                    <span className="flex gap-px" aria-label={`Most likely seed ${s ? s.seeds.indexOf(Math.max(...s.seeds.slice(1))) : '–'}`}>
                      {(s?.seeds.slice(1) ?? []).map((p, k) => (
                        <span
                          key={k}
                          title={`${odds(p)} to finish ${k + 1}`}
                          className={cx('h-3.5 w-2.5 transition-colors', k + 1 === nPlayoff && 'mr-[3px]')}
                          style={{ background: probShade(p) ?? 'rgb(var(--ff-line) / 0.5)' }}
                        />
                      ))}
                    </span>
                  </td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-right text-ff-text2">{fmt(s?.wins)}</td>
                  <td className="h-8 whitespace-nowrap border-b border-ff-line/60 px-2 text-right">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <Meter value={s?.playoffs ?? 0} max={1} width={48} thin className="hidden md:inline-block" />
                      <span className="num w-10 text-right text-ff-text">{tweaked ? odds(s?.playoffs, s?.clinch) : <PlayoffOddsLink rosterId={id}>{odds(s?.playoffs, s?.clinch)}</PlayoffOddsLink>}</span>
                      {tweaked && <Delta v={(s?.playoffs ?? 0) - (b?.playoffs ?? 0)} />}
                    </span>
                  </td>
                  <td className="h-8 whitespace-nowrap border-b border-ff-line/60 pl-2 pr-3 text-right">
                    <span className="num inline-block w-10 text-right text-ff-text2">{odds(s?.title)}</span>
                    {tweaked && <Delta v={(s?.title ?? 0) - (b?.title ?? 0)} />}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-ff-line px-3 py-2 text-[11.5px] text-ff-muted">
        Teams above the dashed line make the playoffs. Darker seed cells are likelier.
        {tweaked ? ' Green and red show what your picks change.' : ''}
      </p>
    </Panel>
  )

  // ---- What if: fix results in the weeks left. ----
  const whatIf = (
    <div id="whatif" tabIndex={-1} role="region" aria-label="What if" className="scroll-mt-4 outline-none">
      <WhatIf f={f} input={input} me={me} picks={picks} setPicks={setPicks} scenario={live} levers={current.levers} baseLevers={untouchedLevers.levers} refining={current.refining} />
    </div>
  )

  // ---- One season, played out whole. ----
  const season = (
    <Panel title="Play a season" pad={false} actions={trace ? <span className="num">season #{trace.t.seed.toString(36).toUpperCase()}</span> : <span>one of thousands</span>}>
      <div className="flex flex-wrap items-center gap-3 border-b border-ff-line px-3 py-2.5">
        <Button variant="primary" onClick={play} className="transition-colors">
          {trace ? 'Play another season' : 'Play a season'}
        </Button>
        <span className="min-w-0 flex-1 text-[12px] text-ff-muted">
          {stale
            ? 'Your picks changed since this season. Play again to use them.'
            : `Plays every game left once, then the bracket${nLocks || chaosLabel ? `, with ${[nLocks ? `your ${nLocks} pick${nLocks === 1 ? '' : 's'}` : '', chaosLabel].filter(Boolean).join(' and ')}` : ''}. The odds average thousands of these.`}
        </span>
      </div>
      {trace && <Headline t={trace.t} run={run} tally={tally} />}
      {trace ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="border-b border-ff-line lg:border-b-0 lg:border-r">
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
        <div className="grid gap-3 px-3 py-8 text-center text-[12.5px] text-ff-muted">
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
        meta={`top ${nPlayoff} of ${analysis.teams.length} make it`}
        tabs={
          <Tabs<Sub>
            requested={sub}
            value={tab}
            onChange={onSub}
            stacked={stacked}
            items={[
              { key: 'race', label: 'The race', mark: !stacked && nLocks ? `${nLocks} picks` : undefined },
              ...(stacked ? [{ key: 'whatif' as const, label: 'What if', mark: nLocks ? `${nLocks} picks` : undefined }] : []),
              { key: 'season', label: 'Play a season' },
              { key: 'seeds', label: 'Every seed' },
            ]}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        <TabSection id="race" active={tab === 'race'}>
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-ff-accent/40 bg-ff-accent/[0.06] px-3 py-2 text-[12.5px] text-ff-text2">
              <span className="ff-label !text-ff-accent">Scenario</span>
              <span className="min-w-0 flex-1">
                {[nLocks ? `${nLocks} result${nLocks === 1 ? '' : 's'} picked` : '', chaosLabel].filter(Boolean).join(', ')}. Odds below assume these.
              </span>
              <Button size="sm" variant="ghost" onClick={reset} className="!text-ff-text2 hover:!text-ff-text">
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
      </div>
    </>
  )
}

export default PlayoffsView
