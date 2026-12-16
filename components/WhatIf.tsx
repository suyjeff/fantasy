// The What if picker: pick winners for any games left (the rest stay simulated) and see your playoff odds move. The
// games that move your odds most come first; the rest wait, folded by week.

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { lockKey, type Forecast, type ForecastInput, type SimTeam } from '../lib/forecast'
import { gameWinProb, likeliestSeed } from '../lib/playoffPaths'
import type { Chaos, Picks } from '../lib/playoffPicks'
import { byLeverage, type Lever } from '../lib/seasonBank'
import { AskGm } from './assistant/AsgmButtons'
import { useFantasy } from './FantasyContext'
import { ChevronIcon, CloseIcon } from './icons'
import { Avatar, Button, Panel, Segmented, cx, odds } from './ui'
import { feedback } from '../lib/feedback'
import { HapticSwitch } from './HapticSwitch'
import type { Scenario } from './usePlayoffOdds'

type Game = { week: number; a: number; b: number }
type SetPicks = (next: Picks | ((p: Picks) => Picks)) => void

const TOP = 6
/** How long the odds take to settle as a run lands (their fade back in): what the count runs over. */
const COUNT_MS = 400

/** One game: both sides as buttons (tap to pick, again to clear), your odds under each side if it wins. */
const GameRow = ({ g, pA, lever, me, locked, onPick, label }: { g: Game; pA: number; lever: Lever | undefined; me: number | null; locked: number | undefined; onPick: (g: Game, w: number) => void; label?: React.ReactNode }) => {
  const { analysis } = useFantasy()
  const ifOf = (id: number) => (lever ? (id === lever.a ? lever.ifA : lever.ifB) : null)
  const shows = lever && me != null && Math.abs(lever.ifA - lever.ifB) >= 0.01
  const side = (id: number, p: number, align: 'left' | 'right') => {
    const t = analysis.teamById[id]
    const other = analysis.teamById[id === g.a ? g.b : g.a]
    const on = locked === id
    const off = locked !== undefined && !on
    const you = ifOf(id)
    return (
      <button
        type="button"
        aria-pressed={on}
        title={`${t?.name ?? 'Team'} beats ${other?.name ?? 'team'}`}
        onClick={() => onPick(g, id)}
        className={cx(
          'transition-colors flex min-h-[44px] min-w-0 flex-1 items-center gap-2 border px-2 py-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent',
          align === 'right' && 'flex-row-reverse text-right',
          on ? 'border-ff-accent bg-ff-accent/10' : off ? 'border-dashed border-ff-line bg-ff-sunken/50 [&_.truncate]:text-ff-text2' : 'border-ff-line bg-ff-panel hover:border-ff-line2 hover:bg-ff-raised/50',
        )}
      >
        <Avatar src={t?.avatar ?? null} name={t?.name ?? '?'} size={22} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className={cx('block truncate text-[12.5px]', id === me ? 'font-medium text-ff-accent' : 'text-ff-text')}>{t?.name}</span>
          <span className="sr-only">
            {' '}
            beats {other?.name}, week {g.week}:
          </span>
          <span className={cx('num block text-[10.5px]', on ? 'text-ff-text' : 'text-ff-muted')}>{on ? 'Wins' : off ? 'Loses' : `${odds(p)} to win`}</span>
          {shows && you != null && (
            <span className={cx('num block text-[10.5px]', you >= ifOf(id === g.a ? g.b : g.a)! ? 'text-ff-pos' : 'text-ff-neg')}>you {odds(you)}</span>
          )}
        </span>
        <HapticSwitch />
      </button>
    )
  }
  return (
    <li className="px-3 py-2 max-md:scroll-mt-[calc(var(--ff-top)+72px)]">
      {label && <div className="mb-1 flex items-baseline justify-between gap-2 font-mono text-[10.5px] text-ff-muted">{label}</div>}
      <div className="flex items-stretch gap-1.5">
        {side(g.a, pA, 'left')}
        <span className="flex w-6 shrink-0 items-center justify-center font-mono text-[10px] text-ff-muted" aria-hidden>
          vs
        </span>
        {side(g.b, 1 - pA, 'right')}
      </div>
    </li>
  )
}

/** `baseLevers` (nothing picked) order the games so the list holds still; `levers` price them under the picks. */
const WhatIf = ({
  f,
  input,
  me,
  picks,
  setPicks,
  scenario,
  levers,
  baseLevers,
  refining,
}: {
  f: Forecast
  input: ForecastInput
  me: number | null
  picks: Picks
  setPicks: SetPicks
  scenario: Scenario
  levers: Lever[] | null
  baseLevers: Lever[] | null
  refining: boolean
}) => {
  const { analysis } = useFantasy()
  const { locks, chaos, from } = picks
  const nLocks = Object.keys(locks).length
  const tweaked = nLocks > 0 || chaos !== 'normal'
  const weeks = useMemo(() => [...new Set(input.schedule.map((g) => g.week))].sort((a, b) => a - b), [input.schedule])
  const pA = (g: Game) => gameWinProb(f, g)
  const leverOf = useMemo(() => new Map((levers ?? []).map((l) => [l.key, l])), [levers])
  const myGames = me == null ? [] : input.schedule.filter((g) => g.a === me || g.b === me)
  const nPlayoff = Math.min(input.playoffTeams, analysis.teams.length)

  const top = useMemo(() => {
    if (!baseLevers) return []
    return byLeverage(baseLevers)
      .filter((l) => l.swing >= 0.01)
      .slice(0, TOP)
      .map((l) => input.schedule.find((g) => lockKey(g) === l.key))
      .filter((g): g is Game => !!g)
  }, [baseLevers, input.schedule])
  const [openWeeks, setOpenWeeks] = useState<Record<number, boolean>>({})

  // The odds someone asked for, landing: one count as the new numbers come in. Picks that change after the first
  // render are asked for (a winner, win out, a week cleared, Reset, the luck); the odds land when the run they started
  // finishes, or at once when it was already run (then the pick's own toggle is the cue).
  const pickKey = `${chaos}|${Object.entries(locks).sort().join(',')}`
  const asked = useRef(false)
  const shownKey = useRef(pickKey)
  const wasPending = useRef(scenario.pending)
  useEffect(() => {
    if (pickKey !== shownKey.current) {
      shownKey.current = pickKey
      asked.current = true
    }
    const landed = wasPending.current && !scenario.pending
    wasPending.current = scenario.pending
    if (!asked.current || scenario.pending) return
    asked.current = false
    feedback.count({ late: landed, duration: COUNT_MS })
  }, [pickKey, scenario.pending])

  const set = (fn: (l: Record<string, number>) => Record<string, number>) => setPicks((p) => ({ ...p, locks: fn(p.locks), from: null }))
  // A winner picked or cleared is a toggle under the finger; the bulk picks below (win out, favorites, a week cleared,
  // reset) tap once for the lot.
  const toggle = (g: Game, w: number) => {
    feedback.toggle()
    set((L) => {
      const next = { ...L }
      if (next[lockKey(g)] === w) delete next[lockKey(g)]
      else next[lockKey(g)] = w
      return next
    })
  }
  const winOut = (win: boolean) =>
    set((L) => {
      const next = { ...L }
      for (const g of myGames) next[lockKey(g)] = win ? me! : g.a === me ? g.b : g.a
      return next
    })
  const favorites = (week: number) =>
    set((L) => {
      const next = { ...L }
      for (const g of input.schedule.filter((x) => x.week === week)) if (next[lockKey(g)] === undefined) next[lockKey(g)] = pA(g) >= 0.5 ? g.a : g.b
      return next
    })
  const clearWeek = (week: number) =>
    set((L) => {
      const next = { ...L }
      for (const g of input.schedule.filter((x) => x.week === week)) delete next[lockKey(g)]
      return next
    })
  const reset = () => setPicks({ locks: {}, chaos: 'normal', from: null })
  const setChaos = (c: Chaos) => setPicks((p) => ({ ...p, chaos: c, from: null }))

  const before: SimTeam | undefined = me != null ? f.sim[me] : undefined
  const after: SimTeam | undefined = me != null ? scenario.sim[me] : undefined
  const d = before && after ? Math.round((after.playoffs - before.playoffs) * 100) : 0
  const seedBefore = before ? likeliestSeed(before, nPlayoff) : null
  const seedAfter = after ? likeliestSeed(after, nPlayoff) : null
  const name = (id: number) => analysis.teamById[id]?.name ?? '?'
  const pickList = input.schedule.filter((g) => locks[lockKey(g)] !== undefined)
  const [showAll, setShowAll] = useState(false)
  const shownPicks = showAll || pickList.length <= 4 ? pickList : pickList.slice(0, 3)
  const chaosLabel = { calm: 'calm luck', normal: '', chaos: 'chaos luck' }[chaos]

  if (!weeks.length)
    return (
      <Panel title="What if" pad={false}>
        <p className="px-3 py-3 text-[12.5px] text-ff-muted">The regular season is over and the seeds are set. Play out the bracket under Simulate.</p>
      </Panel>
    )

  return (
    <Panel
      title="What if"
      pad={false}
      actions={
        me != null && before && before.clinch == null ? (
          <AskGm
            prompt={
              tweaked && after
                ? `With ${[nLocks ? `${nLocks} result${nLocks === 1 ? '' : 's'} picked` : '', chaosLabel].filter(Boolean).join(' and ')}, my playoff odds go from ${odds(before.playoffs)} to ${odds(after.playoffs)}. What does that mean for my moves?`
                : `I'm ${odds(before.playoffs)} to make the playoffs. Which games matter most, and what should I do to raise my odds?`
            }
            context={{ view: 'playoffs/whatif', label: tweaked ? `Playoff what-ifs: ${[nLocks ? `${nLocks} picked` : '', chaosLabel].filter(Boolean).join(', ')}` : 'Playoff odds' }}
          />
        ) : undefined
      }
    >
      {/* Sticky on phones, so the odds stay in view down the games. */}
      <div className="border-b border-ff-line bg-ff-panel px-3 py-2 max-md:sticky max-md:top-[var(--ff-top)] max-md:z-10">
        {before && after ? (
          <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="ff-label">Playoff odds</span>
            <span className="flex items-baseline gap-1.5" aria-live="polite" aria-atomic="true">
              <span className={cx('num text-[20px] font-medium leading-none', tweaked ? 'text-ff-muted' : 'text-ff-text')}>
                {tweaked && <span className="sr-only">Without picks </span>}
                {odds(before.playoffs, before.clinch)}
              </span>
              {tweaked && (
                <>
                  <ChevronIcon dir="right" size={10} className="self-center text-ff-muted" />
                  <span className={cx('num text-[20px] font-medium leading-none text-ff-text transition-opacity', scenario.pending && 'opacity-40')}>
                    <span className="sr-only">, with picks </span>
                    {scenario.pending ? <span className="sr-only">updating</span> : odds(after.playoffs, after.clinch)}
                    {scenario.pending && <span aria-hidden>{odds(after.playoffs, after.clinch)}</span>}
                  </span>
                  {!scenario.pending && d !== 0 && <span className={cx('num text-[12px]', d > 0 ? 'text-ff-pos' : 'text-ff-neg')}>{d > 0 ? `+${d}` : `−${-d}`}</span>}
                </>
              )}
            </span>
            <span className="ml-auto flex items-center gap-1.5">
              {scenario.pending && !scenario.batching && <span className="ff-pulse font-mono text-[10.5px] text-ff-muted">Updating</span>}
              {scenario.pending && scenario.batching && (
                <Button size="sm" variant="primary" haptic="tap" onClick={scenario.apply}>
                  Update odds
                </Button>
              )}
            </span>
          </div>
        ) : (
          <span className="text-[12.5px] text-ff-text2">Pick winners and every team&apos;s odds update.</span>
        )}
      </div>

      <div className="border-b border-ff-line px-3 py-2">
        {tweaked && (
          <div className="flex min-h-8 items-center justify-between gap-2">
            <span className="min-w-0">
              <span className="ff-label">{nLocks ? `${nLocks} ${nLocks === 1 ? 'pick' : 'picks'}` : 'No picks'}</span>
              {from && nLocks ? <span className="text-[11.5px] text-ff-muted"> from your paths: {from}</span> : null}
              {chaos !== 'normal' && <span className="text-[11.5px] text-ff-muted">, {chaosLabel}</span>}
            </span>
            <Button size="sm" variant="ghost" haptic="tap" onClick={reset}>
              Reset
            </Button>
          </div>
        )}
        {tweaked && seedBefore && seedAfter && seedBefore.seed !== seedAfter.seed && !scenario.pending && (
          <p className="text-[11.5px] text-ff-muted">
            Likeliest seed #{seedBefore.seed} → #{seedAfter.seed}
          </p>
        )}
        {nLocks > 0 ? (
          <>
            <ul className="mt-1 flex flex-wrap gap-1" aria-label="Your picks">
              {shownPicks.map((g) => {
                const w = locks[lockKey(g)]
                const l = w === g.a ? g.b : g.a
                return (
                  <li key={lockKey(g)} className="flex max-w-full items-center border border-ff-line bg-ff-sunken/40 text-[11.5px]">
                    <span className="min-w-0 truncate py-1 pl-2 pr-1" title={`Week ${g.week}: ${name(w)} over ${name(l)}`}>
                      <span className="num text-ff-muted">wk {g.week} </span>
                      <span className={cx(w === me ? 'text-ff-accent' : 'text-ff-text')}>{name(w)}</span>
                      <span className="text-ff-muted"> over </span>
                      <span className={cx(l === me ? 'text-ff-accent' : 'text-ff-text2')}>{name(l)}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => toggle(g, w)}
                      aria-label={`Clear pick: ${name(w)} over ${name(l)}, week ${g.week}`}
                      title="Clear this pick"
                      className="flex size-ctl-sm shrink-0 items-center justify-center text-ff-muted hover:bg-ff-raised hover:text-ff-text focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
                    >
                      <CloseIcon size={10} />
                      <HapticSwitch />
                    </button>
                  </li>
                )
              })}
              {pickList.length > shownPicks.length && (
                <li>
                  <Button size="sm" variant="ghost" onClick={() => setShowAll(true)}>
                    {pickList.length - shownPicks.length} more
                  </Button>
                </li>
              )}
            </ul>
          </>
        ) : (
          <p className="text-[11.5px] leading-[1.45] text-ff-muted">
            Pick a winner for any game left. Games you leave alone stay simulated.{me != null && ' Under each team: your odds if it wins.'}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-ff-line px-3 py-2">
        {me != null && myGames.length > 0 && (
          <>
            {/* One height across the row: small Buttons and the small Segmented beside them share the sm control step. */}
            <Button size="sm" haptic="tap" onClick={() => winOut(true)}>
              I win out
            </Button>
            <Button size="sm" haptic="tap" onClick={() => winOut(false)}>
              I lose out
            </Button>
          </>
        )}
        <span className="ml-auto flex items-center gap-2">
          <span className="ff-label">Luck</span>
          <Segmented<Chaos>
            size="sm"
            label="Luck"
            value={chaos}
            onChange={setChaos}
            options={[
              { key: 'calm', label: 'Calm', title: 'Less weekly randomness: the better team wins more often' },
              { key: 'normal', label: 'Normal', title: 'Randomness as measured in this league' },
              { key: 'chaos', label: 'Chaos', title: 'Half again as much randomness: anything can happen' },
            ]}
          />
        </span>
      </div>

      {me != null && (
        <section aria-labelledby="wi-top">
          <h3 id="wi-top" className="flex items-baseline justify-between gap-2 px-3 pb-1 pt-2.5">
            <span className="ff-label">Games that move your odds</span>
            {refining && baseLevers && <span className="ff-pulse font-mono text-[10.5px] text-ff-muted">Updating swings</span>}
          </h3>
          {top.length ? (
            <ul className="divide-y divide-ff-line/60">
              {top.map((g) => {
                const l = leverOf.get(lockKey(g))
                return (
                  <GameRow
                    key={lockKey(g)}
                    g={g}
                    pA={pA(g)}
                    lever={l}
                    me={me}
                    locked={locks[lockKey(g)]}
                    onPick={toggle}
                    label={
                      <>
                        <span>wk {g.week}</span>
                        {l && Math.round(l.swing * 100) >= 1 && <span className="num">swing {Math.round(l.swing * 100)} pts</span>}
                      </>
                    }
                  />
                )
              })}
            </ul>
          ) : (
            <p className="px-3 pb-2.5 text-[12px] text-ff-muted">{baseLevers ? 'No game left moves your odds by a point or more.' : 'Working out which games matter'}</p>
          )}
        </section>
      )}

      <div className="mt-1 border-t border-ff-line">
        {weeks.map((w) => {
          const games = input.schedule.filter((g) => g.week === w)
          const picked = games.filter((g) => locks[lockKey(g)] !== undefined).length
          const open = openWeeks[w] ?? (me == null && w === weeks[0])
          return (
            <section key={w} className="border-b border-ff-line last:border-b-0">
              <h3>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? `wi-week-${w}` : undefined}
                  onClick={() => setOpenWeeks((o) => ({ ...o, [w]: !open }))}
                  className="flex min-h-11 w-full items-center gap-2 px-3 text-left hover:bg-ff-raised/50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
                >
                  <span className="text-[12.5px] font-medium text-ff-text">Week {w}</span>
                  <span className="text-[11.5px] text-ff-muted">
                    {games.length} {games.length === 1 ? 'game' : 'games'}
                    {picked ? `, ${picked} picked` : ''}
                  </span>
                  <ChevronIcon className={cx('ff-turn ml-auto text-ff-muted', open && '[rotate:180deg]')} />
                </button>
              </h3>
              {open && (
                <div id={`wi-week-${w}`}>
                  <div className="flex flex-wrap gap-1.5 px-3 pb-1">
                    {picked < games.length && (
                      <Button size="sm" haptic="tap" onClick={() => favorites(w)}>
                        Pick favorites
                      </Button>
                    )}
                    {picked > 0 && (
                      <Button size="sm" variant="ghost" haptic="tap" onClick={() => clearWeek(w)}>
                        Clear week {w}
                      </Button>
                    )}
                  </div>
                  <ul className="divide-y divide-ff-line/60">
                    {games.map((g) => (
                      <GameRow key={lockKey(g)} g={g} pA={pA(g)} lever={leverOf.get(lockKey(g))} me={me} locked={locks[lockKey(g)]} onPick={toggle} />
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )
        })}
      </div>
    </Panel>
  )
}

export default WhatIf
