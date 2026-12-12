import React, { useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { oddsCaveat, oddsLabel, oddsLabelOf, oddsPhrase, type AcceptRead } from '../lib/behavior'
import {
  addDealTeam,
  dealActive,
  dealSummary,
  readDeal,
  redirectPlayer,
  removeDealTeam,
  rostersOf,
  setDealFaab,
  togglePlayer,
  type Deal,
  type DealRead,
  type DealSide,
} from '../lib/deal'
import type { TradeIdea } from '../lib/trades'
import { useFantasy, useTradeRead } from './FantasyContext'
import { AddIcon, ChevronIcon, TradeIcon } from './icons'
import { Footnote } from './Footnote'
import PlayerName from './PlayerName'
import TeamName from './TeamName'
import { Avatar, Button, Dropdown, OddsWord, PlayerAvatar, WeekBars, cx, fmt, fmtSigned, pct, playerImage, reducedMotion, byKeyboard, useMedia, usePhone } from './ui'
import { MAX_DEAL_TEAMS } from '../workers/grades/src/tradeLink'
import { AskGm } from './assistant/AsgmButtons'
import { injuryShort } from '../lib/labels'
import { haptic } from '../lib/haptics'

// The trade builder's body: pick the teams and the players, then review the deal priced for every side. On a phone
// the two are steps of one sheet; on a wide screen they sit side by side. It holds no deal of its own: the dock
// (TradeDock) keeps it, so it survives being minimized and moving between pages.

/** The most teams in one deal: the same limit a shared trade's link holds to. */
export const MAX_TEAMS = MAX_DEAL_TEAMS
export type BuilderStep = 'pick' | 'review'
export type BuilderLayout = 'steps' | 'split'
export type DealUpdate = (fn: (d: Deal) => Deal) => void

export type DealPricing = {
  read: DealRead | null
  /** How each other team's manager would read their side, by roster. */
  accept: Record<number, AcceptRead>
  /** Every other team saying yes, taken as independent; null until there is something to say yes to. */
  odds: number | null
  /** The figures are for an older deal while the newest one is priced. */
  stale: boolean
  /** Nothing to price against: no weeks left to project. The deal can still be put together, just not read. */
  unpriced: boolean
}

/** Prices already worked out, per deal, for the league data they were priced on: reopening a trade, or a minimized
 * one showing its figure, never prices the same deal twice. */
const priced = new WeakMap<Deal, { on: object; faab: object | null; read: DealRead | null }>()

/** Your side's figure, read first everywhere: lineup plus FAAB when FAAB moves, else the lineup alone. */
export const headline = (side: DealSide | undefined) => (side ? (side.faab ? side.net.mid : side.lineup) : null)

/**
 * A pricer for deals, steady for the league data it prices on: each deal priced once and kept (the `priced` cache),
 * however many places show it.
 */
export const useDealReader = () => {
  const { data, analysis, models } = useFantasy()
  const { slots, horizonReplacement: floor, capacity, horizon, tradeMarket, currency, teams } = analysis
  const rosters = useMemo(() => rostersOf({ teams }), [teams])
  // Only where trades can carry FAAB (not ESPN): otherwise the money is never priced.
  const faab = data.tradeFaab ? models.faab : null
  return useMemo(() => {
    const read = (deal: Deal): DealRead | null => {
      if (!data.horizon.length || !dealActive(deal)) return null
      // Kept against the trade-value table, as the trade search is (lib/search): built with everything a deal is
      // priced on, so new with new league data, but kept across power-weight changes (withWeights), which move no
      // price. The FAAB read is its own model.
      const hit = priced.get(deal)
      if (hit && hit.on === tradeMarket && hit.faab === faab) return hit.read
      const out = readDeal(deal, { slots, players: data.players, horizon: data.horizon, floor, capacity, pts: horizon.perWeek, tradeMarket, rosters, currency, faab })
      priced.set(deal, { on: tradeMarket, faab, read: out })
      return out
    }
    return { read }
  }, [data.horizon, data.players, slots, floor, capacity, horizon, tradeMarket, rosters, currency, faab])
}

/** A deal priced for every side, or null when there is nothing to price (no weeks left, nothing moving). */
export const useDealRead = (deal: Deal, on = true): DealRead | null => {
  const { read } = useDealReader()
  return useMemo(() => (on ? read(deal) : null), [on, deal, read])
}

/**
 * Each other manager's read of their side, from the same read the suggested trades use, and the odds that every one
 * of them says yes (taken as independent). Shared by the builder and the comparison, so both quote the same odds.
 * With your grades applied, as the trade cards show it: the bare read is only what a new grade is measured against,
 * and grades are given on the cards, not here.
 */
export const acceptOf = (read: DealRead | null, me: number, tradeRead: (idea: TradeIdea, graded?: boolean) => AcceptRead) => {
  const accept: Record<number, AcceptRead> = {}
  if (!read) return { accept, odds: null }
  const mine = read.sides.find((s) => s.rosterId === me)
  for (const s of read.sides) {
    if (s.rosterId === me || (!s.receives.length && !s.sends.length && !s.faab)) continue
    const idea: TradeIdea = {
      partnerId: s.rosterId,
      give: s.receives,
      get: s.sends,
      shape: s.sends.length === s.receives.length ? 'swap' : s.sends.length > s.receives.length ? 'depth' : 'consolidate',
      myGain: mine?.lineup ?? 0,
      // Lineup alone: the read counts the FAAB once, in what the deal is worth to them (idea.faab), the way it counts
      // a suggestion's sweetener, so a deal reads the same here as on its card.
      theirGain: s.lineup,
      myCost: 0,
      valueAsk: -s.value,
      weeksBetter: s.weeksBetter,
      weeks: s.perWeek.length,
      fills: null,
      myCuts: [],
      theirCuts: s.cuts,
      mutual: Math.min(mine?.lineup ?? 0, s.lineup),
      perWeek: [],
      faab: s.faab,
    }
    accept[s.rosterId] = tradeRead(idea, true)
  }
  const reads = Object.values(accept)
  return { accept, odds: reads.length ? reads.reduce((a, r) => a * (r.index / 100), 1) : null }
}

/** How long the figures may trail an edit before they are marked as catching up. */
const LAG_MS = 250

/**
 * Price a deal for every side. The pricing trails the deal (a deferred value), so a tap shows at once and the
 * numbers catch up a beat later rather than holding the tap back. They are marked stale only when that beat runs
 * long: marking every edit dimmed the figures for a frame or two and brought them straight back, a flicker on each tap.
 */
export const useDealPricing = (deal: Deal, on: boolean): DealPricing => {
  const { data, analysis } = useFantasy()
  const tradeRead = useTradeRead()
  const deferred = useDeferredValue(deal)
  const me = analysis.myRosterId ?? -1
  // Nothing priced yet (the first player in): price this deal now rather than show "Pricing…" for a frame first.
  const read = useDealRead(dealActive(deferred) ? deferred : deal, on)
  const behind = dealActive(deferred) && deferred !== deal
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!behind) return setSlow(false)
    const t = window.setTimeout(() => setSlow(true), LAG_MS)
    return () => window.clearTimeout(t)
  }, [behind])
  const { accept, odds } = useMemo(() => acceptOf(read, me, tradeRead), [read, me, tradeRead])
  return { read, accept, odds, stale: behind && slow, unpriced: !data.horizon.length }
}

// ---- Small pieces ----

// Warn is for the odds alone: a long shot reads amber here as it does on the trade cards (lib/behavior oddsLabel).
type Tone = 'pos' | 'neg' | 'warn' | 'mid' | 'neutral'
const toneOf = (v: number, edge = 0.25): Tone => (v > edge ? 'pos' : v < -edge ? 'neg' : 'neutral')
/** The odds of a yes, named as the trade cards name them: one partner's "Would they?", or every partner's. */
const oddsHead = (many: boolean) => (many ? 'All say yes' : 'Would they?')
/** A chance from 0 to 1 as its index. */
const idx = (p: number) => Math.round(p * 100)
const TEXT: Record<Tone, string> = { pos: 'text-ff-pos', neg: 'text-ff-neg', warn: 'text-ff-warn', mid: 'text-ff-mid', neutral: 'text-ff-text' }
/** Low-key washes for a status: a gain, a loss, or neither, at low alpha so the text on them stays plain. */
const WASH: Record<Tone, string> = { pos: 'border-ff-pos/30 bg-ff-pos/[0.07]', neg: 'border-ff-neg/30 bg-ff-neg/[0.07]', warn: 'border-ff-warn/30 bg-ff-warn/[0.08]', mid: 'border-ff-mid/30 bg-ff-mid/[0.07]', neutral: 'border-ff-line2 bg-ff-sunken' }

/** The house's square, hairline glyphs for the builder's own controls. */
export const Glyph = ({ d, size = 14 }: { d: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="square" className="shrink-0">
    <path d={d} />
  </svg>
)
export const CLOSE = 'M3.5 3.5l7 7M10.5 3.5l-7 7'
export const MINIMIZE = 'M3 10.5h8'
const CHECK = 'M3.5 7.2l2.4 2.4 4.6-5'

/** A small square × for taking something out: the small control step, as the pickers on its row (40px on a phone). */
const RemoveButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button
    type="button"
    onClick={() => {
      onClick()
      haptic.toggle()
    }}
    aria-label={label}
    title={label}
    className="transition-colors flex size-ctl-sm shrink-0 items-center justify-center text-ff-muted hover:bg-ff-raised hover:text-ff-neg"
  >
    <Glyph d={CLOSE} size={12} />
  </button>
)

/** "to Team X" with a caret: where a player or a FAAB payment goes, in a deal of three or four. */
const DestPicker = ({ label, value, teams, onChange }: { label: string; value: number; teams: number[]; onChange: (to: number) => void }) => {
  const { analysis } = useFantasy()
  const me = analysis.myRosterId
  return (
    <Dropdown
      label={label}
      value={String(value)}
      onChange={(v) => onChange(Number(v))}
      options={teams.map((t) => ({ value: String(t), label: t === me ? 'You' : (analysis.teamById[t]?.name ?? String(t)) }))}
      menuClassName="!right-0 !left-auto w-[200px]"
      renderButton={(cur, open) => (
        <span className="flex h-ctl-sm max-w-[124px] items-center gap-1 border border-ff-line px-2 font-mono text-[11px] text-ff-text2 hover:border-ff-line2 md:px-1.5 md:text-[10.5px]">
          <span className="text-ff-muted">to</span>
          <span className="truncate">{cur?.label}</span>
          <ChevronIcon open={open} size={10} className="text-ff-muted" />
        </span>
      )}
    />
  )
}

// ---- Pick: the teams ----

/** Who is in the deal, as cards of their own, and the league to choose more from. */
const TeamsSection = ({ deal, update, onView, onClear }: { deal: Deal; update: DealUpdate; onView: (t: number) => void; /** Take every player and all FAAB out (with an undo). */ onClear: () => void }) => {
  const { analysis } = useFantasy()
  const me = analysis.myRosterId!
  const partners = deal.teams.filter((t) => t !== me)
  const [choosing, setChoosing] = useState(false)
  const others = analysis.teams.filter((t) => !deal.teams.includes(t.rosterId))
  const canAdd = deal.teams.length < MAX_TEAMS && others.length > 0
  // With no partner yet, choosing one is the whole job, so the league is laid out from the start.
  const open = canAdd && (choosing || partners.length === 0)
  const record = (id: number) => {
    const s = analysis.seasonById[id]
    return s ? `${s.wins}-${s.losses}${s.ties ? `-${s.ties}` : ''}` : ''
  }
  const facts = (id: number) => [record(id), analysis.needs[id]?.worstPos && `needs ${analysis.needs[id]?.worstPos}`].filter(Boolean).join(' · ')
  const add = (id: number) => {
    haptic.toggle()
    update((d) => addDealTeam(d, id))
    setChoosing(false)
    onView(id)
  }

  return (
    <section aria-labelledby="tb-teams" className="border-b border-ff-line px-3 pb-3 pt-3 md:px-4">
      <div className="mb-2 flex h-5 items-center justify-between gap-2">
        <h3 id="tb-teams" className="ff-label">
          Teams
        </h3>
        <span className="flex items-center gap-2 font-mono text-[10.5px] text-ff-muted">
          {partners.length ? `${deal.teams.length} of ${MAX_TEAMS}` : `up to ${MAX_TEAMS}`}
          {dealActive(deal) && (
            <button
              type="button"
              onClick={() => {
                haptic.warn()
                onClear()
              }}
              className="ff-hit -my-1 border-l border-ff-line py-1 pl-2 text-ff-text2 hover:text-ff-neg"
              title="Take every player and all FAAB out"
            >
              Clear players
            </button>
          )}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {deal.teams.map((t) => {
          const team = analysis.teamById[t]
          return (
            <div key={t} className={cx('ff-fade-in flex min-w-0 items-center border bg-ff-panel', t === me ? 'border-ff-accent/40' : 'border-ff-line2')}>
              <button type="button" onClick={() => onView(t)} className="transition-colors flex min-h-[52px] min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left hover:bg-ff-raised" title={`Show ${t === me ? 'your' : `${team?.name}'s`} roster`}>
                <Avatar src={team?.avatar ?? null} name={team?.name ?? ''} size={30} />
                <span className="min-w-0 leading-tight">
                  <span className={cx('block truncate text-[13.5px] font-medium', t === me ? 'text-ff-accent' : 'text-ff-text')}>{t === me ? 'You' : team?.name}</span>
                  <span className="block truncate font-mono text-[10.5px] text-ff-muted">{t === me ? team?.name : facts(t)}</span>
                </span>
              </button>
              {t !== me && <RemoveButton label={`Take ${team?.name} out of the trade`} onClick={() => update((d) => removeDealTeam(d, t))} />}
            </div>
          )
        })}
        {partners.length === 0 && (
          <div className="flex min-h-[52px] min-w-0 items-center gap-2.5 border border-dashed border-ff-line2 px-2.5 text-ff-muted">
            <span aria-hidden className="flex h-[30px] w-[30px] shrink-0 items-center justify-center border border-ff-line2 font-mono text-[13px]">
              ?
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[13.5px] text-ff-text2">Partner</span>
              <span className="block truncate font-mono text-[10.5px]">pick below</span>
            </span>
          </div>
        )}
        {canAdd && partners.length > 0 && (
          <button
            type="button"
            onClick={() => setChoosing((x) => !x)}
            aria-expanded={open}
            className={cx(
              'transition-colors flex min-h-[44px] items-center justify-center gap-2 border border-dashed px-3 text-[13px] md:min-h-[36px]',
              open ? 'border-ff-text2 bg-ff-raised text-ff-text' : 'border-ff-line2 text-ff-text2 hover:border-ff-text2 hover:text-ff-text',
              deal.teams.length % 2 === 0 && 'col-span-2',
            )}
          >
            {open ? (
              <>
                <Glyph d={CLOSE} size={11} />
                Never mind
              </>
            ) : (
              <>
                <AddIcon size={12} />
                {deal.teams.length === 2 ? 'Add a third team' : 'Add a fourth team'}
              </>
            )}
          </button>
        )}
      </div>
      {/* Always mounted so it opens by its height and the trade under it moves down instead of jumping (ff-reveal-y);
          closed, it leaves the tab order. */}
      <div className={cx('ff-reveal-y', open && 'is-open')}>
        <div inert={!open}>
        <div className="pt-2.5">
          <p className="mb-1.5 text-[13px] text-ff-text">{partners.length === 0 ? 'Who are you trading with?' : 'Bring in another team'}</p>
          <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" aria-label="Teams in the league">
            {others.map((t) => (
              <li key={t.rosterId}>
                <button
                  type="button"
                  onClick={() => add(t.rosterId)}
                  className={cx(
                    'transition-colors flex w-full min-w-0 items-center gap-2.5 border border-ff-line bg-ff-sunken/60 px-2.5 text-left hover:border-ff-line2 hover:bg-ff-raised',
                    partners.length ? 'min-h-[48px] py-1.5' : 'min-h-[56px] py-2',
                  )}
                >
                  <Avatar src={t.avatar} name={t.name} size={partners.length ? 26 : 30} />
                  <span className="min-w-0 leading-tight">
                    <span className={cx('block truncate text-ff-text', partners.length ? 'text-[12.5px]' : 'text-[13.5px]')}>{t.name}</span>
                    <span className="block truncate font-mono text-[10px] text-ff-muted">{facts(t.rosterId)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        </div>
      </div>
    </section>
  )
}

// ---- Pick: the rosters ----

/** One player in a roster to pick from: a big, plain toggle. */
const RosterRow = React.memo(function RosterRow({
  id,
  movingTo,
  onToggle,
}: {
  id: string
  /** Where he goes, when he is in the deal. */
  movingTo: string | null
  onToggle: (id: string) => void
}) {
  const { data, analysis } = useFantasy()
  const p = data.players[id]
  const on = movingTo != null
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          onToggle(id)
          haptic.toggle()
        }}
        aria-pressed={on}
        className={cx('group relative flex h-[52px] w-full min-w-0 items-center gap-2.5 px-3 text-left md:h-11', on ? 'bg-ff-accent/[0.09]' : 'hover:bg-ff-raised')}
      >
        <span aria-hidden className={cx('absolute inset-y-0 left-0 w-[2px]', on ? 'bg-ff-accent' : 'bg-transparent')} />
        <PlayerAvatar id={id} player={p} size={32} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[14px] text-ff-text md:text-[13px]">{p?.name}</span>
          <span className={cx('block truncate font-mono text-[10.5px]', on ? 'text-ff-accent' : 'text-ff-muted')}>{on ? `→ ${movingTo}` : [p?.pos, p?.team, p?.injury && injuryShort(p.injury)].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="num shrink-0 text-right text-[13px] text-ff-text2">
          {fmt(analysis.horizon.perWeek[id])}
          <span className="ml-0.5 font-mono text-[9.5px] text-ff-muted">/wk</span>
        </span>
        <span
          aria-hidden
          className={cx(
            'flex h-5 w-5 shrink-0 items-center justify-center border',
            on ? 'border-[rgb(var(--ff-accent-deep))] bg-[rgb(var(--ff-accent-deep))] text-[rgb(var(--ff-on-accent))]' : 'border-ff-line2 text-transparent group-hover:border-ff-text2',
          )}
        >
          <Glyph d={CHECK} size={12} />
        </span>
      </button>
    </li>
  )
})

/**
 * The rosters, one team at a time, behind large tabs fused into the top of the list. Changing team slides the list
 * the way the tabs went. On a touch screen the rosters sit side by side in a strip that scrolls sideways and snaps a roster
 * at a time, so a swipe is the browser's own scroll: the list follows the finger, a flick carries on with its speed,
 * and one caught mid-slide stops where it is held. A tab tap scrolls the strip there (at once from the keyboard). The list is one column at every width: two
 * columns under two tabs read as one roster per tab, so the column under "You" looked like the partner's players.
 */
const Rosters = ({ deal, update, view, onView }: { deal: Deal; update: DealUpdate; view: number; onView: (t: number) => void }) => {
  const { data, analysis } = useFantasy()
  const me = analysis.myRosterId!
  const perWeek = analysis.horizon.perWeek
  const rosters = useMemo(() => rostersOf(analysis), [analysis])
  const shown = deal.teams.includes(view) ? view : (deal.teams.find((t) => t !== me) ?? me)
  // Which way the list slid in, decided where the tab changes so it follows the tabs' order; from the keyboard, none.
  const [dir, setDir] = useState<1 | -1 | 0>(1)
  const go = (t: number) => {
    if (t === shown) return
    haptic.tick()
    setDir(byKeyboard() ? 0 : deal.teams.indexOf(t) > deal.teams.indexOf(shown) ? 1 : -1)
    onView(t)
  }
  // Any touch screen swipes (a tablet's too); a phone is also where the strip is the only way the rosters lay out.
  const coarse = useMedia('(pointer: coarse)')
  const swipe = usePhone() || coarse
  const strip = useRef<HTMLDivElement>(null)
  // The strip lands on a roster: that team becomes the tab. Taken from where the browser says the swipe will snap
  // (scrollsnapchange), so the roster coming in takes taps the moment the finger lifts; else at scrollend, else once
  // the scroll has been still for a beat. The tab never changes mid-swipe, so nothing re-renders while the finger moves.
  const fromStrip = useRef(false)
  const latest = useRef({ shown, teams: deal.teams, onView })
  latest.current = { shown, teams: deal.teams, onView }
  useEffect(() => {
    const el = strip.current
    if (!el) return
    let timer = 0
    // A finger resting on the strip mid-swipe is not a landing, however long it rests. The snap the browser announces
    // is only taken after a finger: it also fires for the strip's own scrolls (placing it, following a tab), where it
    // can name the roster being left.
    let held = false
    let touched = false
    const settleTo = (i: number) => {
      window.clearTimeout(timer)
      if (held) return
      const { shown, teams, onView } = latest.current
      const t = teams[i]
      if (t != null && t !== shown) {
        // A swipe that lands on another roster ticks, as a tap on its tab does.
        haptic.tick()
        fromStrip.current = true
        setDir(0)
        onView(t)
      }
    }
    const settle = () => {
      settleTo(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))
      if (!held) touched = false
    }
    const onSnap = (e: Event) => {
      if (!touched) return
      const target = (e as Event & { snapTargetInline?: Element | null }).snapTargetInline
      const i = target ? Array.prototype.indexOf.call(el.children, target) : -1
      if (i >= 0) settleTo(i)
    }
    const onScroll = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(settle, 120)
    }
    const down = () => {
      held = true
      touched = true
    }
    const up = () => {
      held = false
      onScroll()
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', settle)
    el.addEventListener('scrollsnapchange', onSnap)
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchend', up, { passive: true })
    el.addEventListener('touchcancel', up, { passive: true })
    return () => {
      window.clearTimeout(timer)
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', settle)
      el.removeEventListener('scrollsnapchange', onSnap)
      el.removeEventListener('touchstart', down)
      el.removeEventListener('touchend', up)
      el.removeEventListener('touchcancel', up)
    }
  }, [swipe, deal.teams.length > 1]) // eslint-disable-line react-hooks/exhaustive-deps
  // The tab changed some other way (a tap, the keyboard, a team joining): bring its roster into the strip, sliding
  // there from a tap. A strip that has just appeared starts on it, with no slide. Already there after a swipe.
  const placed = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const el = strip.current
    const swiped = fromStrip.current
    fromStrip.current = false
    const fresh = placed.current !== el
    placed.current = el
    if (!el || swiped) return
    const left = deal.teams.indexOf(shown) * el.clientWidth
    if (Math.abs(el.scrollLeft - left) < 1) return
    el.scrollTo({ left, behavior: fresh || dir === 0 || reducedMotion() ? 'auto' : 'smooth' })
  }, [shown, deal.teams.length, swipe]) // eslint-disable-line react-hooks/exhaustive-deps
  // The strip is as tall as the roster on show, not the longest one beside it, so no list sits over empty panel.
  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const fit = () => {
      const { shown, teams } = latest.current
      const list = el.children[teams.indexOf(shown)] as HTMLElement | undefined
      if (list) el.style.height = `${list.offsetHeight}px`
    }
    fit()
    const ro = new ResizeObserver(fit)
    for (const list of Array.from(el.children)) ro.observe(list)
    return () => ro.disconnect()
  }, [shown, deal.teams.length, swipe])
  const toggle = useMemo(() => (id: string) => update((d) => togglePlayer(d, id, rosters, me)), [update, rosters, me])
  const tabs = useRef<HTMLDivElement>(null)
  // The tabs' keys (arrows wrap, Home and End jump). Handled keys never fall through to scrolling, which on a phone
  // would carry the sheet with them.
  const onTabKey = (e: React.KeyboardEvent) => {
    const n = deal.teams.length
    const at = deal.teams.indexOf(shown)
    const i = e.key === 'ArrowRight' ? (at + 1) % n : e.key === 'ArrowLeft' ? (at - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (i < 0) return
    e.preventDefault()
    const t = deal.teams[i]
    go(t)
    requestAnimationFrame(() => tabs.current?.querySelector<HTMLElement>(`[data-team="${t}"]`)?.focus())
  }

  // Every roster's portraits fetched as the teams join, so switching tabs never shows empty frames.
  const teamsKey = deal.teams.join(',')
  useEffect(() => {
    for (const t of deal.teams)
      for (const id of rosters[t] ?? []) {
        const img = new Image()
        img.src = playerImage(id, data.players[id])
        // Decoded ahead too, not only fetched: a list switched in then paints its faces in the first frame.
        img.decode().catch(() => {})
      }
  }, [teamsKey, rosters]) // eslint-disable-line react-hooks/exhaustive-deps

  const name = (t: number) => (t === me ? 'you' : (analysis.teamById[t]?.name ?? ''))
  const sorted = (rosters[shown] ?? []).filter((id) => data.players[id]).sort((a, b) => (perWeek[b] ?? 0) - (perWeek[a] ?? 0))
  const moving = new Map(deal.moves.map((m) => [m.player, m.to]))
  const single = deal.teams.length < 2
  // Three or four tabs leave a phone too little room to name them all, so there the chosen tab takes the room and
  // names its team in full; the others shrink to a face and a count.
  const crowd = deal.teams.length > 2

  return (
    <section aria-label="Rosters" className="flex min-h-0 flex-col">
      {/* The tabs are the top edge of the roster box: the chosen one opens into the list below it. */}
      <div ref={tabs} role="tablist" aria-label="Roster" onKeyDown={onTabKey} className="sticky top-0 z-10 flex bg-ff-panel">
        {deal.teams.map((t) => {
          const team = analysis.teamById[t]
          const picked = deal.moves.filter((m) => m.from === t).length
          const on = t === shown
          return (
            <button
              key={t}
              type="button"
              role="tab"
              data-team={t}
              aria-selected={on}
              aria-label={`${t === me ? 'You' : team?.name}, ${picked ? `${picked} picked` : `${rosters[t]?.length ?? 0} players`}`}
              title={t === me ? 'Your roster' : `${team?.name}'s roster`}
              aria-controls="tb-roster"
              tabIndex={on ? 0 : -1}
              onClick={() => go(t)}
              className={cx(
                // Neighbouring tabs share a hairline (each overlaps the last by 1px); the chosen one sits on top, open below.
                'relative flex h-14 min-w-0 flex-1 items-center gap-2 border-x border-t border-ff-line px-2.5 text-left [&:not(:first-child)]:-ml-px md:h-12',
                on ? 'z-[1] bg-ff-panel' : 'border-b bg-ff-sunken text-ff-muted hover:bg-ff-raised',
                crowd && !on && 'max-md:w-[52px] max-md:flex-none max-md:justify-center max-md:px-0',
              )}
            >
              {on && <span aria-hidden className="absolute inset-x-[-1px] -top-px h-[2px] bg-ff-accent" />}
              <span className="relative shrink-0">
                <span className={cx('block', !on && 'opacity-60 grayscale-[40%]')}>
                  <Avatar src={team?.avatar ?? null} name={team?.name ?? ''} size={26} />
                </span>
                {/* A shrunk tab's count, on its face. Accent ink on the panel, outlined: it holds its contrast in every theme. */}
                {picked > 0 && crowd && !on && (
                  <span key={picked} aria-hidden className={cx(picked === 1 ? 'tb-pop' : 'tb-bump', 'num absolute -bottom-1.5 -right-2 min-w-[16px] border border-ff-accent bg-ff-panel px-[3px] text-center text-[10px] leading-[14px] text-ff-accent md:hidden')}>
                    {picked}
                  </span>
                )}
              </span>
              <span className={cx('min-w-0 flex-1 leading-tight', crowd && !on && 'max-md:hidden')}>
                <span className={cx('block truncate text-[13px]', on ? 'font-medium text-ff-text' : 'text-ff-text2')}>{t === me ? 'You' : team?.name}</span>
                <span className={cx('block truncate font-mono text-[10px]', picked ? 'text-ff-accent' : 'text-ff-muted')}>{picked ? `${picked} picked` : `${rosters[t]?.length ?? 0} players`}</span>
              </span>
            </button>
          )
        })}
        {single && <span className="flex-1 border-b border-ff-line" />}
      </div>
      <div
        id="tb-roster"
        role="tabpanel"
        aria-label={shown === me ? 'Your roster' : `${name(shown)}'s roster`}
        className="min-h-0 overflow-hidden border-x border-b border-ff-line bg-ff-panel"
      >
        {single ? (
          <p className="px-3 py-6 text-center text-[12.5px] text-ff-muted">Pick a partner above and their roster opens here beside yours.</p>
        ) : swipe ? (
          // Sideways overscroll stays in the strip, so a swipe past the first roster is never the browser's back.
          <div ref={strip} className="flex snap-x snap-mandatory items-start overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {deal.teams.map((t) => (
              <ul key={t} inert={t !== shown} aria-hidden={t !== shown || undefined} className="w-full shrink-0 snap-start snap-always divide-y divide-ff-line">
                {(rosters[t] ?? [])
                  .filter((id) => data.players[id])
                  .sort((a, b) => (perWeek[b] ?? 0) - (perWeek[a] ?? 0))
                  .map((id) => {
                    const to = moving.get(id)
                    return <RosterRow key={id} id={id} movingTo={to == null ? null : name(to)} onToggle={toggle} />
                  })}
              </ul>
            ))}
          </div>
        ) : (
          <ul key={shown} className={cx('divide-y divide-ff-line', dir > 0 ? 'tb-slide-next' : dir < 0 && 'tb-slide-prev')}>
            {sorted.map((id) => {
              const to = moving.get(id)
              return <RosterRow key={id} id={id} movingTo={to == null ? null : name(to)} onToggle={toggle} />
            })}
          </ul>
        )}
      </div>
    </section>
  )
}

// ---- Review ----

/** The verdict for you, first and largest: what your lineup gains a week, how often, at what value, and the odds. */
const Hero = ({ side, odds, stale, many, deal, onAsk }: { side: DealSide; odds: number | null; stale: boolean; /** Two or more other teams, so "yes" is all of them. */ many: boolean; deal: Deal; onAsk?: () => void }) => {
  const { data, analysis } = useFantasy()
  const v = side.faab ? side.net.mid : side.lineup
  const tone = toneOf(v)
  const word = tone === 'pos' ? 'Better for you' : tone === 'neg' ? 'Worse for you' : 'About even for you'
  const weeks = side.perWeek.length
  return (
    <section aria-label="What it does for you" aria-busy={stale || undefined} className={cx('border px-3.5 pb-3 pt-3 transition-opacity md:px-4', WASH[tone], stale && 'opacity-60')}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={cx('ff-label !text-current', TEXT[tone])}>{word}</span>
        <span className="font-mono text-[10.5px] text-ff-muted">{side.faab ? 'lineup + FAAB' : 'your lineup'}</span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="leading-none">
          <span className={cx('num text-[40px] font-medium tracking-[-0.03em]', TEXT[tone])}>{fmtSigned(v, 1)}</span>
          <span className="ml-1 font-mono text-[11px] text-ff-muted">pts/wk</span>
          {side.faab !== 0 && Math.abs(side.net.high - side.net.low) >= 0.1 && (
            <span className="num mt-1.5 block text-[11px] text-ff-muted">
              {fmtSigned(side.net.low, 1)} to {fmtSigned(side.net.high, 1)} with the FAAB
            </span>
          )}
        </div>
        <span className="flex flex-col items-end pb-0.5">
          <WeekBars weeks={side.perWeek.map((w) => ({ week: w.week, value: w.delta }))} highlight={data.playoffWeeks} barWidth={weeks > 12 ? 5 : 7} height={30} />
          <span className="mt-0.5 font-mono text-[9.5px] text-ff-muted">
            wk {side.perWeek[0]?.week}–{side.perWeek[weeks - 1]?.week}
          </span>
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-3 divide-x divide-ff-line/70 border-t border-ff-line/70">
        <div className="py-2 pr-2.5">
          <dt className="ff-label">Weeks better</dt>
          <dd className="num mt-1 text-[16px] text-ff-text">
            {side.weeksBetter}
            <span className="text-[11px] text-ff-muted"> of {weeks}</span>
          </dd>
        </div>
        <div className="px-2.5 py-2" title="Trade value you get minus what you send, as managers see it">
          <dt className="ff-label">Value</dt>
          <dd className={cx('num mt-1 text-[16px]', TEXT[toneOf(side.value, 0.2)])}>{fmtSigned(side.value, 1)}</dd>
        </div>
        <div className="px-2.5 py-2" title={many ? 'Chance every other team says yes' : 'Chance they say yes'}>
          <dt className="ff-label">{oddsHead(many)}</dt>
          <dd className="mt-1 text-[15px] leading-tight">{odds == null ? <span className="num text-ff-muted">–</span> : <OddsWord index={idx(odds)} />}</dd>
        </div>
      </dl>
      {/* A close call gets a second opinion: odds near a coin flip, a gain too small to be sure of, or a lineup gain
          bought with trade value (or the reverse). A clear deal gets none. */}
      {(() => {
        // By the word shown above, on the same rounded index (lib/behavior oddsCaveat): never against "Very likely".
        const caveat = odds != null ? oddsCaveat(idx(odds), many) : null
        const coin = caveat != null
        const thin = Math.abs(v) < 1
        const split = Math.abs(side.value) > 0.5 && Math.sign(side.value) !== Math.sign(v) && Math.abs(v) >= 0.25
        if (!coin && !thin && !split) return null
        const name = (t: number) => analysis.teamById[t]?.name ?? `#${t}`
        const line = dealSummary(deal, side.rosterId, name)
        const phrase = odds != null ? oddsPhrase(idx(odds)) : ''
        const why = caveat ? caveat : thin ? `${fmtSigned(v, 1)} pts/wk barely moves your lineup.` : `It ${v > 0 ? 'helps your lineup but costs trade value' : 'gains trade value but costs your lineup'}.`
        const prompt = coin
          ? `Should I send this trade (${line})? It's ${fmtSigned(v, 1)} pts/wk for me and ${phrase}. What would get it over the line?`
          : `Is this trade worth making (${line})? It's ${fmtSigned(v, 1)} pts/wk for my lineup and ${fmtSigned(side.value, 1)} in trade value${odds != null ? `, and ${phrase}` : ''}.`
        return (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-ff-line/70 pt-2.5">
            <span className="min-w-0 text-[11.5px] text-ff-text2">{why}</span>
            <AskGm prompt={prompt} leave={onAsk} context={{ view: 'trades/builder', label: `Trade builder: ${line}`, focus: { kind: 'trade', deal, label: line } }} />
          </div>
        )
      })()}
      {(side.cuts.length > 0 || side.problems.length > 0) && (
        <div className="mt-2 space-y-0.5 text-[11.5px]">
          {side.cuts.length > 0 && <p className="text-ff-text2">You'd drop {side.cuts.map((id) => data.players[id]?.name ?? id).join(', ')} to make room.</p>}
          {side.problems.map((p) => (
            <p key={p} className="text-ff-neg">
              {p}
            </p>
          ))}
        </div>
      )}
    </section>
  )
}

/** Players still on a team's roster, to add to what it sends, right where the side is being read. */
const InlinePicker = ({ team, deal, update, onDone }: { team: number; deal: Deal; update: DealUpdate; onDone: () => void }) => {
  const { data, analysis } = useFantasy()
  const me = analysis.myRosterId!
  const rosters = useMemo(() => rostersOf(analysis), [analysis])
  const perWeek = analysis.horizon.perWeek
  const moving = new Set(deal.moves.map((m) => m.player))
  const left = (rosters[team] ?? []).filter((id) => data.players[id] && !moving.has(id)).sort((a, b) => (perWeek[b] ?? 0) - (perWeek[a] ?? 0))
  return (
    <div className="ff-fade-in mt-1.5 border border-ff-line2 bg-ff-bg">
      <div className="flex h-10 items-center justify-between gap-2 border-b border-ff-line pl-3 md:h-9">
        <span className="ff-label truncate">{team === me ? 'Your roster' : `${analysis.teamById[team]?.name}'s roster`}</span>
        <button type="button" onClick={onDone} className="h-full px-3.5 text-[12.5px] font-medium text-ff-accent hover:bg-ff-raised">
          Done
        </button>
      </div>
      <ul className="ff-scroll max-h-[264px] divide-y divide-ff-line overflow-y-auto overscroll-contain">
        {left.map((id) => (
          <li key={id}>
            <button type="button" onClick={() => (update((d) => togglePlayer(d, id, rosters, me)), haptic.toggle())} className="flex h-11 w-full min-w-0 items-center gap-2.5 px-3 text-left hover:bg-ff-raised">
              <PlayerAvatar id={id} player={data.players[id]} size={26} />
              <span className="min-w-0 flex-1 truncate text-[13px] text-ff-text">{data.players[id]?.name}</span>
              <span className="font-mono text-[10.5px] text-ff-muted">
                {data.players[id]?.pos} · {fmt(perWeek[id])}
              </span>
              <span aria-hidden className="flex h-6 w-6 items-center justify-center border border-ff-line2 text-ff-text2">
                <AddIcon size={11} />
              </span>
            </button>
          </li>
        ))}
        {!left.length && <li className="px-3 py-3 text-[12px] text-ff-muted">Everyone on this roster is already in the trade.</li>}
      </ul>
    </div>
  )
}

/**
 * One line of a side, sent or received, and every line has the same parts: a 28px face (or a $ tile), what it is,
 * then where it goes or comes from, then ×. Sends and gets read alike, so a side reads as two lists, not a form.
 */
const SideRow = ({ lead, children, where, onRemove, removeLabel, wide }: { lead: ReactNode; children: ReactNode; where?: ReactNode; onRemove?: () => void; removeLabel?: string; /** Needs more room before what trails it fits beside it. */ wide?: boolean }) => (
  // Where it goes wraps under the name when both cannot fit, rather than cut the name short.
  <li className="ff-fade-in flex min-h-[48px] flex-wrap items-center gap-x-2.5 md:min-h-[44px]">
    <span className={cx('flex min-w-0 flex-1 items-center gap-2.5', wide ? 'basis-[15.5rem]' : 'basis-[10rem]')}>
      {lead}
      <span className="min-w-0 flex-1">{children}</span>
    </span>
    <span className="ms-auto flex shrink-0 items-center gap-1">
      {where}
      {onRemove ? <RemoveButton label={removeLabel ?? 'Take it out'} onClick={onRemove} /> : <span aria-hidden className="w-ctl-sm" />}
    </span>
  </li>
)

/** The square tile money sits on, the size of a face, so a FAAB line lines up with the players. */
const DollarTile = ({ dashed }: { dashed?: boolean }) => (
  <span aria-hidden className={cx('flex h-7 w-7 shrink-0 items-center justify-center border font-mono text-[12px]', dashed ? 'border-dashed border-ff-line2 text-ff-muted' : 'border-ff-line2 bg-ff-sunken text-ff-text2')}>
    $
  </span>
)

/** "to Team X" or "from Team X" where nothing is to be chosen: the same place and type as the picker. */
const Where = ({ dir, team }: { dir: 'to' | 'from'; team: string }) => (
  <span className="flex h-ctl-sm max-w-[148px] items-center gap-1 px-2 font-mono text-[11px] text-ff-muted md:px-1.5 md:text-[10.5px]">
    {dir} <span className="truncate text-ff-text2" title={team}>{team}</span>
  </span>
)

/** One direction of a side: its heading and tally, then the lines. */
const Flow = ({ title, tally, children, tint }: { title: string; tally: string; children: ReactNode; tint?: boolean }) => (
  <div className={cx('px-3 pb-2 pt-2.5', tint && 'bg-ff-sunken/50')}>
    <div className="flex h-5 items-center justify-between gap-2">
      <h4 className="ff-label">{title}</h4>
      {tally && <span className="font-mono text-[10.5px] text-ff-muted">{tally}</span>}
    </div>
    <ul className="mt-1 divide-y divide-ff-line/70">{children}</ul>
  </div>
)

const tallyOf = (players: number, dollars: number) =>
  [players && `${players} player${players === 1 ? '' : 's'}`, dollars > 0 && `$${dollars}`].filter(Boolean).join(' + ')

/** One team's side of the deal, editable in place: what it sends (×, where to, add more, FAAB), what it gets, its read. */
const SideCard = ({
  side,
  deal,
  update,
  accept,
  adding,
  setAdding,
}: {
  side: DealSide
  deal: Deal
  update: DealUpdate
  accept?: AcceptRead
  adding: boolean
  setAdding: (on: boolean) => void
}) => {
  const { data, analysis, models } = useFantasy()
  const me = analysis.myRosterId!
  const players = data.players
  const perWeek = analysis.horizon.perWeek
  const faab = data.tradeFaab ? models.faab : null
  const mine = side.rosterId === me
  const team = analysis.teamById[side.rosterId]
  const many = deal.teams.length > 2
  const out = deal.faab.find((x) => x.from === side.rosterId)
  const others = deal.teams.filter((t) => t !== side.rosterId)
  const left = faab?.remaining[side.rosterId] ?? 0
  const tone = toneOf(side.net.mid)
  const nameOf = (t: number) => (t === me ? 'You' : (analysis.teamById[t]?.name ?? ''))
  const band: Tone = accept ? oddsLabel(accept.index).tone : 'neutral'
  const take = (id: string) => update((d) => ({ ...d, moves: d.moves.filter((m) => m.player !== id) }))
  const faabTo = out?.to ?? others[0]
  // What comes in, FAAB by who pays it (in a bigger deal it can come from more than one team).
  const faabIn = deal.faab.filter((x) => x.to === side.rosterId && x.dollars > 0)
  const sub = (id: string) => `${fmt(perWeek[id])}/wk`

  return (
    <section aria-label={mine ? 'Your side' : `${team?.name}'s side`} className="border border-ff-line bg-ff-panel">
      <header className="flex min-h-[48px] items-center justify-between gap-2 border-b border-ff-line px-3 py-1.5">
        <span className="flex min-w-0 items-center gap-2">
          <TeamName id={side.rosterId} size={24} className="text-[13.5px] font-medium" />
          {mine && <span className="ff-label shrink-0">your side</span>}
        </span>
        {!mine && (
          <span className="shrink-0 text-right leading-tight">
            <span className={cx('num block text-[14px] font-medium', TEXT[tone])}>
              {fmtSigned(side.net.mid, 1)}
              <span className="ml-0.5 font-mono text-[9.5px] font-normal text-ff-muted">/wk</span>
            </span>
            <span className="block font-mono text-[10px] text-ff-muted">
              better {side.weeksBetter} of {side.perWeek.length} wks
            </span>
          </span>
        )}
      </header>

      {!mine && accept && (
        <div className={cx('border-b px-3 py-2', WASH[band])}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="ff-label">Would they?</span>
            <OddsWord index={accept.index} className="text-[14px]" />
          </div>
          {accept.signals[0] && (
            <p className="mt-0.5 text-[11.5px] leading-snug text-ff-text2">
              {accept.signals
                .map((x) => x.text)
                .slice(0, 2)
                .join('; ')}
            </p>
          )}
        </div>
      )}

      <Flow title={mine ? 'You send' : 'Sends'} tally={tallyOf(side.sends.length, out?.dollars ?? 0)}>
        {side.sends.map((id) => {
          const to = deal.moves.find((m) => m.player === id)?.to
          return (
            <SideRow
              key={id}
              lead={null}
              where={
                many && to != null ? (
                  <DestPicker label={`Send ${players[id]?.name} to`} value={to} teams={others} onChange={(t) => update((d) => redirectPlayer(d, id, t))} />
                ) : null
              }
              onRemove={() => take(id)}
              removeLabel={`Take ${players[id]?.name} out`}
            >
              <PlayerName player={players[id]} id={id} size={28} sub={sub(id)} />
            </SideRow>
          )
        })}
        {adding ? (
          <li className="py-1.5">
            <InlinePicker team={side.rosterId} deal={deal} update={update} onDone={() => setAdding(false)} />
          </li>
        ) : (
          <li>
            {/* Shaped like a line of the list (a tile where the face goes), so adding reads as the next line. */}
            <button type="button" onClick={() => setAdding(true)} className="transition-colors group -mx-1 flex min-h-[48px] w-[calc(100%+8px)] items-center gap-2.5 px-1 text-left hover:bg-ff-raised md:min-h-[44px]">
              <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center border border-dashed border-ff-line2 text-ff-muted group-hover:border-ff-text2 group-hover:text-ff-text">
                <AddIcon size={12} />
              </span>
              <span className="min-w-0 truncate text-[13px] text-ff-text2 group-hover:text-ff-text">
                {mine ? 'Add a player of yours' : `Add a player of theirs`}
              </span>
            </button>
          </li>
        )}
        {faab && (
          <SideRow
            wide
            lead={<DollarTile dashed={!out?.dollars} />}
            where={
              many ? (
                <DestPicker
                  label={`Send ${mine ? 'your' : `${team?.name}'s`} FAAB to`}
                  value={faabTo}
                  teams={others}
                  onChange={(t) => update((d) => setDealFaab(d, side.rosterId, d.faab.find((x) => x.from === side.rosterId)?.dollars ?? 0, t))}
                />
              ) : (
                <Where dir="to" team={nameOf(faabTo)} />
              )
            }
            onRemove={out?.dollars ? () => update((d) => setDealFaab(d, side.rosterId, 0)) : undefined}
            removeLabel="Take the FAAB out"
          >
            {/* A sentence with a blank in it: "Add FAAB $[  ] of $164". */}
            <label className="flex items-center gap-x-1.5 whitespace-nowrap text-[13px] text-ff-text2">
              <span>Add FAAB</span>
              <span className="flex h-ctl-sm items-center border border-ff-line2 bg-ff-bg focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ff-accent">
                <span aria-hidden className="pl-2 font-mono text-[11px] text-ff-muted">
                  $
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  enterKeyHint="done"
                  min={0}
                  max={left}
                  value={out?.dollars || ''}
                  placeholder="0"
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(left, Math.round(Number(e.target.value) || 0)))
                    // Its destination passed through, so clearing the field to type a new figure keeps where it goes.
                    update((d) => setDealFaab(d, side.rosterId, n, d.faab.find((x) => x.from === side.rosterId)?.to))
                  }}
                  className="num h-full w-14 appearance-none bg-transparent px-1 text-[16px] text-ff-text outline-none placeholder:text-ff-muted [-moz-appearance:textfield] md:w-12 md:text-[12.5px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  aria-label={`${mine ? 'FAAB you add' : `FAAB ${team?.name} adds`}, of $${left} left`}
                />
              </span>
              <span aria-hidden className="font-mono text-[11px] text-ff-muted">
                of ${left}
              </span>
            </label>
          </SideRow>
        )}
      </Flow>

      <div className="border-t border-ff-line">
        <Flow title={mine ? 'You get' : 'Gets'} tally={tallyOf(side.receives.length, faabIn.reduce((a, x) => a + x.dollars, 0))} tint>
          {side.receives.map((id) => {
            const from = deal.moves.find((m) => m.player === id)?.from
            return (
              <SideRow key={id} lead={null} where={many && from != null ? <Where dir="from" team={nameOf(from)} /> : null} onRemove={() => take(id)} removeLabel={`Take ${players[id]?.name} out`}>
                <PlayerName player={players[id]} id={id} size={28} sub={sub(id)} />
              </SideRow>
            )
          })}
          {faabIn.map((x) => (
            <SideRow key={`faab-${x.from}`} lead={<DollarTile />} where={many ? <Where dir="from" team={nameOf(x.from)} /> : null}>
              <span className="num text-[13px] text-ff-text">${x.dollars}</span>
              <span className="ms-1.5 font-mono text-[10.5px] text-ff-muted">FAAB</span>
            </SideRow>
          ))}
          {!side.receives.length && !faabIn.length && <li className="py-2 text-[12.5px] text-ff-muted">Nothing yet</li>}
        </Flow>
      </div>

      {!mine && (side.cuts.length > 0 || side.problems.length > 0) && (
        <div className="space-y-0.5 border-t border-ff-line px-3 py-2 text-[11.5px]">
          {side.cuts.length > 0 && <p className="text-ff-muted">Drops {side.cuts.map((id) => players[id]?.name ?? id).join(', ')} to make room.</p>}
          {side.problems.map((p) => (
            <p key={p} className="text-ff-neg">
              {p}
            </p>
          ))}
        </div>
      )}
    </section>
  )
}

const Review = ({ deal, update, pricing, onPick, split, onAsk }: { deal: Deal; update: DealUpdate; pricing: DealPricing; onPick: () => void; split: boolean; onAsk?: () => void }) => {
  const many = deal.teams.length > 2
  const { analysis } = useFantasy()
  const me = analysis.myRosterId!
  const { read, accept, odds, stale } = pricing
  const [adding, setAdding] = useState<number | null>(null)
  const mine = read?.sides.find((s) => s.rosterId === me)

  if (deal.teams.length < 2 || !dealActive(deal) || !read) {
    const none = deal.teams.length < 2
    // A deal with something in it but no weeks left to price it over: say so, rather than wait on a price that never comes.
    const unpriced = !none && dealActive(deal) && pricing.unpriced
    return (
      <div className="px-4 py-10 text-center">
        <span aria-hidden className="mx-auto mb-3 flex h-10 w-10 items-center justify-center border border-ff-line2 text-ff-muted">
          <TradeIcon size={16} />
        </span>
        <p className="text-[14px] font-medium text-ff-text">{none ? 'Pick a partner to start' : unpriced ? "Season's over" : dealActive(deal) ? 'Calculating…' : 'Pick players to move'}</p>
        <p className="mx-auto mt-1 max-w-[300px] text-[12.5px] text-ff-muted">
          {none
            ? 'Any team in the league. Add more for a three- or four-way trade.'
            : unpriced
              ? 'No weeks are left to project a trade over.'
              : 'Each player you pick goes to the other side, or to the team you choose in a bigger trade. FAAB can go on any side.'}
        </p>
        {!split && (
          <button type="button" onClick={onPick} className="transition-colors mt-4 h-ctl-md border border-ff-line2 px-4 text-[13px] text-ff-text hover:bg-ff-raised">
            {none ? 'Pick a partner' : 'Open the rosters'}
          </button>
        )}
      </div>
    )
  }
  const sides = [...read.sides].sort((a, b) => Number(b.rosterId === me) - Number(a.rosterId === me))
  return (
    <div className="space-y-2.5 px-3 py-3 md:px-4">
      {mine && <Hero side={mine} odds={odds} stale={stale} many={many} deal={deal} onAsk={onAsk} />}
      <div className={cx('space-y-2.5 transition-opacity', stale && '[&_.num]:opacity-60')}>
        {sides.map((s) => (
          <SideCard key={s.rosterId} side={s} deal={deal} update={update} accept={accept[s.rosterId]} adding={adding === s.rosterId} setAdding={(on) => setAdding(on ? s.rosterId : null)} />
        ))}
      </div>
      <Footnote label="What the numbers mean">
        Lineup is each team&apos;s best lineup week by week, before and after, with extra players dropped. Trade value is how managers see players: big names cost more, streamers less. FAAB counts for part of what it buys on waivers, more for a team that&apos;s nearly out, so it shows as a range.
      </Footnote>
    </div>
  )
}

// ---- The whole builder ----

const STEPS = ['pick', 'review'] as const

/**
 * The step switch under a phone header: Pick, then Review, with what is moving counted in words on the Review tab
 * ("Review · 3 moving"). One tab stop; the arrows, Home and End move between the two.
 */
const StepTabs = ({ step, setStep, count, ids }: { step: BuilderStep; setStep: (s: BuilderStep) => void; count: number; ids: string }) => {
  const list = useRef<HTMLDivElement>(null)
  const onKey = (e: React.KeyboardEvent) => {
    const at = STEPS.indexOf(step)
    const i = e.key === 'ArrowRight' || e.key === 'ArrowLeft' ? 1 - at : e.key === 'Home' ? 0 : e.key === 'End' ? 1 : -1
    if (i < 0) return
    e.preventDefault()
    setStep(STEPS[i])
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-step="${STEPS[i]}"]`)?.focus())
  }
  return (
    <div ref={list} role="tablist" aria-label="Steps" onKeyDown={onKey} className="grid shrink-0 grid-cols-2 border-b border-ff-line">
      {STEPS.map((s) => (
        <button
          key={s}
          id={`${ids}-${s}`}
          type="button"
          role="tab"
          data-step={s}
          aria-selected={step === s}
          aria-controls={`${ids}-panel`}
          tabIndex={step === s ? 0 : -1}
          onClick={() => setStep(s)}
          className={cx('relative flex h-11 items-center justify-center gap-1.5 text-[13px] focus-visible:-outline-offset-2', step === s ? 'font-medium text-ff-text' : 'text-ff-muted hover:text-ff-text2')}
        >
          {s === 'pick' ? 'Pick players' : 'Review'}
          {s === 'review' && count > 0 && (
            <span className={cx('num text-[12px] font-normal', step === s ? 'text-ff-text2' : 'text-ff-accent')}>
              <span aria-hidden className="text-ff-muted">· </span>
              {count} moving
            </span>
          )}
          <span aria-hidden className={cx('absolute inset-x-4 bottom-[-1px] h-[2px]', step === s ? 'bg-ff-text' : 'bg-transparent')} />
        </button>
      ))}
    </div>
  )
}

/** While picking: the deal so far in one fixed line, never pushing the rosters about. */
const Tray = ({ deal, pricing, onReview }: { deal: Deal; pricing: DealPricing; onReview: () => void }) => {
  const { data, analysis } = useFantasy()
  const me = analysis.myRosterId!
  const n = deal.moves.length
  const mine = pricing.read?.sides.find((s) => s.rosterId === me)
  const v = mine ? (mine.faab ? mine.net.mid : mine.lineup) : null
  const ready = dealActive(deal)
  return (
    <div className="flex h-[60px] shrink-0 items-center gap-2.5 border-t border-ff-line bg-ff-panel px-3">
      {n > 0 ? (
        <>
          <span className="flex shrink-0 -space-x-2" aria-hidden>
            {deal.moves.slice(0, 4).map((m) => (
              <span key={m.player} className="tb-pop rounded-[2px] ring-2 ring-ff-panel">
                <PlayerAvatar id={m.player} player={data.players[m.player]} size={28} />
              </span>
            ))}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[13.5px] font-medium text-ff-text">{n} moving</span>
            <span className={cx('num block truncate text-[11px] transition-opacity', v == null ? 'text-ff-muted' : TEXT[toneOf(v)], pricing.stale && 'opacity-50')}>
              {v == null ? (
                pricing.unpriced ? 'no weeks left' : 'calculating…'
              ) : (
                <>
                  {fmtSigned(v, 1)}/wk<span className="max-[359px]:hidden"> for you</span>
                </>
              )}
            </span>
          </span>
        </>
      ) : (
        <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ff-muted">{deal.teams.length < 2 ? 'Pick a partner to see their roster' : 'Pick players to put in the trade'}</span>
      )}
      {/* A plain button: the tray is the builder's own furniture, not the page's one big action. */}
      <Button size="lg" onClick={onReview} disabled={!ready} className="font-medium enabled:border-ff-line2 disabled:!opacity-100 disabled:text-ff-muted">
        Review <ChevronIcon dir="right" size={11} />
      </Button>
    </div>
  )
}

/** Set by a switch, read by the header that mounts for the trade switched to. */
let switched = false

/** One open trade, as the header's switcher shows it. */
export type TradeTab = { id: string; label: number; line: string; current: boolean }

/**
 * Header: what this is (and which of the open trades), the deal in a line, then the switcher between open trades,
 * new, minimize and close. `actions` sits before them (the compare toggle, where there is room for it).
 */
export const BuilderHeader = ({
  summary,
  onMinimize,
  onClose,
  onNew,
  tabs,
  onSwitch,
  actions,
  titleId,
}: {
  summary: ReactNode
  onMinimize: () => void
  onClose: () => void
  /** Start another trade beside this one (this one minimizes). */
  onNew?: () => void
  /** Every open trade, by number, when there is more than one. */
  tabs?: TradeTab[] | null
  onSwitch?: (id: string) => void
  actions?: ReactNode
  titleId: string
}) => {
  const many = !!tabs && tabs.length > 1
  const cur = tabs?.find((t) => t.current)
  const list = useRef<HTMLDivElement>(null)
  // Switching remounts the builder for the other trade, header and all, so the pressed tab's focus is put back on
  // the new header's tab.
  const go = (id: string) => {
    switched = true
    onSwitch?.(id)
  }
  useEffect(() => {
    if (!switched) return
    switched = false
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true })
  }, [])
  // The switcher is one tab stop: arrows move along it (and switch), as the step and roster tabs do.
  const onKey = (e: React.KeyboardEvent) => {
    if (!tabs) return
    const at = tabs.findIndex((t) => t.current)
    const n = tabs.length
    const i = e.key === 'ArrowRight' ? (at + 1) % n : e.key === 'ArrowLeft' ? (at - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (i < 0) return
    e.preventDefault()
    if (i !== at) go(tabs[i].id)
  }
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-ff-line pl-3 pr-1.5 md:gap-2.5 md:pl-4 md:pr-2">
      <div className="min-w-0 flex-1 leading-tight">
        <h2 id={titleId} className="truncate text-[15px] font-medium text-ff-text">
          {many && cur ? `Trade ${cur.label}` : 'Trade builder'}
        </h2>
        <p className="truncate font-mono text-[10.5px] text-ff-muted">{summary}</p>
      </div>
      {actions}
      {many && (
        // The header's controls are all the medium step, this strip's frame included (a phone's 40px keeps the title room
        // beside five of them); its tabs fill it.
        <div ref={list} role="tablist" aria-label="Open trades" onKeyDown={onKey} className="flex h-ctl-md shrink-0 border border-ff-line">
          {tabs!.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.current}
              tabIndex={t.current ? 0 : -1}
              aria-label={`Trade ${t.label}: ${t.line}`}
              title={`Trade ${t.label}: ${t.line}`}
              onClick={() => !t.current && (haptic.tick(), go(t.id))}
              className={cx(
                'num relative flex h-full w-9 items-center justify-center text-[13px] [&:not(:first-child)]:border-l [&:not(:first-child)]:border-ff-line md:w-8 md:text-[12.5px]',
                t.current ? 'bg-ff-raised font-medium text-ff-text' : 'text-ff-muted hover:bg-ff-raised hover:text-ff-text',
              )}
            >
              {t.label}
              {t.current && <span aria-hidden className="absolute inset-x-0 -top-px h-[2px] bg-ff-accent" />}
            </button>
          ))}
        </div>
      )}
      {onNew && (
        <button
          type="button"
          onClick={onNew}
          aria-label="New trade"
          title="Start another trade; this one stays minimized"
          className={cx('transition-colors flex h-ctl-md shrink-0 items-center justify-center gap-1.5 text-[12.5px] text-ff-text2 hover:bg-ff-raised hover:text-ff-text', many ? 'w-ctl-md md:w-auto md:px-2.5' : 'px-2.5')}
        >
          <AddIcon size={12} />
          <span className={cx(many && 'max-md:sr-only')}>New</span>
        </button>
      )}
      <button type="button" onClick={onMinimize} aria-label="Minimize the builder" title="Minimize (Esc)" className="transition-colors flex size-ctl-md shrink-0 items-center justify-center text-ff-text2 hover:bg-ff-raised hover:text-ff-text">
        <Glyph d={MINIMIZE} />
      </button>
      <button type="button" onClick={() => (haptic.warn(), onClose())} aria-label="Close and discard the trade" title="Discard the trade (you can undo)" className="transition-colors flex size-ctl-md shrink-0 items-center justify-center text-ff-text2 hover:bg-ff-raised hover:text-ff-neg">
        <Glyph d={CLOSE} />
      </button>
    </header>
  )
}

/**
 * The builder. `steps`: Pick and Review as two steps of one panel, with a tray carrying the deal while picking
 * (phones, narrow windows). `split`: both at once, Pick on the left and Review on the right (wide screens).
 */
const TradeBuilder = ({
  deal,
  update,
  pricing,
  step,
  setStep,
  view,
  setView,
  layout,
  header,
  onClear,
  reviewAction,
  onAsk,
}: {
  deal: Deal
  update: DealUpdate
  pricing: DealPricing
  step: BuilderStep
  setStep: (s: BuilderStep) => void
  view: number
  setView: (t: number) => void
  layout: BuilderLayout
  header: ReactNode
  onClear: () => void
  /** An action for the review step's footer (the compare toggle, on a phone, where the header has no room for it). */
  reviewAction?: ReactNode
  /** Assistant GM is being asked about this deal: the builder steps aside (minimizes) so the GM is in front. */
  onAsk?: () => void
}) => {
  const { analysis } = useFantasy()
  const me = analysis.myRosterId
  const ids = useId()
  const many = deal.teams.length > 2
  // The price, said to screen readers once it settles: one polite region that is always there, keeping the last
  // settled figure while a newer deal is priced, so each edit is heard once and never as a stale figure.
  const said = useRef('')
  if (!pricing.stale) {
    const mine = pricing.read?.sides.find((x) => x.rosterId === me)
    const v = mine ? (mine.faab ? mine.net.mid : mine.lineup) : null
    said.current =
      v == null
        ? ''
        : `${deal.moves.length} moving. ${fmtSigned(v, 1)} points a week for you.${pricing.odds != null ? ` ${oddsHead(many)} ${oddsLabelOf(pricing.odds).label}.` : ''}`
  }
  const live = (
    <p role="status" className="sr-only">
      {said.current}
    </p>
  )
  const scroller = useRef<HTMLDivElement>(null)
  const rosterTop = useRef<HTMLDivElement>(null)
  // Picking a team from its card brings its roster up, under the tabs.
  const showRoster = (t: number) => {
    setView(t)
    const box = scroller.current
    const top = rosterTop.current
    if (box && top && box.scrollTop < top.offsetTop) box.scrollTo({ top: top.offsetTop, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }
  const goStep = (s: BuilderStep) => {
    if (s !== step) haptic.tick()
    setStep(s)
    scroller.current?.scrollTo({ top: 0 })
  }

  if (layout === 'split') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {header}
        {live}
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="ff-scroll flex min-h-0 flex-col overflow-y-auto overscroll-contain border-r border-ff-line">
            <TeamsSection deal={deal} update={update} onView={setView} onClear={onClear} />
            {deal.teams.length > 1 ? (
              <div className="px-4 pb-4 pt-3">
                <Rosters deal={deal} update={update} view={view} onView={setView} />
              </div>
            ) : (
              <div className="m-4 flex min-h-[160px] flex-1 items-center justify-center border border-dashed border-ff-line2 px-6 text-center text-[12.5px] text-ff-muted">
                Pick a partner and both rosters open here.
              </div>
            )}
          </div>
          <div className="ff-scroll min-h-0 overflow-y-auto overscroll-contain bg-ff-bg">
            <Review deal={deal} update={update} pricing={pricing} onPick={() => {}} split onAsk={onAsk} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header}
      {live}
      <StepTabs step={step} setStep={goStep} count={deal.moves.length} ids={ids} />
      {/* Scroll chains to the sheet at the top, so pulling down from there minimizes it. */}
      <div ref={scroller} role="tabpanel" id={`${ids}-panel`} aria-labelledby={`${ids}-${step}`} className="ff-scroll relative min-h-0 flex-1 overflow-y-auto">
        {step === 'pick' ? (
          <div key="pick" className="ff-fade-in">
            <TeamsSection deal={deal} update={update} onView={showRoster} onClear={onClear} />
            {deal.teams.length > 1 && (
              <div ref={rosterTop} className="px-3 pb-4 pt-3">
                <Rosters deal={deal} update={update} view={view} onView={setView} />
              </div>
            )}
          </div>
        ) : (
          <div key="review" className="ff-fade-in bg-ff-bg">
            <Review deal={deal} update={update} pricing={pricing} onPick={() => goStep('pick')} split={false} onAsk={onAsk} />
          </div>
        )}
      </div>
      {step === 'pick' ? (
        <Tray deal={deal} pricing={pricing} onReview={() => goStep('review')} />
      ) : (
        <div className="flex h-[60px] shrink-0 items-center gap-2 border-t border-ff-line bg-ff-panel px-3">
          {/* Back to the first step, named as its tab is (the tray's "Review →" is the way forward). */}
          <button type="button" onClick={() => goStep('pick')} className="transition-colors flex h-ctl-lg items-center gap-1.5 border border-ff-line2 px-3.5 text-[13px] text-ff-text hover:bg-ff-raised">
            <ChevronIcon dir="left" size={11} /> Pick players
          </button>
          <span className={cx('min-w-0 flex-1 truncate text-right font-mono text-[11px] text-ff-muted', reviewAction && 'max-[359px]:hidden')}>
            {pricing.odds != null && (
              <>
                <span className={cx(reviewAction && 'max-md:hidden')}>{oddsHead(many).toLowerCase()} </span>
                <OddsWord index={idx(pricing.odds)} className="text-[12.5px] font-sans" />
              </>
            )}
          </span>
          {reviewAction}
        </div>
      )}
    </div>
  )
}

export default TradeBuilder
