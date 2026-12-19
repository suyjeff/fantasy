// The sidebar's cards above your team: the power-rank card and the playoffs card, one stack. The front card sits on
// the foot; the others peek out above it, each a little higher, narrower and dimmer. Pointing at the stack (or
// tabbing into it) lifts the ones behind a few px, to say they are there; one picked, swiped or arrowed to comes to
// the front. Each can be put away on its own. Also the Playoffs entry's flair in the section list.

import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { bowlName, lastDoneRound, isUpset } from '@/engine/bracket'
import { writeStored } from '@/shared/lib/storage'
import { useFantasy } from '@/shared/store/fantasy'
import { BracketIcon, ChevronIcon, CloseIcon, byKeyboard, cx, fmt, motionMs, odds, reducedMotion, simOdds } from '@/shared/ds'
import { Crown, NavBanner, type RevealPending } from '@/shared/ui/RevealBanner'
import type { Recap } from '@/engine/recap'
import { usePlayoffs, type Playoffs } from '@/shared/hooks/usePlayoffs'

export type StackCard = { key: string; label: string; node: ReactNode }

/** A card's place in the stack, for the card itself: `leave` as its X starts it going, so the next one moves up at once. */
const Slot = createContext<{ leave: () => void } | null>(null)
export const useSlot = () => useContext(Slot)

/** Cards behind the front one that still show; any further back wait out of sight. */
const BEHIND = 2
/** How far a swipe goes before it lets go of the card, as a share of the stack's width (a quick flick needs less). */
const COMMIT = 0.32
/** Movement before a press becomes a swipe, so a tap on the card still opens it. */
const SLOP = 8
const FOCUSABLE = 'button:not([disabled]), a[href]'

/**
 * Cards stacked, front one on the foot and the rest stepping up behind it. Swipe or drag it sideways (a trackpad's
 * two-finger swipe too) and it follows, then goes to the back or springs home; press a card behind to bring it
 * forward; arrow keys cycle while focus is in the stack. Everything moves by transitions, so a change of mind
 * mid-flight turns it around; with reduced motion nothing travels and the cards cross-fade.
 */
export const SideStack = ({ cards, first }: { cards: StackCard[]; /** The card to show first, by key. */ first?: string }) => {
  const keys = cards.map((c) => c.key)
  // Front first. New cards join at the back; gone ones drop out.
  const [order, setOrder] = useState<string[]>(() => (first && keys.includes(first) ? [first, ...keys.filter((k) => k !== first)] : keys))
  const [leaving, setLeaving] = useState<string[]>([])
  const [drag, setDrag] = useState<number | null>(null)
  const stack = useRef<HTMLDivElement>(null)
  // After a change that took the front card from under focus, focus goes to the new front card (or your team).
  const refocus = useRef(false)
  const swiped = useRef(false)

  const ord = [...order.filter((k) => keys.includes(k)), ...keys.filter((k) => !order.includes(k))]
  const gone = leaving.filter((k) => keys.includes(k))
  const live = ord.filter((k) => !gone.includes(k))
  const n = live.length
  const can = n > 1

  // A card put away is gone once its owner drops it; if it comes back later (new playoff news, next week's power
  // rank), it is a new card, not one still leaving.
  const keyList = keys.join()
  useEffect(() => {
    setLeaving((l) => (l.every((k) => keys.includes(k)) ? l : l.filter((k) => keys.includes(k))))
  }, [keyList]) // eslint-disable-line react-hooks/exhaustive-deps

  // The card to show first comes to the front when it changes (the playoffs begin) or when its card first shows up
  // after the stack did, unless a card has been picked here meanwhile (swiped, arrowed to or pressed).
  const picked = useRef(false)
  const firstIn = !!first && keys.includes(first)
  const lead = useRef({ first, firstIn })
  useLayoutEffect(() => {
    const was = lead.current
    lead.current = { first, firstIn }
    if (picked.current || !first || !firstIn || (was.first === first && was.firstIn)) return
    setOrder((o) => [first, ...o.filter((k) => k !== first)])
  }, [first, firstIn])

  const cycle = useCallback(
    (dir: 1 | -1, focus: boolean) => {
      refocus.current ||= focus
      picked.current = true
      setOrder((o) => {
        const l = [...o.filter((k) => keys.includes(k) && !gone.includes(k)), ...keys.filter((k) => !o.includes(k))]
        if (l.length < 2) return o
        return dir > 0 ? [...l.slice(1), l[0]] : [l[l.length - 1], ...l.slice(0, -1)]
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keys.join(), gone.join()],
  )
  const bring = (key: string) => {
    refocus.current = true
    picked.current = true
    setOrder([key, ...live.filter((k) => k !== key)])
  }
  const leave = (key: string) => {
    refocus.current = true
    setLeaving((l) => (l.includes(key) ? l : [...l, key]))
  }
  // One context value per card for its life (leave touches only state setters and refs), so a swipe's every frame
  // does not re-render the cards.
  const slots = useRef(new Map<string, { leave: () => void }>())
  const slot = (key: string) => {
    let v = slots.current.get(key)
    if (!v) slots.current.set(key, (v = { leave: () => leave(key) }))
    return v
  }

  // Moves focus once the change above has rendered: the front card's own control, or your team when none is left.
  const front = live[0]
  const was = useRef(front)
  useLayoutEffect(() => {
    const el = stack.current
    // With reduced motion nothing travels to show the change: the stack fades in as it now sits, as one picture, so
    // no card shows through the one in front of it while it fades.
    if (el && front && was.current !== front && reducedMotion()) el.animate([{ opacity: 0, offset: 0 }], { duration: motionMs('panel'), easing: 'ease-out' })
    was.current = front
    if (!refocus.current || !el) return
    refocus.current = false
    const at = document.activeElement
    if (at && at !== document.body && !el.contains(at)) return
    const next = front ? el.querySelector<HTMLElement>(`[data-card="${front}"] [data-face] :is(${FOCUSABLE})`) : null
    if (next) next.focus({ preventScroll: true })
    else el.closest('[data-sidebar-body]')?.querySelector<HTMLElement>('[data-sidebar-foot] button')?.focus({ preventScroll: true })
  }, [front, n])

  // A press that moves sideways becomes a swipe: the front card follows the pointer, and on release goes to the
  // back (past COMMIT of the width, or flicked) or springs home. Vertical movement is left to the page (touch-action).
  const g = useRef<{ id: number; x: number; y: number; on: boolean; vx: number; lx: number; lt: number } | null>(null)
  const width = () => stack.current?.offsetWidth || 220
  const end = (dx: number, vx: number) => {
    const w = width()
    if (Math.abs(dx) > w * COMMIT || (Math.abs(vx) > 0.5 && Math.abs(dx) > SLOP * 2 && Math.sign(vx) === Math.sign(dx))) cycle(dx < 0 ? 1 : -1, false)
    setDrag(null)
  }
  const onPointerDown = (e: React.PointerEvent) => {
    if (!can || (e.pointerType === 'mouse' && e.button !== 0)) return
    g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, vx: 0, lx: e.clientX, lt: e.timeStamp }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.on) {
      if (Math.abs(dy) > SLOP && Math.abs(dy) >= Math.abs(dx)) return void (g.current = null)
      if (Math.abs(dx) <= SLOP) return
      s.on = true
      stack.current?.setPointerCapture(e.pointerId)
    }
    const dt = e.timeStamp - s.lt
    if (dt > 0) s.vx = 0.6 * ((e.clientX - s.lx) / dt) + 0.4 * s.vx
    s.lx = e.clientX
    s.lt = e.timeStamp
    setDrag(dx)
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const s = g.current
    g.current = null
    if (!s || !s.on || s.id !== e.pointerId) return
    // The click that ends a swipe opens nothing.
    swiped.current = true
    window.setTimeout(() => (swiped.current = false), 0)
    // A pointer at rest before letting go is no flick.
    end(e.clientX - s.x, e.timeStamp - s.lt > 80 ? 0 : s.vx)
  }
  const onPointerCancel = () => {
    if (g.current?.on) setDrag(null)
    g.current = null
  }

  // A trackpad's sideways swipe: the card follows the scroll, lets go past COMMIT, and springs home when the
  // fingers stop short; the momentum after a commit is swallowed so one swipe moves one card.
  useEffect(() => {
    const el = stack.current
    if (!el || !can) return
    let acc = 0
    let idle = 0
    let spent = false
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey) return
      e.preventDefault()
      window.clearTimeout(idle)
      idle = window.setTimeout(() => {
        spent = false
        if (acc) setDrag(null)
        acc = 0
      }, 160)
      if (spent) return
      acc -= e.deltaX
      if (Math.abs(acc) > el.offsetWidth * COMMIT) {
        cycle(acc < 0 ? 1 : -1, false)
        setDrag(null)
        acc = 0
        spent = true
      } else setDrag(acc)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      window.clearTimeout(idle)
    }
  }, [can, cycle])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!can || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.metaKey || e.ctrlKey) return
    e.preventDefault()
    cycle(e.key === 'ArrowRight' ? 1 : -1, true)
  }

  if (!cards.length) return null
  const p = drag == null ? 0 : Math.min(1, Math.abs(drag) / (width() * COMMIT))
  return (
    // On the sidebar's 12px edge, as the search field above and the foot below; the cards behind step up into the top.
    // A swiped card is clipped at the sidebar's sides; the cards behind rise freely into the padding above.
    <div className="shrink-0 border-t border-ff-line p-3 overflow-x-clip">
      <div
        ref={stack}
        role={can ? 'group' : undefined}
        aria-label={can ? 'Sidebar cards' : undefined}
        className="ff-stack"
        data-drag={drag != null || undefined}
        style={{ '--back': Math.min(n - 1, BEHIND), '--dx': `${drag ?? 0}px`, '--p': p } as CSSProperties}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClickCapture={(e) => {
          if (!swiped.current) return
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        {cards.map((c) => {
          const out = gone.includes(c.key)
          const d = out ? 0 : live.indexOf(c.key)
          return (
            <div
              key={c.key}
              data-card={c.key}
              data-d={d}
              data-leaving={out || undefined}
              data-hidden={d > BEHIND || undefined}
              className="ff-stack-card"
              style={{ '--d': Math.min(d, BEHIND + 1) } as CSSProperties}
              role={can ? 'group' : undefined}
              aria-label={can && !out ? `${c.label}, ${d + 1} of ${n}` : undefined}
            >
              <div data-face="" inert={d > 0 || out}>
                <Slot.Provider value={slot(c.key)}>{c.node}</Slot.Provider>
              </div>
              {d > 0 && !out && (
                // The card behind as one control: press it (or tab to it, which lifts the stack) to bring it forward.
                <button type="button" tabIndex={d === 1 ? 0 : -1} aria-label={`Show the ${c.label.toLowerCase()} card`} onClick={() => bring(c.key)} className="ff-stack-pick" />
              )}
            </div>
          )
        })}
      </div>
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

/**
 * The playoffs card: your odds and when they start; your game while they are on; the recap; the champion. Drawn in
 * the power-rank card's three rows (a mono head, the news by its mark, a line under it with where the card goes), on
 * its surface, so the two read as one stack. The card is one button to that place; its X is its own.
 */
export const PlayoffSideCard = ({ onDismiss, close }: { onDismiss: () => void; close?: () => void }) => {
  const p = usePlayoffs()
  const { analysis, models, data, go, openPaths, openRecap, openMatchup } = useFantasy('analysis', 'models', 'data', 'go', 'openPaths', 'openRecap', 'openMatchup')
  const slot = useSlot()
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
    if (slot) slot.leave()
    else box.current?.closest('[data-sidebar-body]')?.querySelector<HTMLElement>('[data-sidebar-foot] button')?.focus({ preventScroll: true })
    setGone(true)
    writeStored(stampKey(data.league.league_id), c.stamp)
    if (byKeyboard()) onDismiss()
    else window.setTimeout(onDismiss, motionMs('quick'))
  }

  const bracket = { label: 'Bracket', run: leave(() => go('playoffs', 'bracket')) }
  let head = ''
  // In the crown's 24 by 18 box, so both cards' rows keep one height.
  let mark: ReactNode = (
    <span className="flex h-[18px] w-6 shrink-0 items-center justify-center">
      <BracketIcon size={18} className="ff-po-nav" />
    </span>
  )
  let main: ReactNode = null
  // The action's label is dropped to its chevron where the line under the news needs the room.
  let terse = false
  let sub: ReactNode = null
  let action: { label: string; run: () => void } | null = null
  let live = false
  if (c.kind === 'preview') {
    const s = me != null ? models.forecast?.sim[me] : undefined
    const when = p.weeksLeft <= 1 ? 'Next week' : `In ${p.weeksLeft} weeks`
    head = `Playoffs · wk ${p.start}`
    main = !s ? when : s.clinch === 'in' ? 'You clinched' : s.clinch === 'out' ? <span className="text-ff-neg">You are out</span> : <><span className="num">{simOdds(s, 'playoffs')}</span> <span className="font-mono text-11 font-normal text-ff-text2">odds</span></>
    sub = s ? when : null
    if (openPaths) action = { label: 'Paths', run: leave(openPaths) }
  } else if (c.kind === 'done') {
    head = `${data.league.season} champion`
    mark = <Crown size={24} />
    main = w.champion === me ? 'You won it all' : name(w.champion)
    action = bracket
  } else if (c.recap != null && openRecap) {
    const rd = w.rounds[c.recap]
    const games = rd.games.filter((g) => g.place == null || g.place === 1)
    const mine = games.find((g) => g.a.team === me || g.b.team === me)
    const ups = games.filter(isUpset).length
    head = rd.name
    main = mine ? (mine.winner === me ? 'You advance' : 'Your run ends') : `${games.length} ${games.length === 1 ? 'result' : 'results'}`
    sub = ups ? `${ups} ${ups === 1 ? 'upset' : 'upsets'}` : 'No upsets'
    action = { label: 'Recap', run: leave(() => openRecap(c.recap!)) }
  } else {
    const g = c.game
    head = c.round?.name ?? 'Playoffs'
    if (g && me != null && (g.a.team === me || g.b.team === me)) {
      const flip = g.b.team === me
      const opp = flip ? g.a.team : g.b.team
      // Game ids are per bracket; in a toilet bowl the side that goes on loses, so the card gives the odds to win.
      const bowl = p.mine.kind === 'missed'
      const o = (bowl ? p.bowl : p.odds)?.games[g.id]?.pA
      const on = o == null ? null : flip ? 1 - o : o
      const pMe = on != null && bowl && p.losers?.toilet ? 1 - on : on
      live = g.state === 'live'
      // The name has row two to itself; the score and the odds share the line under it, the action as just its mark.
      main = `vs ${name(opp)}`
      const state = g.state === 'final' ? (g.winner === me ? 'You go on' : 'Out') : pMe != null ? `${odds(pMe)} to win` : ''
      const score = g.state === 'live' || g.state === 'final' ? `${fmt(flip ? g.pb : g.pa)}–${fmt(flip ? g.pa : g.pb)}` : ''
      sub = (
        <>
          {live && <span aria-hidden className="ff-live-dot" />}
          {score && <span className="num text-ff-text">{score}</span>}
          {score && state ? ' · ' : ''}
          {state}
        </>
      )
      if (p.mine.kind === 'missed') head = bowlName(p.losers)
      terse = true
      const week = g.weeks.includes(p.clock.week) ? p.clock.week : null
      action = week != null && opp != null ? { label: 'Matchup', run: leave(() => openMatchup(week, me, opp)) } : bracket
    } else {
      const s = p.mine
      const title = me != null && s.kind === 'in' && s.standing.kind === 'alive' ? p.title(me) : null
      main = s.kind === 'in' && s.standing.kind === 'out' ? 'You are out' : s.kind === 'in' && s.standing.kind === 'alive' && s.standing.bye ? 'Bye this round' : s.kind === 'missed' ? 'Missed the playoffs' : 'Playoffs'
      if (title != null) sub = <><span className="num">{odds(title)}</span> title odds</>
      action = bracket
    }
  }
  const face = (
    <>
      <span className="relative block truncate pe-6 font-mono text-9.5 uppercase tracking-widest text-ff-text2">{head}</span>
      <span className="relative flex min-w-0 items-center gap-2.5">
        {mark}
        <span className="min-w-0 flex-1 truncate text-14 font-medium leading-tight">{main}</span>
      </span>
      <span className="relative flex min-h-[15px] min-w-0 items-center justify-between gap-2 text-11.5 text-ff-text2">
        <span className="min-w-0 truncate">{sub}</span>
        {action && (
          <span className="flex shrink-0 items-center gap-1 font-mono text-10 uppercase tracking-[0.08em]">
            <span className={cx(terse && 'sr-only')}>{action.label}</span>
            <ChevronIcon dir="right" size={10} />
          </span>
        )}
      </span>
    </>
  )
  // The power-rank card's own surface and hairline, whatever the state: the crown, the mark and the live dot say it.
  const surface = 'ff-rv-banner relative flex min-h-[92px] w-full flex-col justify-between gap-2 p-3 text-left'
  return (
    <div ref={box} className={cx('ff-leave relative', gone && 'is-gone')}>
      {action ? (
        <button type="button" onClick={action.run} className={surface}>
          {face}
        </button>
      ) : (
        <div className={surface}>{face}</div>
      )}
      <button
        type="button"
        onClick={dismiss}
        data-stack-x=""
        aria-label="Hide the playoffs card until there is news"
        title="Hide until there is news"
        // 32px drawn (44 on phones), 40px to the pointer, as the power-rank card's.
        className="absolute inset-e-0 top-0 z-10 flex size-8 items-center justify-center text-ff-muted transition-colors before:absolute before:-inset-e-1 before:-top-1 before:size-10 hover:text-ff-text focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent max-md:size-11 max-md:before:hidden"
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
  const { data, analysis } = useFantasy('data', 'analysis')
  const c = readCard(p, analysis.myRosterId, () => '')
  const [, bump] = useState(0)
  if (!c) return { show: false, phase: p.phase, refresh: () => bump((x) => x + 1) }
  return { show: readStored(stampKey(data.league.league_id)) !== c.stamp, phase: p.phase, refresh: () => bump((x) => x + 1) }
}

/**
 * The Playoffs entry's flair in the section list: before the playoffs your odds as a data badge; during them the
 * bracket mark in gold with your title odds (a live dot only while your game is on); the crown for a champion.
 */
export const PlayoffNavFlair = React.memo(function PlayoffNavFlair() {
  const p = usePlayoffs()
  const { analysis, models } = useFantasy('analysis', 'models')
  const me = analysis.myRosterId
  if (p.phase === 'regular' || !p.winners) return null
  if (p.phase === 'preview') {
    const s = me != null ? models.forecast?.sim[me] : undefined
    return s ? <span className="num ms-auto font-mono text-10.5 text-ff-muted">{simOdds(s, 'playoffs')}</span> : null
  }
  if (p.phase === 'done')
    return (
      <span className="ms-auto flex items-center" title={`${analysis.teamById[p.winners.champion ?? -1]?.name ?? ''} won the title`}>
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
      <span className="ms-auto flex items-center gap-1.5">
        {live && <span aria-hidden className="ff-live-dot me-0!" title="Your game is on" />}
        {title != null && (
          <span className="ff-po-nav num font-mono text-10.5" title="Your title odds">
            {odds(title)}
          </span>
        )}
      </span>
    </>
  )
})

/**
 * The sidebar's card stack: the power-rank card (while there is one to show) and the playoffs card (while it has
 * something not put away). In playoff mode the playoffs card is on top.
 */
export const SidebarCards = React.memo(function SidebarCards({
  power,
  close,
}: {
  power: { recap: Recap | null; pending: RevealPending | null; onOpen: () => void; onDismiss: () => void; onPrime?: () => void } | null
  close?: () => void
}) {
  const po = usePlayoffCard()
  const [, bump] = useState(0)
  const cards: StackCard[] = []
  if (power)
    cards.push({
      key: 'power',
      label: 'Power rank',
      node: <PowerCard {...power} close={close} />,
    })
  if (po.show) cards.push({ key: 'po', label: 'Playoffs', node: <PlayoffSideCard close={close} onDismiss={() => (po.refresh(), bump((x) => x + 1))} /> })
  return <SideStack cards={cards} first={po.phase === 'playoffs' || po.phase === 'done' ? 'po' : 'power'} />
})

/** The power-rank card in the stack: told the stack as it is put away, so the next card moves up as it goes. */
const PowerCard = ({ recap, pending, onOpen, onDismiss, onPrime, close }: { recap: Recap | null; pending: RevealPending | null; onOpen: () => void; onDismiss: () => void; onPrime?: () => void; close?: () => void }) => {
  const { analysis } = useFantasy('analysis')
  const slot = useSlot()
  // On screen and a tap from opening: the reveal's odds are worked out now, in idle moments (useReveal prime).
  useEffect(() => {
    if (recap) onPrime?.()
  }, [recap, onPrime])
  return (
    <NavBanner
      bare
      recap={recap}
      pending={pending}
      analysis={analysis}
      onOpen={() => {
        close?.()
        onOpen()
      }}
      onDismiss={onDismiss}
      onLeave={slot?.leave}
    />
  )
}
