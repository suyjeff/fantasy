import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { pronouns } from '@/shared/lib/pronoun'
import type { Analysis } from '@/engine/analysis'
import { ACCEPT_VERSION, oddsLabel, oddsTitle, type AcceptRead } from '@/engine/behavior'
import { leverageOf, leverageRun, type Forecast, type ForecastInput, type Leverage, type TradeSides } from '@/engine/forecast'
import { askEngine } from '@/engine/engineClient'
import { runSim } from '@/engine/simRunner'
import { applyTrade, type TradeIdea } from '@/engine/trades'
import type { LeagueData } from '@/data/useLeagueData'
import { ContextNotes } from '@/shared/ui/ContextNotes'
import { dealFromIdea } from '@/engine/deal'
import { CompareToggle } from './useCompare'
import { ShareTradeButton } from '@/features/share/TradeShareButton'
import {
  BuildIcon,
  CardIcon,
  ChevronIcon,
  DetailIcon,
  RowsIcon,
  HapticSwitch,
  Avatar,
  Badge,
  Button,
  Chip,
  Figure,
  OddsMeter,
  OddsWord,
  PlayerAvatar,
  RichSegmented,
  RowCover,
  Segmented,
  WeekBars,
  cx,
  fmtSigned,
  pct,
} from '@/shared/ds'
import { InjuryTag } from '@/shared/ui/AvailabilityChip'
import { InsightMark } from '@/shared/ui/InsightMark'
import { useFantasy, useTradeRead } from '@/shared/store/fantasy'
import { PRICING_VERSION } from '@/engine/currency'
import { formText } from '@/engine/momentum'
import { lastName } from '@/shared/lib/names'
import { streakText } from '@/engine/power'
import { GRADE_LABEL, WHY_LABEL, ideaKey, type Grade, type GradeWhy } from '@/engine/grades'
import { haptic } from '@/shared/lib/haptics'
import { feedback } from '@/shared/lib/feedback'

export const SHAPE_LABEL: Record<TradeIdea['shape'], string> = {
  'one-for-one': 'Straight swap',
  consolidate: 'Consolidation',
  depth: 'Depth',
  swap: 'Package swap',
}

/** A cell's wash, by verdict: enough colour to tell the cells apart from each other and the page. */
const WASH: Record<'pos' | 'neg' | 'warn' | 'mid' | 'none', string> = {
  // An inset shadow lays the tint over the panel, not over the hairline grid behind it.
  pos: 'bg-ff-panel shadow-[inset_0_0_0_999px_rgb(var(--ff-pos)/0.07)]',
  neg: 'bg-ff-panel shadow-[inset_0_0_0_999px_rgb(var(--ff-neg)/0.06)]',
  warn: 'bg-ff-panel shadow-[inset_0_0_0_999px_rgb(var(--ff-warn)/0.08)]',
  mid: 'bg-ff-panel shadow-[inset_0_0_0_999px_rgb(var(--ff-mid)/0.07)]',
  none: 'bg-ff-panel',
}

const PlayerLine = ({ id, data, analysis, notes, side }: { id: string; data: LeagueData; analysis: Analysis; notes?: boolean; side: 'give' | 'get' }) => {
  const p = data.players[id]
  const ctx = data.context[id]
  const perWeek = analysis.horizon.perWeek[id]
  const play = ctx?.play
  const ecr = data.consensus?.byId[id]
  // Recent form, marked only where it favours you: a player you get off a dud, one you send off a spike.
  const form = analysis.form[id]
  const moment = form && (side === 'get' ? form.kind === 'buy-low' : form.kind === 'sell-high') ? form : null
  return (
    <div className="flex items-center gap-2.5 py-1.5">
      <PlayerAvatar id={id} player={p} size={34} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-13.5 font-medium text-ff-text">{p?.name ?? id}</span>
          {p?.injury && <InjuryTag status={p.injury} />}
          {moment && (
            <span
              className="shrink-0 cursor-help font-mono text-9.5 font-semibold uppercase text-ff-pos"
              title={`${formText(moment)[0].toUpperCase()}${formText(moment).slice(1)}. ${moment.kind === 'buy-low' ? `${pronouns(p?.pos).His} projection holds, but managers rate ${pronouns(p?.pos).him} lower` : `${pronouns(p?.pos).His} projection hasn’t moved, but managers rate ${pronouns(p?.pos).him} higher`}.`}
            >
              {moment.kind === 'buy-low' ? 'buy low' : 'sell high'}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-10.5 text-ff-muted">
          <span className="font-semibold text-ff-text2">{p?.pos}</span>
          <span>{p?.team ?? 'FA'}</span>
          {ecr?.posRank != null && (
            <span title="Experts' rank, rest of season">
              experts {p?.pos}
              {Math.round(ecr.posRank)}
            </span>
          )}
          {play != null && play < 0.85 && (
            <span className={cx('px-1', play < 0.75 ? 'bg-ff-neg/10 text-ff-neg' : 'bg-ff-warn/10 text-ff-warn')} title="Chance he plays in a given week">
              plays {pct(play)}
            </span>
          )}
        </div>
        {/* What you take on matters more than what you send: a role about to shrink, a hard playoff run. */}
        {notes && ctx?.notes.length ? (
          <div className="mt-1">
            <ContextNotes context={ctx} players={data.players} max={2} />
          </div>
        ) : null}
      </div>
      <Figure value={perWeek != null ? perWeek.toFixed(1) : '–'} className="shrink-0" title="Projected points a week, rest of season" />
    </div>
  )
}

/** The head over a side's players: which way they go, and the unit of the figures under it. */
const SideHead = ({ children }: { children: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-2">
    <span className="ff-label">{children}</span>
    <span className="ff-label">pts/wk</span>
  </div>
)

// Each trade's leverage, once per forecast and trade: run sliced in idle time on the shared simulation queue
// (src/engine/simRunner), one trade at a time, and kept for every card that shows the same trade. What has settled is kept
// beside the promise too, so a card that shows it again (a re-sort, a remount, the comparison) has it at once.
type LevCache = { pending: Map<string, Promise<Leverage | null>>; done: Map<string, Leverage | null> }
const leverageCache = new WeakMap<Forecast, LevCache>()
const cacheOf = (f: Forecast) => {
  let c = leverageCache.get(f)
  if (!c) leverageCache.set(f, (c = { pending: new Map(), done: new Map() }))
  return c
}
const leverageKey = (trade: TradeSides) => `${trade.me}:${[...trade.myRoster].sort().join(',')}|${trade.partner}:${[...trade.theirRoster].sort().join(',')}`
const leverageFor = (input: ForecastInput, f: Forecast, trade: TradeSides, key = leverageKey(trade)) => {
  const c = cacheOf(f)
  let hit = c.pending.get(key)
  if (!hit) {
    // In the engine's worker where it can be; else here, and rating the two rosters is work too: done in idle time, one
    // trade at a time, ahead of its simulation.
    const here = () =>
      (ratingQueue = ratingQueue.catch(() => {}).then(idle)).then(() => {
        const run = leverageRun(input, f, trade)
        return run ? runSim(run, { urgent: false }).then((post) => (post ? leverageOf(f, trade, post) : null)) : null
      })
    hit = askEngine(f, { what: 'leverage', trade })
      .then((a) => (a ? a.value : here()))
      .then((v) => {
        c.done.set(key, v)
        return v
      })
    c.pending.set(key, hit)
  }
  return hit
}
let ratingQueue: Promise<unknown> = Promise.resolve()
const idle = () =>
  new Promise<void>((r) => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 400 })
    else window.setTimeout(r, 16)
  })

/** Both rosters after a two-team trade, each side cutting its weakest if it ends up over the limit. */
export const useTradeSides = () => {
  const { analysis } = useFantasy('analysis')
  return useCallback(
    (partner: number, give: string[], get: string[]): TradeSides | null => {
      const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
      const them = analysis.teamById[partner]
      if (!me || !them) return null
      const pts = analysis.horizon.perWeek
      return {
        me: me.rosterId,
        partner: them.rosterId,
        myRoster: applyTrade(me.players, give, get, analysis.capacity, pts),
        theirRoster: applyTrade(them.players, get, give, analysis.capacity, pts),
      }
    },
    [analysis],
  )
}

/**
 * Playoff and title odds before and after, for each trade (null where there is none to run), on the same simulated
 * seasons, in idle time so what shows them paints first. A trade already run shows at once: undefined only while
 * one is still simulating, null where there is no forecast to run it on.
 */
export const useLeverages = (trades: (TradeSides | null)[]): (Leverage | null | undefined)[] => {
  const { models } = useFantasy('models')
  const f = models.forecast
  const keys = trades.map((t) => (t ? leverageKey(t) : null))
  const sig = keys.join('~')
  // Bumped as runs land, to show them; what to show is read from the cache, never held in state that could lag it.
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!f) return
    let live = true
    const c = cacheOf(f)
    trades.forEach((t, i) => {
      const k = keys[i]
      if (!t || !k || c.done.has(k)) return
      leverageFor(models.forecastInput, f, t, k).then(() => live && setTick((x) => x + 1))
    })
    return () => {
      live = false
    }
  }, [sig, f, models.forecastInput]) // eslint-disable-line react-hooks/exhaustive-deps
  // One array for as long as nothing in it changes, so a memo that takes it holds.
  return useMemo(() => keys.map((k) => (!f || !k ? null : cacheOf(f).done.get(k))), [sig, f, tick]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** One suggested trade's leverage (see useLeverages). */
const useLeverage = (idea: TradeIdea) => {
  const sidesOf = useTradeSides()
  const sides = useMemo(() => sidesOf(idea.partnerId, idea.give, idea.get), [sidesOf, idea])
  return useLeverages([sides])[0]
}

/** A change in probability as signed points: +0.9. */
const pt = (v: number | undefined) => (v === undefined ? '···' : fmtSigned(v * 100, 1))

type Signal = AcceptRead['signals'][number]

/**
 * Your call on whether they would take it. A grade pulls this manager's odds toward it from now on;
 * a reason ("won't move him", "asks too much") becomes a rule the trade read applies to every deal.
 */
const GradeBar = ({ idea, base, nm, posOf }: { idea: TradeIdea; base: AcceptRead; nm: (id: string) => string; posOf: (id: string) => string | undefined }) => {
  const { grades } = useFantasy('grades')
  const rec = grades.all[ideaKey(idea)]
  const pick = (g: Grade) => {
    // Picking the grade you already gave takes it back (a lighter tick than the save's tap, which the control plays).
    // Either way the choice is heard, as a menu's pick is.
    feedback.select()
    if (rec?.grade === g) {
      grades.set(idea, null)
      haptic.tick()
    } else grades.set(idea, { grade: g, x: base.logit, m: ACCEPT_VERSION, capped: base.capped || undefined, ask: base.perceivedAsk, v: PRICING_VERSION, why: g === 'yes' ? undefined : rec?.why, player: g === 'yes' ? undefined : rec?.player })
  }
  const because = (why: GradeWhy, player?: string) =>
    rec && grades.set(idea, { grade: rec.grade, x: rec.x, m: rec.m, capped: rec.capped, ask: rec.ask, v: rec.v, ...(rec.why === why && rec.player === player ? {} : { why, player }) })
  const givePos = [...new Set(idea.give.map(posOf).filter(Boolean))].join('/')
  const reasons: { why: GradeWhy; player?: string; label: string }[] = [
    ...idea.get.map((id) => ({ why: 'untouchable' as const, player: id, label: `won't move ${nm(id).split(' ').slice(-1)[0]}` })),
    { why: 'lopsided', label: WHY_LABEL.lopsided },
    { why: 'fit', label: `doesn't need ${givePos || 'it'}` },
    { why: 'dormant', label: WHY_LABEL.dormant },
  ]
  return (
    <div className="space-y-1.5 border-t border-ff-line px-3 py-2">
      {/* One row at any width: the question, three answers filling the space, and a mark once saved. */}
      <div className="flex items-center gap-2">
        <span className="ff-label shrink-0">Would they?</span>
        <span className="min-w-0 flex-1 sm:max-w-[300px]">
          <Segmented<Grade | ''>
            size="sm"
            block
            label="Would they take it?"
            manual
            feel="tap"
            again
            value={rec?.grade ?? ''}
            onChange={(g) => g && pick(g)}
            options={[
              { key: 'yes', label: 'Yes', title: 'They would take this or close to it' },
              { key: 'maybe', label: 'Maybe', title: 'Worth a message, not a sure thing' },
              { key: 'no', label: 'No', title: 'Not happening' },
            ]}
          />
        </span>
        {rec && (
          <span aria-hidden className="shrink-0 font-mono text-10 text-ff-pos">
            saved
          </span>
        )}
        {/* On the page before it has anything to say, so the word is announced when it arrives. */}
        <span role="status" className="sr-only">
          {rec ? 'Saved' : ''}
        </span>
      </div>
      {rec && rec.grade !== 'yes' && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Why not">
          <span className="me-0.5 text-11 text-ff-muted">Why?</span>
          {reasons.map((r) => {
            const on = rec.why === r.why && (r.why !== 'untouchable' || rec.player === r.player)
            return (
              <button
                key={`${r.why}:${r.player ?? ''}`}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  // On or off (a second press takes the reason back): a toggle either way.
                  because(r.why, r.player)
                  haptic.toggle()
                }}
                className={cx(
                  'border px-1.5 py-0.5 text-11 transition-colors',
                  on ? 'border-ff-accent bg-ff-accent/10 text-ff-text' : 'border-ff-line text-ff-text2 hover:border-ff-line2 hover:text-ff-text',
                )}
              >
                {r.label}
                <HapticSwitch />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The other ways to land the same players from this team, each with its gain and what sets it apart. */
const OptionTabs = ({ versions, v, setV, getName, nm }: { versions: TradeIdea[]; v: number; setV: (i: number) => void; getName: string; nm: (id: string) => string }) => {
  const id = useId()
  return (
    <div className="border-b border-ff-line px-3 pb-2.5 pt-2">
      <div id={id} aria-hidden className="mb-1 flex items-baseline justify-between gap-2 pe-2.75">
        <span className="ff-label min-w-0 truncate">Ways to get {getName}</span>
        <span className="ff-label shrink-0">+pts/wk</span>
      </div>
      <RichSegmented<string>
        label={`Ways to get ${getName}`}
        value={String(v)}
        onChange={(k) => setV(Number(k))}
        options={versions.map((x, i) => {
          // The players only some options send, else its shape.
          const own = x.give.filter((p) => !versions.every((o) => o.give.includes(p)))
          const detail = own.length ? `with ${own.map((p) => lastName(nm(p))).join(', ')}` : `${x.give.length}-for-${x.get.length}`
          return {
            key: String(i),
            label: (
              <>
                Option {i + 1}
                <span className="sr-only"> of {versions.length},</span>
              </>
            ),
            aside: fmtSigned(x.myGain, 1),
            detail,
            detailTitle: `You send ${x.give.map(nm).join(', ')}`,
          }
        })}
      />
    </div>
  )
}

const TradeCard = ({
  versions,
  data,
  analysis,
  tag,
  gradeMoved,
  onBuild,
  view = 'players',
}: {
  /** Ways to land the same players from the same team, best first. */
  versions: TradeIdea[]
  data: LeagueData
  analysis: Analysis
  /** A short distinction, e.g. "Best for you". */
  tag?: string
  /** Your grades moved this team's odds: the grades note on the Trades page names it. */
  gradeMoved?: 'up' | 'down'
  onBuild?: (idea: TradeIdea) => void
  /** Players: who moves and the verdict. Breakdown adds every reason, their side and the week-by-week gain. */
  view?: Exclude<TradeView, 'summary'>
}) => {
  const { models, grades } = useFantasy('models', 'grades')
  const [v, setV] = useState(0)
  const open = view === 'breakdown'
  const idea = versions[Math.min(v, versions.length - 1)]
  const team = analysis.teamById[idea.partnerId]
  const season = analysis.seasonById[idea.partnerId]
  const players = data.players
  const nm = (id: string) => players[id]?.name ?? id
  const readOf = useTradeRead()
  // The bare read is what a new grade is measured against; the card shows it with your grades applied.
  const base = useMemo(() => readOf(idea, false), [readOf, idea])
  const read = useMemo(() => grades.apply(base, idea), [grades, base, idea])
  const lev = useLeverage(idea)
  // The deal as the builder and the comparison hold it.
  const asDeal = useMemo(() => (analysis.myRosterId != null ? dealFromIdea(analysis.myRosterId, idea.partnerId, idea.give, idea.get) : null), [analysis.myRosterId, idea])
  const mood = models.momentum.teams[idea.partnerId]
  const need = analysis.needs[idea.partnerId]?.worstPos

  // Why they would (or would not) say yes, strongest first: what the deal does for them, then who they are.
  const signals: Signal[] = []
  if (idea.fills) signals.push({ text: `fills their ${idea.fills.slot} hole, ${idea.fills.before.toFixed(1)} to ${idea.fills.after.toFixed(1)}`, tone: 'pos' })
  if (idea.theirGain >= 0.25) signals.push({ text: `they gain ${idea.theirGain.toFixed(1)}/wk`, tone: 'pos' })
  else if (idea.theirGain <= -0.25) signals.push({ text: `they lose ${Math.abs(idea.theirGain).toFixed(1)}/wk`, tone: 'neg' })
  signals.push(...read.signals)
  const shown = open ? signals : signals.slice(0, 3)
  // Their playoff odds land seconds later (a season simulation per trade), so that reason keeps the row's last place:
  // a blank chip of its own length while it is worked out, then the reason. If there turns out to be none, the slot
  // stays as blank space when nothing else on its line is as tall, so the row (and the buttons under it) never shrink;
  // anywhere else it simply goes, as nothing follows it and its line keeps its height.
  const playoff: Signal | null = lev && Math.abs(lev.partner.playoffs) >= 0.005 ? { text: `their playoff odds ${pt(lev.partner.playoffs)}%`, tone: lev.partner.playoffs > 0 ? 'pos' : 'neg' } : null
  const slot = useRef<HTMLSpanElement>(null)
  const holdSlot = useRef(false)
  useLayoutEffect(() => {
    if (lev !== undefined || !slot.current) return
    // Held when nothing on its line is as tall as it (alone, or beside only the "+N more" text): taking it away would
    // shorten the row.
    const own = slot.current.getBoundingClientRect()
    let tallest = 0
    for (let e = slot.current.previousElementSibling; e; e = e.previousElementSibling) {
      const r = e.getBoundingClientRect()
      if (r.height && r.bottom > own.top + 1 && r.top < own.bottom - 1) tallest = Math.max(tallest, r.height)
    }
    holdSlot.current = tallest < own.height - 0.5
  })
  const slotKind = lev === undefined ? 'pending' : playoff ? 'reason' : holdSlot.current ? 'held' : null
  // The chance in words, the cell washed in its band's colour.
  const wash = oddsLabel(read.index).tone
  const playoffTone = lev && lev.me.playoffs > 0.002 ? 'pos' : lev && lev.me.playoffs < -0.002 ? 'neg' : undefined

  return (
    <article className={cx('ff-tcard flex min-w-0 flex-col border border-ff-line bg-ff-panel transition-opacity', read.ruledOut && 'opacity-60 hover:opacity-100 focus-within:opacity-100')}>
      {/* The tags share the name's line while it keeps 8rem, else wrap under it; the meta line runs full width below. */}
      <header className="flex items-start gap-2 border-b border-ff-line px-3 py-2">
        <Avatar src={team?.avatar ?? null} name={team?.name ?? '?'} size={24} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex min-w-0 flex-[1_1_8rem] items-center gap-2 text-13.5 font-medium text-ff-text">
              <span className="truncate">{team?.name}</span>
              {gradeMoved && <InsightMark label={gradeMoved === 'up' ? 'odds up' : 'odds down'} title={`Your grades ${gradeMoved === 'up' ? 'raised' : 'lowered'} this team's odds`} className="max-sm:[&>span]:sr-only" />}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {tag && <Badge tone="accent">{tag}</Badge>}
              <Badge title={SHAPE_LABEL[idea.shape]}>
                {idea.give.length}-for-{idea.get.length}
              </Badge>
            </div>
          </div>
          <div className="mt-0.5 truncate font-mono text-10.5 text-ff-muted">
            {season && (
              <span className="text-ff-text2">
                {season.wins}-{season.losses}
                {season.ties ? `-${season.ties}` : ''}
              </span>
            )}
            {mood && mood.urgency !== 0 && (
              <span className={mood.streak > 0 ? 'text-ff-pos' : 'text-ff-neg'} title={mood.text ?? undefined}>
                {', '}
                {streakText(mood.streak)}
              </span>
            )}
            {need && <span>{` · needs ${need}`}</span>}
          </div>
        </div>
      </header>

      {versions.length > 1 && <OptionTabs versions={versions} v={v} setV={setV} getName={idea.get.length === 1 ? nm(idea.get[0]) : idea.get.map((id) => lastName(nm(id))).join(' + ')} nm={nm} />}

      {/* Takes up the row's slack so the footer stays at the bottom; side by side once the card is wide (ff-tcard-sides). */}
      <div className="ff-tcard-sides grid flex-1 grid-cols-1">
        {/* Switching options fades what you send in afresh, so the change is seen where it happens. */}
        <div key={v} className={cx('min-w-0 border-b border-ff-line px-3 pb-1.5 pt-2', versions.length > 1 && 'ff-fade-in')}>
          <SideHead>You send{versions.length > 1 && <span className="normal-case tracking-normal text-ff-accent">{`, option ${v + 1}`}</span>}</SideHead>
          {idea.give.map((id) => (
            <PlayerLine key={id} id={id} data={data} analysis={analysis} side="give" />
          ))}
          {read.faab != null && models.faab && data.tradeFaab && (
            <div className="flex items-center gap-2.5 py-1.5" title="FAAB that makes the deal fair to them without adding a player">
              <span aria-hidden className="flex size-[34px] shrink-0 items-center justify-center border border-ff-line bg-ff-sunken font-mono text-13 text-ff-text2">
                $
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="num text-13.5 font-medium text-ff-text">${read.faab} FAAB</div>
                <div className="truncate font-mono text-10.5 text-ff-muted">evens it; you have ${models.faab.remaining[analysis.myRosterId ?? -1] ?? 0}</div>
              </div>
            </div>
          )}
        </div>
        <div className="min-w-0 px-3 pb-1.5 pt-2">
          <SideHead>You get</SideHead>
          {idea.get.map((id) => (
            <PlayerLine key={id} id={id} data={data} analysis={analysis} notes side="get" />
          ))}
        </div>
      </div>

      {/* The verdict: what it does for your lineup, for your season, and whether it will happen. Each cell takes a wash of its verdict's colour. */}
      <div className="grid grid-cols-3 gap-px border-y border-ff-line bg-ff-line">
        <div className={cx('min-w-0 px-3 py-2.5', WASH[idea.myGain > 0 ? 'pos' : 'neg'])}>
          <Figure
            label="For you"
            size="hero"
            value={fmtSigned(idea.myGain, 1)}
            unit="/wk"
            tone={idea.myGain > 0 ? 'pos' : 'neg'}
            sub={
              // A narrow card says it shorter rather than cutting it off (ff-tcard-long / -short, in fantasy.css).
              <span className={idea.weeksBetter <= 1 && idea.weeks > 2 ? 'text-ff-warn' : undefined}>
                <span className="ff-tcard-long">better {idea.weeksBetter} of {idea.weeks} wks</span>
                <span className="ff-tcard-short" aria-hidden>
                  up {idea.weeksBetter}/{idea.weeks} wks
                </span>
              </span>
            }
            title="Points a week added to your best lineup, rest of season"
          />
        </div>
        <div className={cx('min-w-0 px-3 py-2.5', WASH[playoffTone ?? 'none'])}>
          <Figure
            label="Playoffs"
            size="lg"
            value={lev === null ? '–' : lev ? `${pt(lev.me.playoffs)}%` : pt(undefined)}
            tone={playoffTone}
            sub={lev ? (Math.abs(lev.me.title) >= 0.0005 ? `title ${pt(lev.me.title)}%` : 'title odds same') : lev === null ? 'no projections' : 'calculating…'}
            title="Change in your playoff odds"
          />
        </div>
        <div className={cx('min-w-0 px-3 py-2.5', WASH[wash])} title={`${oddsTitle(read.index)} to be accepted, from their gain, how it looks to them, and how often they trade`}>
          <div className="ff-label">{read.graded ? 'You said' : 'Will they'}</div>
          <OddsWord index={read.index} label={read.graded ? GRADE_LABEL[read.graded] : undefined} title={null} className="mt-1 block text-15 leading-tight" />
          <OddsMeter index={read.index} className="mt-2 w-full max-w-[72px]" />
        </div>
      </div>

      {(shown.length > 0 || slotKind) && (
        <div className="flex flex-wrap items-center gap-1 px-3 py-2">
          {shown.map((r, i) => (
            // A reason wraps rather than cut off: the long ones ("would never happen: …") are the ones that matter.
            <Chip key={i} tone={r.tone} wrap className={cx(!open && i >= 2 && 'max-sm:hidden')}>
              {r.tone === 'pos' ? '+ ' : r.tone === 'neg' ? '− ' : ''}
              {r.text}
            </Chip>
          ))}
          {/* What the Players view leaves out, counted, so it is not lost: Breakdown shows the rest. Two show on a phone, three wider. */}
          {!open && signals.length > 2 && (
            <span className="font-mono text-10.5 text-ff-muted" title="The rest show in the Breakdown view">
              <span className="sm:hidden">+{signals.length - 2} more</span>
              {signals.length > 3 && <span className="max-sm:hidden">+{signals.length - 3} more</span>}
            </span>
          )}
          {slotKind === 'reason' && playoff ? (
            <span ref={slot} className="inline-flex">
              <Chip tone={playoff.tone}>
                {playoff.tone === 'pos' ? '+ ' : '− '}
                {playoff.text}
              </Chip>
            </span>
          ) : slotKind ? (
            <span ref={slot} aria-hidden className={cx('inline-flex', slotKind === 'held' && 'invisible')}>
              <Chip className="ff-breathe border-transparent! text-transparent!">+ their playoff odds +0.0%</Chip>
            </span>
          ) : null}
        </div>
      )}

      {open && (
          <div className="space-y-2.5 border-t border-ff-line px-3 py-2.5 text-11.5 text-ff-muted">
            <div className="ff-tcard-figs grid grid-cols-2 gap-3">
              <Figure label="They gain" value={fmtSigned(idea.theirGain, 2)} unit="/wk" title="Points a week added to their best lineup" />
              <Figure
                label="Your ask"
                value={fmtSigned(idea.valueAsk, 1)}
                unit="/wk"
                title="Trade value you get minus what you send, as managers see it. Positive means you’re asking for more."
              />
              {read.perceivedAsk != null && (
                <Figure label="To experts" value={fmtSigned(-read.perceivedAsk, 1)} unit="/wk" title="What they come out with by expert rankings. Negative looks like they overpay." />
              )}
              {lev && <Figure label="Their playoffs" value={`${pt(lev.partner.playoffs)}%`} title="Change in their playoff odds" />}
            </div>
            <div>
              <div className="ff-label mb-1">your gain by week</div>
              <WeekBars weeks={idea.perWeek.map((w) => ({ week: w.week, value: w.mine }))} highlight={data.playoffWeeks} barWidth={7} height={28} />
            </div>
            {(idea.myCost > 0.05 || idea.myCuts.length > 0 || idea.theirCuts.length > 0) && (
              <ul className="space-y-0.5 leading-snug">
                {idea.myCost > 0.05 && (
                  <li>
                    Sending alone costs your lineup <span className="num text-ff-text2">{idea.myCost.toFixed(2)}</span>/wk.
                  </li>
                )}
                {idea.myCuts.length > 0 && <li>You drop {idea.myCuts.map(nm).join(', ')} to make room.</li>}
                {idea.theirCuts.length > 0 && <li>They drop {idea.theirCuts.map(nm).join(', ')}.</li>}
              </ul>
            )}
          </div>
      )}

      <GradeBar idea={idea} base={base} nm={nm} posOf={(id) => players[id]?.pos} />

      {/* On a narrow card the actions fill the row, and Open in builder wraps to its own (ff-tcard-foot). */}
      {onBuild && (
        <footer className="ff-tcard-foot mt-auto flex flex-wrap items-center justify-end gap-2 border-t border-ff-line px-3 py-2">
          {asDeal && <ShareTradeButton deal={asDeal} label={`Share this trade with ${team?.name ?? 'them'}`} />}
          {asDeal && <CompareToggle deal={asDeal} className="ff-tcard-fill" />}
          <Button variant="soft" className="ff-tcard-fill" onClick={() => onBuild(idea)} title="Change this deal in the builder">
            <BuildIcon size={13} />
            Open in builder
          </Button>
        </footer>
      )}
    </article>
  )
}

/** How much each suggested trade shows on the Trades page, saved with your other display settings. */
import type { TradeView } from '@/engine/tradeView'
export type { TradeView }
export const TRADE_VIEWS: { key: TradeView; label: string; sub: string; Icon: typeof RowsIcon }[] = [
  { key: 'summary', label: 'Summary', sub: 'One line per deal: team, players, net, odds', Icon: RowsIcon },
  { key: 'players', label: 'Players', sub: 'Players each way, the verdict, your grade', Icon: CardIcon },
  { key: 'breakdown', label: 'Breakdown', sub: 'Every reason, their side, week by week', Icon: DetailIcon },
]

/** The Summary view's columns, shared by its header and rows (from md; a phone folds each row into two lines). */
const TRADE_ROW_COLS = 'md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_5rem_7.5rem_1rem]'

/** The Summary view's column heads; a phone, which folds the columns, keeps the team and the figure beside it. */
export const TradeRowHead = () => (
  <div aria-hidden className={cx('grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-ff-line px-3 py-1.5', TRADE_ROW_COLS)}>
    <span className="ff-label">Team</span>
    <span className="ff-label max-md:hidden">You send, you get</span>
    <span className="ff-label text-end">+pts/wk</span>
    <span className="ff-label max-md:hidden">Odds</span>
    <span className="max-md:hidden" />
  </div>
)

/** One suggested trade as one row (the Summary view); the whole row opens it in the builder. */
export const TradeRow = ({ versions, data, analysis, tag, gradeMoved, onBuild }: { versions: TradeIdea[]; data: LeagueData; analysis: Analysis; tag?: string; gradeMoved?: 'up' | 'down'; onBuild: (idea: TradeIdea) => void }) => {
  const idea = versions[0]
  const team = analysis.teamById[idea.partnerId]
  const readOf = useTradeRead()
  const read = useMemo(() => readOf(idea), [readOf, idea])
  const nm = (id: string) => lastName(data.players[id]?.name ?? id)
  const send = idea.give.map(nm).join(', ')
  const get = idea.get.map(nm).join(', ')
  return (
    <li
      className={cx(
        'relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-3 py-2 hover:bg-ff-raised max-md:min-h-14 md:min-h-10 md:py-1.5',
        TRADE_ROW_COLS,
        read.ruledOut && 'opacity-60 hover:opacity-100 focus-within:opacity-100',
      )}
    >
      <RowCover
        label={`${team?.name ?? 'Trade'}: you send ${send}, you get ${get}${versions.length > 1 ? `, ${versions.length} ways` : ''}. ${fmtSigned(idea.myGain, 1)} a week for you, ${read.graded ? GRADE_LABEL[read.graded] : oddsLabel(read.index).label}. Open in builder`}
        onClick={() => onBuild(idea)}
      />
      {/* A phone folds the row into two lines, the net beside the team. */}
      <span className="flex min-w-0 items-center gap-2 text-13 text-ff-text">
        <Avatar src={team?.avatar ?? null} name={team?.name ?? '?'} size={20} />
        <span className="truncate font-medium">{team?.name}</span>
        {tag && (
          <Badge tone="accent" className="max-lg:hidden">
            {tag}
          </Badge>
        )}
        {gradeMoved && <InsightMark label={gradeMoved === 'up' ? 'odds up' : 'odds down'} title={`Your grades ${gradeMoved === 'up' ? 'raised' : 'lowered'} this team's odds`} className="[&>span]:sr-only" />}
      </span>
      <span className="min-w-0 truncate text-12 text-ff-text2">
        {send}
        <span aria-hidden className="mx-1.5 font-mono text-ff-muted">
          →
        </span>
        <span className="text-ff-text">{get}</span>
        {versions.length > 1 && <span className="ms-2 font-mono text-10.5 text-ff-muted">{versions.length} ways</span>}
      </span>
      <span className={cx('num text-end font-mono text-13 font-semibold max-md:col-start-2 max-md:row-start-1', idea.myGain > 0 ? 'text-ff-pos' : 'text-ff-neg')}>
        {fmtSigned(idea.myGain, 1)}
      </span>
      <span className="flex items-center justify-end gap-2 md:justify-start">
        <OddsWord index={read.index} label={read.graded ? GRADE_LABEL[read.graded] : undefined} title={null} className="whitespace-nowrap text-12" />
        <OddsMeter index={read.index} className="w-10 max-md:hidden" />
      </span>
      <ChevronIcon dir="right" className="text-ff-muted max-md:hidden" />
    </li>
  )
}

export default TradeCard
