import { tradeWindow, type TradeWindow } from '../../lib/playoffMode'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FREE_AGENT, YOU } from '../../lib/labels'
import type { Analysis } from '../../lib/analysis'
import { ideaKey } from '../../lib/grades'
import { tradeBase } from '../../lib/search'
import { DEFAULT_TRADE_CONFIG, findTargets, type TradeIdea, type TradeShape } from '../../lib/trades'
import type { LeagueData } from '../../lib/useLeagueData'
import { ContextNotes, PlayoffSchedule, contextReasons } from '../ContextNotes'
import PlayerName from '../PlayerName'
import TeamName from '../TeamName'
import TradeCard, { TRADE_VIEWS, TradeRow, TradeRowHead, type TradeView } from '../TradeCard'
import { useTradeDock } from '../TradeDock'
import { useTradeSearch } from '../useTradeSearch'
import CompareView from '../TradeCompare'
import { useCompare } from '../useCompare'
import { ChevronIcon, TradeIcon } from '../icons'
import { MineTag } from '../AvailabilityChip'
import { Callout } from '../Callout'
import { ShowMore } from './ShowMore'
import { Footnote } from '../Footnote'
import { sharingOn } from '../../lib/sharedGrades'
import { useFantasy, useTradeRead } from '../FantasyContext'
import { StickyScroll } from '../StickyScroll'
import {
  Avatar,
  Button,
  Dropdown,
  Empty,
  Meter,
  Num,
  PageHeader,
  Panel,
  PendingCount,
  PhoneBarActions,
  Reasons,
  Segmented,
  Select,
  Slider,
  Table,
  TabSection,
  Tabs,
  GridFill,
  Fab,
  cx,
  fmt,
  fmtSigned,
  pct,
  usePhone,
  usePhoneCap,
} from '../ui'

// The builder was a tab here; it is now the trade dock (components/TradeDock), over every page.
type Sub = 'suggested' | 'compare' | 'targets' | 'needs' | 'injuries'
const SUBS: Sub[] = ['suggested', 'compare', 'targets', 'needs', 'injuries']
type Sort = 'mine' | 'likely' | 'balanced'
type Makeup = 'any' | TradeShape

const POS_ORDER = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB']
/** The tag a sort says by putting its deal first. The tag's measure is not the sort's, so it is left off only the card
 *  shown first, and only when that card carries it; anywhere else it still says something the order does not. */
const SORT_TAG: Record<Sort, string | null> = { mine: 'Best for you', likely: null, balanced: 'Most even' }

/** No suggestions yet: the search has not answered (or failed). */
const NO_IDEAS: TradeIdea[] = []

const TradesView = ({
  data,
  analysis,
  sub,
  onSub,
  view: savedView,
  onView,
}: {
  data: LeagueData
  analysis: Analysis
  sub: string | null
  onSub: (s: string, opts?: { replace?: boolean }) => void
  /** How much each suggested trade shows (a saved preference). */
  view?: TradeView
  onView: (v: TradeView) => void
}) => {
  const view: TradeView = TRADE_VIEWS.some((x) => x.key === savedView) ? savedView! : 'players'
  const tab: Sub = SUBS.includes(sub as Sub) ? (sub as Sub) : 'suggested'
  const dock = useTradeDock()
  const compare = useCompare()
  // An old link to the builder tab opens the builder, over Suggested.
  useEffect(() => {
    if (sub !== 'builder') return
    dock?.open()
    onSub('suggested', { replace: true })
  }, [sub]) // eslint-disable-line react-hooks/exhaustive-deps
  // On a phone each tab is its own page, so pages are kept short and the small print folds away.
  const phone = usePhone()
  const { myRosterId, teamById, needs } = analysis
  const players = data.players
  const me = myRosterId != null ? teamById[myRosterId] : null

  // ---- Search controls ----
  const [sort, setSort] = useState<Sort>('mine')
  const [makeup, setMakeup] = useState<Makeup>('any')
  const [partner, setPartner] = useState<number | 'all'>('all')
  const [minTheirGain, setMinTheirGain] = useState(DEFAULT_TRADE_CONFIG.minTheirGain)
  const [maxValueAsk, setMaxValueAsk] = useState(DEFAULT_TRADE_CONFIG.maxValueAsk)
  const [showFilters, setShowFilters] = useState(false)
  // Summary rows are a line each, so a batch of them is longer.
  const step = view === 'summary' ? (phone ? 15 : 25) : phone ? 5 : 10
  const [visible, setVisible] = useState(step)
  // On a phone the deal filters share one panel behind a single button.
  const [moreOpen, setMoreOpen] = useState(false)

  const others = useMemo(
    () => analysis.teams.filter((t) => t.rosterId !== myRosterId).map((t) => ({ rosterId: t.rosterId, players: t.players })),
    [analysis.teams, myRosterId],
  )
  const base = useMemo(() => tradeBase(data, analysis), [data, analysis])

  const { grades } = useFantasy()
  // Past the deadline (or the season), ideas are for looking only: folded away behind the notice until asked for.
  const tw = useMemo(() => tradeWindow(data), [data])
  const [browse, setBrowse] = useState(false)
  // Run in steps on the page's work queue (urgent: someone is looking), so the page draws while it goes. The last
  // answer stays on screen, dimmed, while a new one (other limits, a nudge) is worked out.
  const found = useTradeSearch({ minTheirGain, maxValueAsk }, { urgent: true })
  const search = useMemo(() => ({ ideas: found.ideas ?? NO_IDEAS }), [found.ideas])
  const searching = found.ideas === null && !found.failed
  const readOf = useTradeRead()
  const reads = useMemo(() => new Map(search.ideas.map((i) => [i, readOf(i)])), [search.ideas, readOf])
  // Deals your grades rule out (a "no way", or a player you said they keep) step aside unless asked for.
  const [showRuledOut, setShowRuledOut] = useState(false)
  const openedAt = useRef(Date.now())
  const ruledOut = useMemo(() => search.ideas.filter((i) => reads.get(i)?.ruledOut).length, [search.ideas, reads])

  const shown = useMemo(() => {
    let xs = search.ideas
    // A deal you grade stays where it is until you leave, so it never vanishes under the pointer.
    if (!showRuledOut) xs = xs.filter((i) => !reads.get(i)?.ruledOut || (grades.all[ideaKey(i)]?.at ?? 0) >= openedAt.current)
    if (makeup !== 'any') xs = xs.filter((i) => i.shape === makeup)
    if (partner !== 'all') xs = xs.filter((i) => i.partnerId === partner)
    const key: Record<Sort, (i: TradeIdea) => number> = {
      mine: (i) => i.myGain + 0.01 * i.theirGain,
      // How likely they are to say yes, among deals that still help you.
      likely: (i) => (reads.get(i)?.index ?? 0) + 4 * Math.min(1, i.myGain),
      balanced: (i) => i.mutual + 0.05 * (i.myGain + i.theirGain),
    }
    const sorted = [...xs].sort((a, b) => key[sort](b) - key[sort](a))
    // One card per player-set from one team; other ways to pay for it become versions.
    const groups = new Map<string, TradeIdea[]>()
    for (const i of sorted) {
      const k = `${i.partnerId}|${[...i.get].sort().join(',')}`
      const g = groups.get(k)
      if (g) g.push(i)
      else groups.set(k, [i])
    }
    return [...groups.values()]
  }, [search.ideas, makeup, partner, sort, reads, showRuledOut, grades.all])
  useEffect(() => setVisible(step), [makeup, partner, sort, minTheirGain, maxValueAsk, step])

  const tags = useMemo(() => {
    const out = new Map<TradeIdea, string>()
    const xs = search.ideas
    if (!xs.length) return out
    const best = [...xs].sort((a, b) => b.myGain - a.myGain)[0]
    const strong = xs.filter((i) => i.myGain >= best.myGain * 0.4)
    const likely = [...strong].sort((a, b) => b.theirGain - a.theirGain)[0]
    const balanced = [...xs].sort((a, b) => b.mutual - a.mutual)[0]
    out.set(best, 'Best for you')
    if (likely && !out.has(likely)) out.set(likely, 'Easiest sell')
    if (balanced && !out.has(balanced)) out.set(balanced, 'Most even')
    return out
  }, [search.ideas])
  // The deals on screen, each with its key and tag, for either view.
  const page = shown.slice(0, visible).map((versions, i) => ({
    key: `${versions[0].partnerId}:${versions[0].get.join('+')}`,
    versions,
    tag: versions.map((x) => tags.get(x)).find((t) => t && !(i === 0 && t === SORT_TAG[sort])),
  }))

  // What the grades changed, in a sentence: whose odds moved, and what is off the table.
  // The teams that sentence names, so their cards can carry the mark.
  const movedOdds = useMemo(() => {
    const out = new Map<number, 'up' | 'down'>()
    for (const [id, p] of Object.entries(grades.lessons.partner)) {
      // Only teams you graded: a nudge that comes from other people's grades is not "your grade".
      if (!p.n && !p.dormant) continue
      if (p.offset >= 0.2 && !p.dormant) out.set(Number(id), 'up')
      else if (p.offset <= -0.2 || p.dormant) out.set(Number(id), 'down')
    }
    return out
  }, [grades.lessons])
  const gradeSummary = useMemo(() => {
    const L = grades.lessons
    const name = (id: number) => teamById[id]?.name ?? 'a team'
    const up = [...movedOdds].filter(([, d]) => d === 'up').map(([id]) => name(id))
    const down = [...movedOdds].filter(([, d]) => d === 'down').map(([id]) => name(id))
    const kept = Object.values(L.untouchable).reduce((a, xs) => a + xs.length, 0)
    const parts = [
      up.length ? `raise the odds for ${up.join(', ')}` : '',
      down.length ? `lower them for ${down.join(', ')}` : '',
      kept ? `take ${kept} player${kept === 1 ? '' : 's'} off the table` : '',
      Math.abs(L.global) >= 0.15 ? `nudge everyone else's odds ${L.global > 0 ? 'up' : 'down'}` : '',
    ].filter(Boolean)
    // Subject is "Your grade" or "Your N grades", so each verb agrees with it.
    const one = L.n === 1
    const fixed = parts.map((x) => (one ? x.replace(/^raise /, 'raises ').replace(/^lower /, 'lowers ').replace(/^take /, 'takes ').replace(/^nudge /, 'nudges ') : x))
    return fixed.length ? `${fixed.join('; ')}.` : one ? 'is saved. A few more and grades start to move the odds.' : 'are saved. A few more and they start to move the odds.'
  }, [grades.lessons, movedOdds, teamById])

  const shapeCounts = useMemo(() => {
    const c: Record<string, number> = { any: search.ideas.length }
    for (const i of search.ideas) c[i.shape] = (c[i.shape] ?? 0) + 1
    return c
  }, [search.ideas])

  // ---- Targets ----
  const [targetScope, setTargetScope] = useState<'all' | 'rostered' | 'fa'>('all')
  const freeAgents = useMemo(() => {
    const perWeek = analysis.horizon.perWeek
    return Object.keys(perWeek)
      .filter((id) => players[id] && analysis.rosteredBy[id] === undefined)
      .sort((a, b) => perWeek[b] - perWeek[a])
      .slice(0, 120)
  }, [analysis.horizon.perWeek, analysis.rosteredBy, players])
  const targets = useMemo(() => {
    if (!base) return []
    return findTargets({ ...base, others, rosteredBy: analysis.rosteredBy, freeAgents, limit: 80 })
  }, [base, others, analysis.rosteredBy, freeAgents])
  const shownTargets = targets.filter((t) => (targetScope === 'all' ? true : targetScope === 'fa' ? t.ownerId == null : t.ownerId != null))
  // A phone gets the top of each long list, and asks for more; a new scope starts the list over.
  const targetCap = usePhoneCap(20, targetScope)

  // ---- Needs ----
  const [needsView, setNeedsView] = useState<'position' | 'slot'>('position')
  const positions = useMemo(() => POS_ORDER.filter((p) => (analysis.horizonStarter[p] ?? 0) > 0), [analysis.horizonStarter])
  const maxNeed = Math.max(0.5, ...Object.values(needs).flatMap((n) => Object.values(n.byPos)))
  // Per team: its holes, its strongest slot, and whether your bench holds what it lacks.
  const needCards = useMemo(() => {
    const perWeek = analysis.horizon.perWeek
    const myStarters = new Set(myRosterId != null ? (needs[myRosterId]?.slots.map((x) => x.starter).filter(Boolean) as string[]) : [])
    const myBench: Record<string, { id: string; pts: number }> = {}
    for (const id of me?.players ?? []) {
      const pos = players[id]?.pos
      if (!pos || myStarters.has(id) || pos === 'K' || pos === 'DEF') continue
      const pts = perWeek[id] ?? 0
      if (pts >= (analysis.horizonStarter[pos] ?? Infinity) * 0.85 && pts > (myBench[pos]?.pts ?? 0)) myBench[pos] = { id, pts }
    }
    const ideasBy: Record<number, number> = {}
    for (const i of search.ideas) ideasBy[i.partnerId] = (ideasBy[i.partnerId] ?? 0) + 1
    return analysis.teams
      .map((team) => {
        const n = needs[team.rosterId]
        const holes = Object.entries(n?.byPos ?? {})
          .filter(([, v]) => v >= 0.5)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([pos, pts]) => ({ pos, pts, big: pts >= maxNeed * 0.66 }))
        const strong = [...(n?.slots ?? [])].sort((a, b) => b.gap - a.gap)[0]
        const mine = team.rosterId === myRosterId
        const supplyPos = mine ? undefined : holes.find((h) => myBench[h.pos])?.pos
        return {
          team,
          mine,
          lineup: n?.lineup ?? 0,
          holes,
          strong: strong && strong.gap >= 0.5 ? strong : null,
          supply: supplyPos ? { pos: supplyPos, ...myBench[supplyPos] } : null,
          ideas: ideasBy[team.rosterId] ?? 0,
          need: holes[0]?.pts ?? 0,
        }
      })
      .sort((a, b) => Number(b.mine) - Number(a.mine) || Number(!!b.supply) - Number(!!a.supply) || b.need - a.need)
  }, [analysis.teams, analysis.horizon.perWeek, analysis.horizonStarter, needs, myRosterId, me, players, search.ideas, maxNeed])

  // ---- Injuries and roles ----
  const situations = useMemo(() => {
    const ctx = data.context
    const rows = Object.keys(ctx)
      .filter((id) => players[id])
      .filter((id) => {
        const kinds = ctx[id].notes.map((n) => n.kind)
        const rostered = analysis.rosteredBy[id] !== undefined
        const bump = ctx[id].notes.find((n) => n.kind === 'bump')
        if (kinds.includes('returns') || kinds.includes('status') || kinds.includes('temporary')) return rostered || ctx[id].raw >= 4
        return !!bump && bump.kind === 'bump' && bump.pts >= (rostered ? 1 : 1.5)
      })
      .map((id) => ({ id, owner: analysis.rosteredBy[id] ?? null }))
    const rank = (r: { owner: number | null }) => (r.owner === myRosterId ? 0 : r.owner != null ? 1 : 2)
    return rows.sort((a, b) => rank(a) - rank(b) || ctx[b.id].raw - ctx[a.id].raw).slice(0, 40)
  }, [data.context, players, analysis.rosteredBy, myRosterId])
  const [situationScope, setSituationScope] = useState<'all' | 'mine' | 'league' | 'fa'>('all')
  const shownSituations = situations.filter((r) =>
    situationScope === 'all' ? true : situationScope === 'mine' ? r.owner === myRosterId : situationScope === 'fa' ? r.owner == null : r.owner != null && r.owner !== myRosterId,
  )
  const situationCap = usePhoneCap(20, situationScope)

  // ---- Builder: the dock holds the deal; a card opens its trade there, priced, at the review ----
  const openInBuilder = (idea: TradeIdea) => dock?.openIdea(idea)
  const openBuilder = () => dock?.open()

  if (!me) {
    return (
      <>
        <PageHeader title="Trades" />
        <div className="ff-page-body">
          <Empty title="You're not in this league">Pick one of your leagues from the menu.</Empty>
        </div>
      </>
    )
  }
  if (!data.horizon.length) {
    return (
      <>
        <PageHeader title="Trades" />
        <div className="ff-page-body">
          <Empty title="Season's over">No weeks are left to project a trade over.</Empty>
        </div>
      </>
    )
  }

  const filterControls = (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Slider
        label="They gain at least"
        value={minTheirGain}
        min={-2}
        max={1}
        step={0.25}
        onChange={setMinTheirGain}
        defaultValue={DEFAULT_TRADE_CONFIG.minTheirGain}
        format={(v) => `${fmtSigned(v, 2)} /wk`}
        hint="At zero, only deals that help them. Below zero adds deals you'd have to sell them on."
      />
      <Slider
        label="Most you can ask"
        value={maxValueAsk}
        min={0}
        max={12}
        step={0.5}
        onChange={setMaxValueAsk}
        defaultValue={DEFAULT_TRADE_CONFIG.maxValueAsk}
        format={(v) => `${v.toFixed(1)} /wk`}
        hint="How much more trade value you can take than you send before an offer reads as a lowball. Value is how managers see players: big names and their own draft picks cost extra, streamers little. Deals where you overpay by as much are dropped too."
      />
    </div>
  )

  // The floating build action, on every tab: the builder is a sheet over the page now, not a tab of its own. It steps
  // aside while the builder is open or minimized (the docked bar is the way back in then), while the notice after a
  // discard sits in the same place, and on Compare, whose dense columns it would sit on and which has a Build a trade
  // button of its own.
  const fab = phone && dock?.mode === 'closed' && !dock.toast && tab !== 'compare'
  const limitsChanged = minTheirGain !== DEFAULT_TRADE_CONFIG.minTheirGain || maxValueAsk !== DEFAULT_TRADE_CONFIG.maxValueAsk
  const activeFilters = Number(makeup !== 'any') + Number(partner !== 'all') + Number(limitsChanged)

  const makeupSeg = (
    <Segmented<Makeup>
      label="Makeup"
      value={makeup}
      onChange={setMakeup}
      options={[
        { key: 'any', label: <>Any <span className="num text-ff-muted">{found.ideas ? (shapeCounts.any ?? 0) : <PendingCount />}</span></> },
        { key: 'one-for-one', label: <>1-for-1 <span className="num text-ff-muted">{found.ideas ? (shapeCounts['one-for-one'] ?? 0) : <PendingCount />}</span></>, title: 'One player each way' },
        { key: 'consolidate', label: <>Consolidate <span className="num text-ff-muted">{found.ideas ? (shapeCounts.consolidate ?? 0) : <PendingCount />}</span></>, title: 'You send more players than you get' },
        { key: 'depth', label: <>Depth <span className="num text-ff-muted">{found.ideas ? (shapeCounts.depth ?? 0) : <PendingCount />}</span></>, title: 'You get more players than you send' },
        { key: 'swap', label: <>Packages <span className="num text-ff-muted">{found.ideas ? (shapeCounts.swap ?? 0) : <PendingCount />}</span></>, title: 'Several players each way' },
      ]}
    />
  )
  const partnerSel = (
    <Select label="Partner" value={String(partner)} onChange={(v) => setPartner(v === 'all' ? 'all' : Number(v))} className="max-w-[200px]">
      <option value="all">All teams</option>
      {analysis.teams
        .filter((t) => t.rosterId !== myRosterId)
        .map((t) => (
          <option key={t.rosterId} value={t.rosterId}>
            {t.name}
          </option>
        ))}
    </Select>
  )
  // How much each deal shows: the filter row's last control wide, the top bar's on a phone. The view in use names itself.
  const viewSeg = (
    <Segmented<TradeView>
      label="Trade view"
      value={view}
      onChange={onView}
      options={TRADE_VIEWS.map(({ key, label, sub, Icon }) => ({
        key,
        title: `${label}: ${sub}`,
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Icon size={13} />
            <span className={key === view ? undefined : 'sr-only'}>{label}</span>
          </span>
        ),
      }))}
    />
  )
  const viewMenu = (
    <Dropdown
      label="Trade view"
      value={view}
      onChange={(v) => onView(v as TradeView)}
      options={TRADE_VIEWS.map((x) => ({ value: x.key, label: x.label, sub: x.sub }))}
      // The menu hangs from the top bar (the root left unpositioned), at its right edge, and wraps rather than run off a
      // 320px screen.
      className="!static flex h-full"
      buttonClassName="h-full"
      menuClassName="left-auto right-3 w-max !min-w-0 max-w-[calc(100%-1.5rem)] [&_.whitespace-nowrap]:whitespace-normal"
      renderButton={(cur, open) => {
        const Icon = TRADE_VIEWS.find((x) => x.key === view)!.Icon
        return (
          <span className={cx('flex h-full items-center border-l border-ff-line px-3 text-ff-text2', open && 'bg-ff-raised text-ff-text')}>
            <Icon size={16} />
            <span className="sr-only">{cur?.label}</span>
          </span>
        )
      }}
    />
  )

  // What your grades have taught the odds. A phone reads the deals first and this after them.
  const gradeNote =
    grades.lessons.n === 0 ? (
      <Callout kind="instruction">
        Your <span className="text-ff-text">Would they?</span> answers adjust the odds for that team.
        {sharingOn() && ' Answers from every manager in this league count, anonymously.'}
      </Callout>
    ) : (
      <Callout
        kind="insight"
        action={
          ruledOut > 0 && (
            <button type="button" onClick={() => setShowRuledOut((x) => !x)} className="font-mono text-[11px] text-ff-accent hover:underline">
              {showRuledOut ? `hide the ${ruledOut} ruled out` : `show ${ruledOut} ruled out`}
            </button>
          )
        }
      >
        <span className="text-ff-text">{grades.lessons.n === 1 ? 'Your grade' : `Your ${grades.lessons.n} grades`}</span> {gradeSummary}
      </Callout>
    )

  return (
    <>
      <PageHeader
        title="Trades"
        actions={
          !phone && (
            <Button variant="aqua" size="sm" onClick={openBuilder}>
              <TradeIcon />
              Build a trade
            </Button>
          )
        }
        tabs={
          <Tabs<Sub>
            value={tab}
            onChange={(k) => onSub(k)}
            stacked={phone}
            items={[
              { key: 'suggested', label: 'Suggested', count: found.ideas ? search.ideas.length : 'pending' },
              { key: 'compare', label: 'Compare', count: compare?.items.length || null, mark: 'BETA' },
              { key: 'targets', label: 'Targets', count: targets.length },
              { key: 'needs', label: 'League needs' },
              { key: 'injuries', label: 'Injuries & roles', count: situations.length },
            ]}
          />
        }
      />

      <div className={cx('ff-page-body ff-stack', fab && 'max-md:pb-16')}>
        <TabSection id="suggested" active={tab === 'suggested'}>
            {tw.closed && <TradesClosed w={tw} open={browse} onToggle={() => setBrowse((b) => !b)} />}
            {(!tw.closed || browse) && (
            <>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<Sort>
                label="Sort"
                value={sort}
                onChange={setSort}
                options={[
                  { key: 'mine', label: 'Best for you', title: 'Most points a week for your lineup' },
                  { key: 'likely', label: 'Likeliest', title: 'Likeliest to be accepted' },
                  { key: 'balanced', label: 'Balanced', title: 'Best for whichever side gains less' },
                ]}
              />
              {!phone && (
                <>
                  {makeupSeg}
                  {partnerSel}
                  <Button size="md" variant={showFilters ? 'primary' : 'outline'} onClick={() => setShowFilters((s) => !s)}>
                    Limits
                    {limitsChanged && <span className="h-1.5 w-1.5  bg-ff-warn" />}
                  </Button>
                  <div className="ms-auto">{viewSeg}</div>
                </>
              )}
              {phone && <PhoneBarActions>{viewMenu}</PhoneBarActions>}
              {phone && (
                <Button size="md" variant={moreOpen ? 'primary' : 'outline'} onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen}>
                  Filters
                  {activeFilters > 0 && <span className="num text-ff-warn">{activeFilters}</span>}
                  <ChevronIcon open={moreOpen} />
                </Button>
              )}
            </div>
            {/* Always mounted so it can slide: the row grows from 0 to its height, and closed it leaves the tab order. */}
            {phone && (
              <div className={cx('ff-reveal-y -mt-[var(--ff-gl)]', moreOpen && 'is-open')}>
                <div inert={!moreOpen}>
                  <div className="pt-[var(--ff-gl)]">
                    <Panel title="Filters">
                      <div className="space-y-3">
                        {makeupSeg}
                        {partnerSel}
                        {filterControls}
                      </div>
                    </Panel>
                  </div>
                </div>
              </div>
            )}
            {!phone && showFilters && <Panel title="Limits">{filterControls}</Panel>}
            {!phone && gradeNote}

            {searching ? (
              // The search's first answer is on its way: the outline of a first page of deals, not "no deals". As tall as
              // the page it stands for, so what follows it (the footnote) is already below the fold when the deals land.
              view === 'summary' ? (
                <div aria-busy aria-label="Finding trades" className="ff-breathe border border-ff-line bg-ff-panel" style={{ height: step * 44 }} />
              ) : (
                <div aria-busy aria-label="Finding trades" className="ff-grid-gap grid grid-cols-1 lg:grid-cols-[repeat(auto-fill,minmax(min(100%,500px),1fr))]">
                  {Array.from({ length: step }, (_, i) => (
                    <div key={i} className="ff-breathe h-56 border border-ff-line bg-ff-panel" />
                  ))}
                </div>
              )
            ) : found.failed ? (
              <Empty title="Couldn't work out trades">Something went wrong finding deals. Reload the league to try again.</Empty>
            ) : shown.length === 0 ? (
              <Empty title={search.ideas.length ? 'No deals match these filters' : 'No deal helps both lineups'}>
                {minTheirGain >= 0 ? `Lower "They gain at least" under ${phone ? 'Filters' : 'Limits'} to see deals you'd have to sell.` : 'Try a different makeup or partner.'}
              </Empty>
            ) : (
              <>
                {/* Two across only where each card gets the room it is laid out for (its send and get side by side), by
                    the page's own width rather than the window's: one column beside a docked Assistant GM. */}
                {view === 'summary' ? (
                  <div aria-busy={found.pending || undefined} className={cx('border border-ff-line bg-ff-panel motion-safe:transition-opacity', found.pending && 'opacity-60')}>
                    <TradeRowHead />
                    <ul className="divide-y divide-ff-line">
                      {page.map(({ key, versions, tag }) => (
                        <TradeRow key={key} versions={versions} tag={tag} data={data} analysis={analysis} gradeMoved={movedOdds.get(versions[0].partnerId)} onBuild={openInBuilder} />
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div aria-busy={found.pending || undefined} className={cx('ff-grid-gap grid grid-cols-1 motion-safe:transition-opacity lg:grid-cols-[repeat(auto-fill,minmax(min(100%,500px),1fr))]', found.pending && 'opacity-60')}>
                    {page.map(({ key, versions, tag }) => (
                      <TradeCard key={key} versions={versions} tag={tag} data={data} analysis={analysis} gradeMoved={movedOdds.get(versions[0].partnerId)} onBuild={openInBuilder} view={view} />
                    ))}
                  </div>
                )}
                {shown.length > visible && (
                  <ShowMore step={step} left={shown.length - visible} onMore={() => setVisible((v) => v + step)} rows={view === 'summary' ? 'li' : ':scope > *'} />
                )}
              </>
            )}
            {phone && gradeNote}
            <Footnote label="How deals are found">
              Every one-for-one that helps you, grown into bigger deals only when an added piece helps. Numbers are points a week added to each side's best lineup, injuries counted. The side taking more players drops its weakest.
            </Footnote>
            </>
            )}
        </TabSection>

        <TabSection id="compare" active={tab === 'compare'}>
          <CompareView onSuggested={() => onSub('suggested')} />
        </TabSection>

        <TabSection id="targets" active={tab === 'targets'}>
          <Panel
            title="Who'd help your lineup"
            pad={false}
            actions={
              <Segmented
                size="sm"
                value={targetScope}
                onChange={setTargetScope}
                options={[
                  { key: 'all', label: 'All' },
                  { key: 'rostered', label: 'Rostered' },
                  { key: 'fa', label: 'Free agents' },
                ]}
              />
            }
          >
            <Table
              rows={shownTargets}
              cap={targetCap}
              rowKey={(t) => t.id}
              canExpand={(t) => !!data.context[t.id]?.notes.length}
              expand={(t) => {
                const items = contextReasons(data.context[t.id], players)
                return items.length ? <Reasons items={items} /> : null
              }}
              defaultSort="add"
              empty="Nobody outside your roster beats your starters."
              columns={[
                { key: 'p', label: 'Player', sticky: true, render: (t) => <PlayerName player={players[t.id]} id={t.id} sub={t.ownerId == null ? <span className="text-ff-pos">{FREE_AGENT}</span> : <TeamName id={t.ownerId} avatar={false} />} /> },
                { key: 'slot', label: 'Starts at', hideBelow: 'sm', render: (t) => <span className="font-mono text-[11.5px] text-ff-text2">{t.slot ?? '—'}</span> },
                { key: 'add', label: 'Adds', align: 'right', title: 'Points a week he adds to your best lineup', sort: (t) => t.add, render: (t) => <Num value={t.add} digits={2} signed /> },
                { key: 'cost', label: 'They lose', align: 'right', hideBelow: 'sm', title: 'Points a week his team loses without him', sort: (t) => t.ownerCost, render: (t) => (t.ownerId == null ? <span className="text-ff-muted">–</span> : <Num value={t.ownerCost} digits={2} />) },
                {
                  key: 'surplus',
                  label: 'Net',
                  align: 'right',
                  title: 'Worth more to you than to them when positive',
                  sort: (t) => t.surplus,
                  render: (t) => (t.ownerId == null ? <span className="text-ff-muted">–</span> : <Num value={t.surplus} digits={2} signed />),
                },
                { key: 'play', label: 'Plays', align: 'right', hideBelow: 'md', sort: (t) => data.context[t.id]?.play ?? 1, render: (t) => <span className={(data.context[t.id]?.play ?? 1) < 0.8 ? 'text-ff-neg' : ''}>{pct(data.context[t.id]?.play)}</span> },
                { key: 'mkt', label: 'Value', align: 'right', hideBelow: 'md', title: 'Points a week over a waiver pickup', sort: (t) => t.market, render: (t) => fmt(t.market, 1) },
                ...(data.playoffWeeks.length
                  ? [{ key: 'po', label: 'Playoffs', hideBelow: 'lg' as const, render: (t: (typeof targets)[number]) => <PlayoffSchedule context={data.context[t.id]} weeks={data.playoffWeeks} /> }]
                  : []),
                { key: 'why', label: 'Notes', hideBelow: 'lg', render: (t) => <ContextNotes context={data.context[t.id]} players={players} max={3} /> },
              ]}
            />
          </Panel>
        </TabSection>

        <TabSection id="needs" active={tab === 'needs'}>
          {/* On a phone the team-by-team cards come first: the grid of numbers is wider than the screen. */}
          <div className="ff-stack">
          <Panel
            title={needsView === 'position' ? 'What an avg starter would add' : 'Each slot vs the league'}
            pad={false}
            actions={
              <Segmented
                size="sm"
                value={needsView}
                onChange={setNeedsView}
                options={[
                  { key: 'position', label: 'By position' },
                  { key: 'slot', label: 'By slot' },
                ]}
              />
            }
          >
            {needsView === 'position' ? (
              <Table
                rows={analysis.teams}
                rowKey={(t) => t.rosterId}
                defaultSort="lineup"
                rowClass={(t) => (t.rosterId === myRosterId ? 'ff-mine' : '')}
                columns={[
                  {
                    key: 'team',
                    label: 'Team',
                    sticky: true,
                    sort: (t) => t.name,
                    render: (t) => (
                      <span className="flex items-center gap-2">
                        <Avatar src={t.avatar} name={t.name} size={20} />
                        <span className={cx('max-w-[150px] truncate', t.rosterId === myRosterId && 'font-medium')}>{t.name}</span>
                        {t.rosterId === myRosterId && <MineTag short />}
                      </span>
                    ),
                  },
                  { key: 'lineup', label: 'Lineup', align: 'right', title: 'Best lineup, projected points a week', sort: (t) => needs[t.rosterId]?.lineup ?? 0, render: (t) => fmt(needs[t.rosterId]?.lineup) },
                  ...positions.map((pos) => ({
                    key: pos,
                    label: pos,
                    align: 'right' as const,
                    title: `Points a week an avg ${pos} starter would add`,
                    sort: (t: (typeof analysis.teams)[number]) => needs[t.rosterId]?.byPos[pos] ?? 0,
                    render: (t: (typeof analysis.teams)[number]) => {
                      const v = needs[t.rosterId]?.byPos[pos] ?? 0
                      return (
                        <span className="inline-flex items-center justify-end gap-2">
                          <Meter value={v} max={maxNeed} width={36} tone={v >= maxNeed * 0.66 ? 'neg' : 'accent'} />
                          <span className={cx('w-7', v >= maxNeed * 0.66 && 'text-ff-neg')}>{fmt(v)}</span>
                        </span>
                      )
                    },
                  })),
                ]}
              />
            ) : (
              <SlotGrid analysis={analysis} />
            )}
            {needsView === 'position' ? (
              <Footnote inset label="How to read this" className="space-y-1.5">
                <p>
                  Each cell is the points a week an avg starter at that position would add to the team, after its flex and the waiver wire. Zero means covered. The bigger the number, the more that team should pay.
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Legend">
                  <span className="inline-flex items-center gap-1.5">
                    <Meter value={maxNeed * 0.08} max={maxNeed} width={36} tone="accent" />
                    covered
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Meter value={maxNeed * 0.45} max={maxNeed} width={36} tone="accent" />
                    could use one
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Meter value={maxNeed * 0.9} max={maxNeed} width={36} tone="neg" />
                    <span className="text-ff-neg">big hole</span>
                    <span>(near the league&apos;s largest, {fmt(maxNeed)}/wk)</span>
                  </span>
                </div>
              </Footnote>
            ) : (
              <Footnote inset label="How to read this">
                Points a week each slot scores against the league avg. Blue above, red below.
              </Footnote>
            )}
          </Panel>

          <Panel title="Needs by team" pad={false} className="max-md:order-first">
            <div className="grid grid-cols-1 gap-px bg-ff-line/60 sm:grid-cols-2 xl:grid-cols-3">
              {needCards.map((c) => (
                <div key={c.team.rosterId} className={cx('flex min-w-0 flex-col gap-2 bg-ff-panel px-3 py-2.5', c.mine && 'shadow-[inset_2px_0_0_rgb(var(--ff-accent))]')}>
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar src={c.team.avatar} name={c.team.name} size={20} />
                    <span className={cx('min-w-0 flex-1 truncate text-[13px] text-ff-text', c.mine && 'font-medium')}>{c.team.name}</span>
                    {c.mine ? <MineTag short /> : <span className="num text-[11px] text-ff-muted">{fmt(c.lineup)}/wk</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.holes.length ? (
                      c.holes.map((h) => (
                        <span key={h.pos} className={cx('inline-flex items-baseline gap-1 border px-1.5 py-0.5 font-mono text-[11px]', h.big ? 'border-ff-neg/40 bg-ff-neg/10 text-ff-neg' : 'border-ff-line text-ff-text2')}>
                          {h.pos}
                          <span className="num">+{fmt(h.pts)}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-[12px] text-ff-muted">No real holes</span>
                    )}
                    {c.strong && (
                      <span className="text-[11.5px] text-ff-muted">
                        strongest at <span className="font-mono text-ff-text2">{c.strong.slot.replace('SUPER_FLEX', 'SF')}</span> <span className="num text-ff-pos">+{fmt(c.strong.gap)}</span>
                      </span>
                    )}
                  </div>
                  {c.supply && (
                    <p className="text-[12px] leading-[1.45] text-ff-text2">
                      <span className="mr-1 font-mono text-ff-pos" aria-hidden>
                        +
                      </span>
                      From your bench: {players[c.supply.id]?.name} <span className="num text-ff-muted">{c.supply.pos} {fmt(c.supply.pts)}/wk</span>
                    </p>
                  )}
                  {!c.mine && c.ideas > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPartner(c.team.rosterId)
                        onSub('suggested')
                      }}
                      className="mt-auto self-start font-mono text-[11px] text-ff-accent hover:underline"
                    >
                      See {c.ideas} deal{c.ideas === 1 ? '' : 's'} with them
                    </button>
                  )}
                </div>
              ))}
              <GridFill n={needCards.length} wide="xl" />
            </div>
            <Footnote inset label="What holes mean">
              A hole is a position where an avg starter adds half a point a week or more; red marks the league&apos;s biggest. Strongest is the slot furthest above the league avg.
            </Footnote>
          </Panel>
          </div>
        </TabSection>

        <TabSection id="injuries" active={tab === 'injuries'}>
          <Panel
            title="Injuries and role changes"
            pad={false}
            actions={
              <Segmented
                size="sm"
                value={situationScope}
                onChange={setSituationScope}
                options={[
                  { key: 'all', label: 'All' },
                  { key: 'mine', label: 'Yours' },
                  { key: 'league', label: 'League' },
                  { key: 'fa', label: 'Free agents' },
                ]}
              />
            }
          >
            <Table
              rows={shownSituations}
              cap={situationCap}
              rowKey={(r) => r.id}
              canExpand={(r) => !!data.context[r.id]?.notes.length}
              expand={(r) => {
                const items = contextReasons(data.context[r.id], players)
                return items.length ? <Reasons items={items} /> : null
              }}
              empty="No injuries or role changes."
              columns={[
                {
                  key: 'p',
                  label: 'Player',
                  sticky: true,
                  render: (r) => (
                    <PlayerName player={players[r.id]} id={r.id} sub={r.owner == null ? <span className="text-ff-pos">{FREE_AGENT}</span> : r.owner === myRosterId ? <span className="text-ff-accent">{YOU}</span> : <TeamName id={r.owner} avatar={false} />} />
                  ),
                },
                { key: 'play', label: 'Plays', align: 'right', sort: (r) => data.context[r.id]?.play ?? 1, render: (r) => pct(data.context[r.id]?.play) },
                { key: 'raw', label: 'Base', align: 'right', hideBelow: 'sm', title: 'Projected points a week before injuries and role changes', sort: (r) => data.context[r.id]?.raw ?? 0, render: (r) => fmt(data.context[r.id]?.raw) },
                { key: 'adj', label: 'Now', align: 'right', title: 'Projected after his chance of playing and teammates’ absences', sort: (r) => data.context[r.id]?.adjusted ?? 0, render: (r) => fmt(data.context[r.id]?.adjusted) },
                {
                  key: 'chg',
                  label: 'Change',
                  align: 'right',
                  sort: (r) => (data.context[r.id]?.adjusted ?? 0) - (data.context[r.id]?.raw ?? 0),
                  render: (r) => <Num value={(data.context[r.id]?.adjusted ?? 0) - (data.context[r.id]?.raw ?? 0)} signed />,
                },
                { key: 'why', label: 'Why', render: (r) => <ContextNotes context={data.context[r.id]} players={players} max={4} /> },
              ]}
            />
          </Panel>
        </TabSection>
      </div>
      <Fab hidden={!fab} onClick={openBuilder}>
        <TradeIcon size={16} />
        Build a trade
      </Fab>
    </>
  )
}

/** Teams by lineup slot, colored by distance from the league average at that slot. */
const SlotGrid = ({ analysis }: { analysis: Analysis }) => {
  const { needs, slots, teams, myRosterId } = analysis
  const { openTeam } = useFantasy()
  const maxGap = Math.max(1, ...teams.flatMap((t) => needs[t.rosterId]?.slots.map((s) => Math.abs(s.gap)) ?? []))
  return (
    <StickyScroll fade={false}>
      <table className="w-full border-separate border-spacing-[2px] text-[12px]">
        <thead>
          <tr>
            <th className="ff-stick sticky left-0 z-10 bg-ff-panel px-2 py-1.5 text-left font-mono text-[10.5px] font-normal uppercase tracking-wider text-ff-muted">
              <span className="ff-stick-name">Team</span>
            </th>
            {slots.map((s, i) => (
              <th key={i} data-col={`slot${i}`} className="px-1 py-1.5 text-center font-mono text-[10.5px] font-normal uppercase tracking-wider text-ff-muted">
                {s.name.replace('SUPER_FLEX', 'SF')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.rosterId}>
              <td className={cx('ff-stick sticky left-0 z-10 bg-ff-panel px-2 py-1', t.rosterId === myRosterId ? 'font-medium text-ff-accent' : 'text-ff-text')}>
                <span className="ff-stick-name">
                  {/* A name cut short as the table scrolls is still a tap from the team in full. */}
                  <button type="button" onClick={() => openTeam(t.rosterId)} title={t.name} className="block max-w-[140px] truncate text-left hover:underline">
                    {t.name}
                  </button>
                </span>
              </td>
              {needs[t.rosterId]?.slots.map((s) => {
                const a = Math.min(1, Math.abs(s.gap) / maxGap)
                const bg = s.gap >= 0 ? `rgb(var(--ff-accent) / ${0.08 + a * 0.5})` : `rgb(var(--ff-neg) / ${0.08 + a * 0.5})`
                return (
                  <td key={s.index} className="num h-8 min-w-[52px] rounded-[1px] px-1 text-center text-ff-text" style={{ background: Math.abs(s.gap) < 0.25 ? 'rgb(var(--ff-sunken))' : bg }} title={`${s.slot}: ${s.pts.toFixed(1)} pts/wk, league ${s.leagueAvg.toFixed(1)}`}>
                    {fmtSigned(s.gap, 1)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </StickyScroll>
  )
}

export default TradesView

/** Trades are over for the season: when they closed, what a keeper league carries over, and the ideas on request. */
const TradesClosed = ({ w, open, onToggle }: { w: TradeWindow; open: boolean; onToggle: () => void }) => (
  <section aria-label="Trades closed" className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-ff-line bg-ff-panel px-3 py-2.5">
    <div className="min-w-0 flex-1 leading-snug">
      <h2 className="text-[13.5px] font-medium text-ff-text">Trades are closed</h2>
      <p className="mt-0.5 text-[12.5px] text-ff-text2">
        {w.deadline != null ? `The deadline was week ${w.deadline}.` : 'Not until next season.'}
        {w.dynasty ? ' Ideas below value this season only, not your dynasty.' : w.keepers ? ` Keepers: ${w.keepers} a team. Ideas below value this season only.` : ''}
      </p>
    </div>
    <Button size="sm" variant="outline" onClick={onToggle} aria-expanded={open}>
      {open ? 'Hide ideas' : 'Show ideas'}
    </Button>
  </section>
)
