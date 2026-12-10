// The sidebar's cards above your team: the power-rank card and the playoffs card, one stack. The top one shows; the
// other peeks out under it and a pager flips between them. Each can be put away on its own. Also the Playoffs entry's
// flair in the section list.

import React, { useRef, useState, type ReactNode } from 'react'
import { lastDoneRound, isUpset } from '../../lib/bracket'
import { writeStored } from '../../lib/storage'
import { useFantasy } from '../FantasyContext'
import { BracketIcon, ChevronIcon, CloseIcon } from '../icons'
import { Crown, NavBanner, type RevealPending } from '../RevealBanner'
import type { Recap } from '../../lib/recap'
import { byKeyboard, cx, fmt, motionMs, odds, simOdds } from '../ui'
import { usePlayoffs, type Playoffs } from '../usePlayoffs'

export type StackCard = { key: string; label: string; node: ReactNode }

/** Cards stacked: the top one in full, the next one's edge under it, square pager dots to flip. */
export const SideStack = ({ cards, first }: { cards: StackCard[]; /** The card to show first, by key. */ first?: string }) => {
  const [pick, setPick] = useState<string | null>(null)
  if (!cards.length) return null
  const top = cards.find((c) => c.key === (pick ?? first)) ?? cards[0]
  const i = cards.indexOf(top)
  const next = cards[(i + 1) % cards.length]
  return (
    // On the sidebar's 12px edge, as the search field above and the foot below.
    <div className={cx('shrink-0 border-t border-ff-line px-3 pt-3', cards.length > 1 ? 'pb-1 max-md:pb-0' : 'pb-3')}>
      <div className="relative">
        {cards.length > 1 && (
          // The next card's edge, under this one: pressing it brings that card up.
          <button type="button" tabIndex={-1} aria-hidden onClick={() => setPick(next.key)} className="ff-stack-under absolute inset-x-2 -bottom-[5px] h-3 border border-ff-line bg-ff-raised" />
        )}
        <div key={top.key} className="ff-stack-in relative">
          {top.node}
        </div>
      </div>
      {cards.length > 1 && (
        // A short row tucked under the stack's edge; each dot's target is 24 by 20 (36 square on touch), centred on it.
        <div role="group" aria-label="Sidebar cards" className="mt-2 flex h-3 items-center justify-center max-md:mt-1 max-md:h-9">
          {cards.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-label={c.label}
              aria-pressed={c === top}
              title={c.label}
              onClick={() => setPick(c.key)}
              className="flex h-5 w-6 shrink-0 items-center justify-center max-md:h-9 max-md:w-9"
            >
              <span className={cx('h-1.5 w-1.5 transition-colors', c === top ? 'bg-ff-text2' : 'bg-ff-line2 hover:bg-ff-muted')} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** What the playoffs card says now, and a stamp that changes when it has something new (for putting it away until then). */
const readCard = (p: Playoffs, me: number | null, name: (t: number | null) => string) => {
  const w = p.winners
  if (!w) return null
  const round = w.rounds[p.round]
  if (p.phase === 'preview') return { stamp: `pre:${p.weeksLeft}`, kind: 'preview' as const, round }
  if (p.phase === 'done') return { stamp: `done:${w.champion}`, kind: 'done' as const, round }
  if (p.phase !== 'playoffs') return null
  const r = lastDoneRound(w)
  const upNext = w.rounds[r + 1]
  // A round just in, the next not begun: its recap leads.
  const recap = r >= 0 && upNext && !upNext.games.some((g) => g.state === 'live' || g.state === 'final') ? r : null
  const g = p.mine.kind === 'in' || p.mine.kind === 'missed' ? (p.mine.standing && (p.mine.standing.kind === 'alive' || p.mine.standing.kind === 'out') ? p.mine.standing.game : null) : null
  void name
  return { stamp: `po:${p.round}:${recap ?? ''}:${g?.state ?? ''}`, kind: 'playoffs' as const, round, recap, game: g, me }
}

/** The playoffs card: when they start and your odds; your game while they are on; the recap; the champion. */
export const PlayoffSideCard = ({ onDismiss, close }: { onDismiss: () => void; close?: () => void }) => {
  const p = usePlayoffs()
  const { analysis, models, data, go, openPaths, openRecap, openMatchup } = useFantasy()
  const me = analysis.myRosterId
  const name = (t: number | null) => (t != null ? (analysis.teamById[t]?.name ?? '?') : '?')
  const c = readCard(p, me, name)
  const [gone, setGone] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  if (!c || !p.winners) return null
  const w = p.winners
  const leave = (then: () => void) => () => {
    close?.()
    then()
  }
  const dismiss = () => {
    box.current?.closest('[data-sidebar-body]')?.querySelector<HTMLElement>('[data-sidebar-foot] button')?.focus({ preventScroll: true })
    setGone(true)
    writeStored(stampKey(data.league.league_id), c.stamp)
    if (byKeyboard()) onDismiss()
    else window.setTimeout(onDismiss, motionMs('quick'))
  }

  let head = ''
  let body: ReactNode = null
  let action: { label: string; run: () => void } | null = null
  let live = false
  if (c.kind === 'preview') {
    const s = me != null ? models.forecast?.sim[me] : undefined
    head = `Playoffs · wk ${p.start}`
    body = (
      <span className="flex min-w-0 items-end justify-between gap-2">
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[14px] font-medium">{p.weeksLeft <= 1 ? 'Start next week' : `In ${p.weeksLeft} weeks`}</span>
          <span className="block truncate text-[11px] text-ff-text2">{s?.clinch === 'in' ? 'You clinched' : s?.clinch === 'out' ? 'You are out' : 'Your odds'}</span>
        </span>
        {s && <span className={cx('num text-[20px] font-medium leading-none', s.clinch === 'out' && 'text-ff-neg')}>{simOdds(s, 'playoffs')}</span>}
      </span>
    )
    if (openPaths) action = { label: 'Your path', run: leave(openPaths) }
  } else if (c.kind === 'done') {
    head = `${data.league.season} champion`
    body = (
      <span className="flex min-w-0 items-center gap-2">
        <Crown size={22} />
        <span className="min-w-0 text-[14px] font-medium leading-tight [overflow-wrap:anywhere]">{w.champion === me ? 'You won it all' : name(w.champion)}</span>
      </span>
    )
    action = { label: 'Bracket', run: leave(() => go('playoffs', 'bracket')) }
  } else if (c.recap != null && openRecap) {
    const rd = w.rounds[c.recap]
    const main = rd.games.filter((g) => g.place == null || g.place === 1)
    const mine = main.find((g) => g.a.team === me || g.b.team === me)
    const ups = main.filter(isUpset).length
    head = rd.name
    body = (
      <span className="block min-w-0 leading-tight">
        <span className="block truncate text-[14px] font-medium">{mine ? (mine.winner === me ? 'You advance' : 'Your run ends') : `${main.length} ${main.length === 1 ? 'result' : 'results'}`}</span>
        <span className="block truncate text-[11px] text-ff-text2">{ups ? `${ups} ${ups === 1 ? 'upset' : 'upsets'}` : 'No upsets'}</span>
      </span>
    )
    action = { label: 'Recap', run: leave(() => openRecap(c.recap!)) }
  } else {
    const g = c.game
    const rd = c.round
    head = rd?.name ?? 'Playoffs'
    if (g && me != null && (g.a.team === me || g.b.team === me)) {
      const flip = g.b.team === me
      const opp = flip ? g.a.team : g.b.team
      const o = (p.odds?.games[g.id] ?? p.bowl?.games[g.id])?.pA
      const pMe = o == null ? null : flip ? 1 - o : o
      const mine = flip ? g.pb : g.pa
      const theirs = flip ? g.pa : g.pb
      live = g.state === 'live'
      body = (
        <span className="block min-w-0 leading-tight">
          <span className="flex min-w-0 items-baseline justify-between gap-2">
            <span className="min-w-0 truncate text-[13.5px] font-medium">vs {name(opp)}</span>
            {(g.state === 'live' || g.state === 'final') && (
              <span className="num shrink-0 text-[12px]">
                {live && <span aria-hidden className="ff-live-dot" />}
                {fmt(mine)}–{fmt(theirs)}
              </span>
            )}
          </span>
          <span className="block truncate text-[11px] text-ff-text2">
            {g.state === 'final' ? (g.winner === me ? 'You go on' : 'Out') : pMe != null ? `${odds(pMe)} to win` : ''}
            {p.mine.kind === 'missed' ? ` · ${p.losers?.toilet ? 'toilet bowl' : 'consolation'}` : ''}
          </span>
        </span>
      )
      const week = g.weeks.includes(p.clock.week) ? p.clock.week : null
      action = week != null && opp != null ? { label: 'Matchup', run: leave(() => openMatchup(week, me, opp)) } : { label: 'Bracket', run: leave(() => go('playoffs', 'bracket')) }
    } else {
      const s = p.mine
      const out = s.kind === 'in' && s.standing.kind === 'out'
      const title = me != null && s.kind === 'in' && s.standing.kind === 'alive' ? p.title(me) : null
      body = (
        <span className="flex min-w-0 items-end justify-between gap-2">
          <span className="min-w-0 truncate text-[14px] font-medium leading-tight">{out ? 'You are out' : s.kind === 'in' && s.standing.kind === 'alive' && s.standing.bye ? 'Bye this round' : s.kind === 'missed' ? 'Missed the playoffs' : 'Playoffs'}</span>
          {title != null && (
            <span className="text-right leading-none">
              <span className="num block text-[18px] font-medium">{odds(title)}</span>
              <span className="block text-[10.5px] text-ff-text2">title</span>
            </span>
          )}
        </span>
      )
      action = { label: 'Bracket', run: leave(() => go('playoffs', 'bracket')) }
    }
  }
  return (
    <div ref={box} className={cx('ff-leave relative', gone && 'is-gone')}>
      <div className={cx('ff-po relative flex min-h-[92px] w-full flex-col justify-between gap-2 p-3', c.kind === 'done' && 'is-crowned', live && 'is-live')}>
        <span className="relative flex items-center gap-1.5 pr-6 font-mono text-[9.5px] uppercase tracking-[0.1em] text-ff-text2">
          <BracketIcon size={10} className="ff-po-nav" />
          <span className="truncate">{head}</span>
        </span>
        {body}
        {action && (
          <button type="button" onClick={action.run} className="ff-rv-replay relative flex h-7 items-center justify-between gap-1.5 border border-ff-line2 bg-ff-panel/70 px-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ff-text2 hover:text-ff-text max-md:h-10">
            {action.label}
            <ChevronIcon dir="right" size={10} />
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Hide the playoffs card until there is news"
        title="Hide until there is news"
        className="absolute right-0 top-0 z-10 flex h-8 w-8 items-center justify-center text-ff-muted transition-colors hover:text-ff-text focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent max-md:h-11 max-md:w-11"
      >
        <CloseIcon size={12} />
      </button>
    </div>
  )
}

const stampKey = (league: string) => `ff:po-card:${league}`
const readStored = (key: string) => {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Whether the playoffs card has something to say that was not put away: the phase and stamp it would show. */
export const usePlayoffCard = () => {
  const p = usePlayoffs()
  const { data, analysis } = useFantasy()
  const c = readCard(p, analysis.myRosterId, () => '')
  const [, bump] = useState(0)
  if (!c) return { show: false, phase: p.phase, refresh: () => bump((x) => x + 1) }
  return { show: readStored(stampKey(data.league.league_id)) !== c.stamp, phase: p.phase, refresh: () => bump((x) => x + 1) }
}

/**
 * The Playoffs entry's flair in the section list: before the playoffs your odds as a data badge; during them the
 * bracket mark in gold with your title odds (a live dot only while your game is on); the crown for a champion.
 */
export const PlayoffNavFlair = () => {
  const p = usePlayoffs()
  const { analysis, models } = useFantasy()
  const me = analysis.myRosterId
  if (p.phase === 'regular' || !p.winners) return null
  if (p.phase === 'preview') {
    const s = me != null ? models.forecast?.sim[me] : undefined
    return s ? <span className="num ml-auto font-mono text-[10.5px] text-ff-muted">{simOdds(s, 'playoffs')}</span> : null
  }
  if (p.phase === 'done')
    return (
      <span className="ml-auto flex items-center" title={`${analysis.teamById[p.winners.champion ?? -1]?.name ?? ''} won the title`}>
        <Crown size={14} />
      </span>
    )
  const s = p.mine
  const alive = s.kind === 'in' && s.standing.kind === 'alive'
  const g = s.kind !== 'none' && s.standing && (s.standing.kind === 'alive' || s.standing.kind === 'out') ? s.standing.game : null
  const live = g?.state === 'live'
  const title = alive && me != null ? p.title(me) : null
  return (
    <>
      <BracketIcon size={10} className="ff-po-nav" />
      <span className="ml-auto flex items-center gap-1.5">
        {live && <span aria-hidden className="ff-live-dot !mr-0" title="Your game is on" />}
        {title != null && (
          <span className="ff-po-nav num font-mono text-[10.5px]" title="Your title odds">
            {odds(title)}
          </span>
        )}
      </span>
    </>
  )
}

/**
 * The sidebar's card stack: the power-rank card (while there is one to show) and the playoffs card (while it has
 * something not put away). In playoff mode the playoffs card is on top.
 */
export const SidebarCards = ({
  power,
  close,
}: {
  power: { recap: Recap | null; pending: RevealPending | null; onOpen: () => void; onDismiss: () => void } | null
  close?: () => void
}) => {
  const { analysis } = useFantasy()
  const po = usePlayoffCard()
  const [, bump] = useState(0)
  const cards: StackCard[] = []
  if (power)
    cards.push({
      key: 'power',
      label: 'Power rank card',
      node: (
        <NavBanner
          bare
          recap={power.recap}
          pending={power.pending}
          analysis={analysis}
          onOpen={() => {
            close?.()
            power.onOpen()
          }}
          onDismiss={power.onDismiss}
        />
      ),
    })
  if (po.show) cards.push({ key: 'po', label: 'Playoffs card', node: <PlayoffSideCard close={close} onDismiss={() => (po.refresh(), bump((x) => x + 1))} /> })
  return <SideStack cards={cards} first={po.phase === 'playoffs' || po.phase === 'done' ? 'po' : 'power'} />
}
