import { slotName } from '@/engine/lineup'
import { tradeWindow, type TradeWindow } from '@/engine/playoffMode'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FREE_AGENT, YOU } from '@/shared/lib/labels'
import type { Analysis } from '@/engine/analysis'
import { DEFAULT_TRADE_CONFIG, type TradeIdea } from '@/engine/trades'
import type { TradeView } from '@/engine/tradeView'
import { playRisk } from '@/engine/context'
import type { LeagueData } from '@/data/loadLeague'
import { ContextNotes, PlayoffSchedule, contextExpand } from '@/shared/ui/ContextNotes'
import PlayerName from '@/shared/ui/PlayerName'
import TeamName from '@/shared/ui/TeamName'
import TradeCard, { TRADE_VIEWS, TradeRow, TradeRowHead } from './TradeCard'
import { useTradeDock } from './TradeDock'
import { useTradeSearch } from './useTradeSearch'
import { tradeTags, tradePage, tradeShapes, tradeTargets, needPositions, topNeed, leagueNeeds, situationsOf, type TradeSort, type TradeMakeup } from '@/engine/tradeLists'
import CompareView from './TradeCompare'
import { useCompare } from './useCompare'
import {
  ChevronIcon,
  TradeIcon,
  Callout,
  ShowMore,
  Footnote,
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
  TextButton,
} from '@/shared/ds'
import { MineTag } from '@/shared/ui/AvailabilityChip'
import { sharingOn } from '@/data/worker'
import { useFantasy, useTradeRead } from '@/shared/store/fantasy'
import { StickyScroll } from '@/shared/shell/StickyScroll'
import { tradeCards, gradesMoved, gradesSummary } from '@/yours/tradeRead'

type Sub = 'suggested' | 'compare' | 'targets' | 'needs' | 'injuries'
const SUBS: Sub[] = ['suggested', 'compare', 'targets', 'needs', 'injuries']
/** No suggestions yet: the search has not answered (or failed). */
const NO_IDEAS: TradeIdea[] = []

const TradesView = ({
  data,
  analysis,
  sub,
  onSub,
  view,
  onView,
}: {
  data: LeagueData
  analysis: Analysis
  sub: string | null
  onSub: (s: string, opts?: { replace?: boolean }) => void
  /** How much each suggested trade shows (a saved preference). */
  view: TradeView
  onView: (v: TradeView) => void
}) => {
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
  const [sort, setSort] = useState<TradeSort>('mine')
  const [makeup, setMakeup] = useState<TradeMakeup>('any')
  const [partner, setPartner] = useState<number | 'all'>('all')
  const [minTheirGain, setMinTheirGain] = useState(DEFAULT_TRADE_CONFIG.minTheirGain)
  const [maxValueAsk, setMaxValueAsk] = useState(DEFAULT_TRADE_CONFIG.maxValueAsk)
  const [showFilters, setShowFilters] = useState(false)
  // Summary rows are a line each, so a batch of them is longer.
  const step = view === 'summary' ? (phone ? 15 : 25) : phone ? 5 : 10
  const [visible, setVisible] = useState(step)
  // On a phone the deal filters share one panel behind a single button.
  const [moreOpen, setMoreOpen] = useState(false)

  const others = useMemo(() => analysis.teams.filter((t) => t.rosterId !== myRosterId), [analysis.teams, myRosterId])

  const { grades } = useFantasy('grades')
  // Past the deadline (or the season), ideas are for looking only: folded away behind the notice until asked for.
  const tw = useMemo(() => tradeWindow(data), [data])
  const [browse, setBrowse] = useState(false)
  // Run in steps on the page's work queue (urgent: someone is looking), so the page draws while it goes. The last
  // answer stays on screen, dimmed, while a new one (other limits) is worked out.
  const found = useTradeSearch({ minTheirGain, maxValueAsk }, { urgent: true })
  const ideas = found.ideas ?? NO_IDEAS
  const searching = found.ideas === null && !found.failed
  const readOf = useTradeRead()
  const reads = useMemo(() => new Map(ideas.map((i) => [i, readOf(i)])), [ideas, readOf])
  // Deals your grades rule out (a "no way", or a player you said they keep) step aside unless asked for.
  const [showRuledOut, setShowRuledOut] = useState(false)
  const openedAt = useRef(Date.now())
  const ruledOut = useMemo(() => ideas.filter((i) => reads.get(i)?.ruledOut).length, [ideas, reads])

  const shown = useMemo(
    () => tradeCards(ideas, { sort, makeup, partner, reads, grades: grades.all, ruledOut: showRuledOut, since: openedAt.current }),
    [ideas, makeup, partner, sort, reads, showRuledOut, grades.all],
  )
  useEffect(() => setVisible(step), [makeup, partner, sort, minTheirGain, maxValueAsk, step])

  const tags = useMemo(() => tradeTags(ideas, shown.slice(0, visible).map((v) => v[0]), (i) => reads.get(i)!.index), [ideas, shown, visible, reads])
  // The deals on screen, each with its key and tag, for either view.
  const page = tradePage(shown.slice(0, visible), tags, sort)

  // What the grades changed, in a sentence, and the teams it names, so their cards can carry the mark.
  const movedOdds = useMemo(() => gradesMoved(grades.lessons), [grades.lessons])
  const gradeSummary = useMemo(() => gradesSummary(grades.lessons, (id) => teamById[id]?.name ?? 'a team'), [grades.lessons, teamById])

  const shapeCounts = useMemo(() => tradeShapes(ideas), [ideas])

  // ---- Targets ----
  const [targetScope, setTargetScope] = useState<'all' | 'rostered' | 'fa'>('all')
  const targets = useMemo(() => tradeTargets(data, analysis), [data, analysis])
  const shownTargets = targets.filter((t) => (targetScope === 'all' ? true : targetScope === 'fa' ? t.ownerId == null : t.ownerId != null))
  // A phone gets the top of each long list, and asks for more; a new scope starts the list over.
  const targetCap = usePhoneCap(20, targetScope)

  // ---- Needs ----
  const [needsView, setNeedsView] = useState<'position' | 'slot'>('position')
  const positions = useMemo(() => needPositions(analysis), [analysis.horizonStarter]) // eslint-disable-line react-hooks/exhaustive-deps -- of the analysis it reads this alone
  const maxNeed = topNeed(needs)
  const needCards = useMemo(() => leagueNeeds(analysis, players, ideas), [analysis, players, ideas])

  // ---- Injuries and roles ----
  const situations = useMemo(() => situationsOf(data, analysis), [data, analysis])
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
          <Empty title="You’re not in this league">Pick one of your leagues from the menu.</Empty>
        </div>
      </>
    )
  }
  if (!data.horizon.length) {
    return (
      <>
        <PageHeader title="Trades" />
        <div className="ff-page-body">
          <Empty title="Season’s over">No weeks are left to project a trade over.</Empty>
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

  // The floating build action steps aside while the builder is open or minimized, while the notice after a discard sits
  // in the same place, and on Compare, which has a Build a trade button of its own.
  const fab = phone && dock?.mode === 'closed' && !dock.toast && tab !== 'compare'
  const limitsChanged = minTheirGain !== DEFAULT_TRADE_CONFIG.minTheirGain || maxValueAsk !== DEFAULT_TRADE_CONFIG.maxValueAsk
  const activeFilters = Number(makeup !== 'any') + Number(partner !== 'all') + Number(limitsChanged)

  const makeupSeg = (
    <Segmented<TradeMakeup>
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
      {others.map((t) => (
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
      className="static! flex h-full"
      buttonClassName="h-full"
      menuClassName="inset-s-auto inset-e-3 w-max min-w-0! max-w-[calc(100%-1.5rem)] [&_.whitespace-nowrap]:whitespace-normal"
      renderButton={(cur, open) => {
        const Icon = TRADE_VIEWS.find((x) => x.key === view)!.Icon
        return (
          <span className={cx('flex h-full items-center border-s border-ff-line px-3 text-ff-text2', open && 'bg-ff-raised text-ff-text')}>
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
        {sharingOn() && ' Only yours move them. They’re also sent to us, anonymously, to check the odds.'}
      </Callout>
    ) : (
      <Callout
        kind="insight"
        action={
          ruledOut > 0 && (
            <TextButton onClick={() => setShowRuledOut((x) => !x)} className="font-mono text-11">
              {showRuledOut ? `hide the ${ruledOut} ruled out` : `show ${ruledOut} ruled out`}
            </TextButton>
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
              { key: 'suggested', label: 'Suggested', count: found.ideas ? ideas.length : 'pending' },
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
              <Segmented<TradeSort>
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
                    {limitsChanged && <span className="size-1.5  bg-ff-warn" />}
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
              <div className={cx('ff-reveal-y -mt-(--ff-gl)', moreOpen && 'is-open')}>
                <div inert={!moreOpen}>
                  <div className="pt-(--ff-gl)">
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
                <div role="img" aria-busy aria-label="Finding trades" className="ff-breathe border border-ff-line bg-ff-panel" style={{ height: step * 44 }} />
              ) : (
                <div role="img" aria-busy aria-label="Finding trades" className="ff-grid-gap grid grid-cols-1 lg:grid-cols-[repeat(auto-fill,minmax(min(100%,500px),1fr))]">
                  {Array.from({ length: step }, (_, i) => (
                    <div key={i} className="ff-breathe h-56 border border-ff-line bg-ff-panel" />
                  ))}
                </div>
              )
            ) : found.failed ? (
              <Empty title="Couldn’t work out trades">Something went wrong finding deals. Reload the league to try again.</Empty>
            ) : shown.length === 0 ? (
              <Empty title={ideas.length ? 'No deals match these filters' : 'No deal helps both lineups'}>
                {minTheirGain >= 0 ? `Lower "They gain at least" under ${phone ? 'Filters' : 'Limits'} to see deals you'd have to sell.` : 'Try a different makeup or partner.'}
              </Empty>
            ) : (
              <>
                {/* Two across only where each card gets the room it is laid out for (its send and get side by side), by
                    the page's own width rather than the window's: one column beside a docked Assistant GM. */}
                {view === 'summary' ? (
                  <div aria-busy={found.pending || undefined} className={cx('border border-ff-line bg-ff-panel motion-safe:transition-opacity', found.pending && 'opacity-60')}>
                    <TradeRowHead />
                    <ul className="rule-y rule-ff-line">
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
              Every one-for-one that helps you, grown into bigger deals only when an added piece helps. Numbers are points a week added to each side’s best lineup, injuries counted. The side taking more players drops its weakest.
            </Footnote>
            </>
            )}
        </TabSection>

        <TabSection id="compare" active={tab === 'compare'}>
          <CompareView onSuggested={() => onSub('suggested')} />
        </TabSection>

        <TabSection id="targets" active={tab === 'targets'}>
          <Panel
            title="Who’d help your lineup"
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
              {...contextExpand(data.context, players)}
              defaultSort="add"
              empty="Nobody outside your roster beats your starters."
              columns={[
                { key: 'p', label: 'Player', sticky: true, render: (t) => <PlayerName player={players[t.id]} id={t.id} sub={t.ownerId == null ? <span className="text-ff-pos">{FREE_AGENT}</span> : <TeamName id={t.ownerId} avatar={false} />} /> },
                { key: 'slot', label: 'Starts at', hideBelow: 'sm', render: (t) => <span className="font-mono text-11.5 text-ff-text2">{t.slot ?? '—'}</span> },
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
                { key: 'play', label: 'Plays', align: 'right', hideBelow: 'md', sort: (t) => data.context[t.id]?.play ?? 1, render: (t) => <span className={playRisk(data.context[t.id]) === 'low' ? 'text-ff-neg' : ''}>{pct(data.context[t.id]?.play)}</span> },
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
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5" role="group" aria-label="Legend">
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

          <Panel title="Needs by team" actions={<span>pts/wk</span>} pad={false} className="max-md:order-first">
            <div className="grid grid-cols-1 gap-px bg-ff-line/60 sm:grid-cols-2 xl:grid-cols-3">
              {needCards.map((c) => (
                <div key={c.team.rosterId} className={cx('flex min-w-0 flex-col gap-2 bg-ff-panel px-3 py-2.5', c.mine && 'shadow-[inset_2px_0_0_rgb(var(--ff-accent))]')}>
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar src={c.team.avatar} name={c.team.name} size={20} />
                    <span className={cx('min-w-0 flex-1 truncate text-13 text-ff-text', c.mine && 'font-medium')}>{c.team.name}</span>
                    {c.mine ? <MineTag short /> : <span className="num text-11 text-ff-muted">{fmt(c.lineup)}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.holes.length ? (
                      c.holes.map((h) => (
                        <span key={h.pos} className={cx('inline-flex items-baseline gap-1 border px-1.5 py-0.5 font-mono text-11', h.big ? 'border-ff-neg/40 bg-ff-neg/10 text-ff-neg' : 'border-ff-line text-ff-text2')}>
                          {h.pos}
                          <span className="num">+{fmt(h.pts)}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-12 text-ff-muted">No real holes</span>
                    )}
                    {c.strong && (
                      <span className="text-11.5 text-ff-muted">
                        strongest at <span className="font-mono text-ff-text2">{slotName(c.strong.slot)}</span> <span className="num text-ff-pos">+{fmt(c.strong.gap)}</span>
                      </span>
                    )}
                  </div>
                  {c.supply && (
                    <p className="text-12 leading-[1.45] text-ff-text2">
                      <span className="me-1 font-mono text-ff-pos" aria-hidden>
                        +
                      </span>
                      From your bench: {players[c.supply.id]?.name} <span className="num text-ff-muted">{c.supply.pos} {fmt(c.supply.pts)}</span>
                    </p>
                  )}
                  {!c.mine && c.ideas > 0 && (
                    <TextButton
                      onClick={() => {
                        setPartner(c.team.rosterId)
                        onSub('suggested')
                      }}
                      className="mt-auto self-start font-mono text-11"
                    >
                      See {c.ideas} deal{c.ideas === 1 ? '' : 's'} with them
                    </TextButton>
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
              {...contextExpand(data.context, players)}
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
                { key: 'play', label: 'Plays', align: 'right', sort: (r) => data.context[r.id].play, render: (r) => pct(data.context[r.id].play) },
                { key: 'raw', label: 'Base', align: 'right', hideBelow: 'sm', title: 'Projected points a week before injuries and role changes', sort: (r) => data.context[r.id].raw, render: (r) => fmt(data.context[r.id].raw) },
                { key: 'adj', label: 'Now', align: 'right', title: 'Projected after his chance of playing and teammates’ absences', sort: (r) => data.context[r.id].adjusted, render: (r) => fmt(data.context[r.id].adjusted) },
                {
                  key: 'chg',
                  label: 'Change',
                  align: 'right',
                  sort: (r) => data.context[r.id].adjusted - data.context[r.id].raw,
                  render: (r) => <Num value={data.context[r.id].adjusted - data.context[r.id].raw} signed />,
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
  const { openTeam } = useFantasy('openTeam')
  const maxGap = Math.max(1, ...teams.flatMap((t) => needs[t.rosterId]?.slots.map((s) => Math.abs(s.gap)) ?? []))
  return (
    <StickyScroll fade={false}>
      <table className="w-full border-separate border-spacing-0.5 text-12">
        <thead>
          <tr>
            <th className="ff-stick sticky inset-s-0 z-10 bg-ff-panel px-2 py-1.5 text-start font-mono text-10.5 font-normal uppercase tracking-wider text-ff-muted">
              <span className="ff-stick-name">Team</span>
            </th>
            {slots.map((s, i) => (
              <th key={i} data-col={`slot${i}`} className="px-1 py-1.5 text-center font-mono text-10.5 font-normal uppercase tracking-wider text-ff-muted">
                {slotName(s.name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.rosterId}>
              <td className={cx('ff-stick sticky inset-s-0 z-10 bg-ff-panel px-2 py-1', t.rosterId === myRosterId ? 'font-medium text-ff-accent' : 'text-ff-text')}>
                <span className="ff-stick-name">
                  {/* A name cut short as the table scrolls is still a tap from the team in full. */}
                  <button type="button" onClick={() => openTeam(t.rosterId)} title={t.name} className="block max-w-[140px] truncate text-start hover:underline">
                    {t.name}
                  </button>
                </span>
              </td>
              {needs[t.rosterId]?.slots.map((s) => {
                const a = Math.min(1, Math.abs(s.gap) / maxGap)
                const bg = s.gap >= 0 ? `rgb(var(--ff-accent) / ${0.08 + a * 0.5})` : `rgb(var(--ff-neg) / ${0.08 + a * 0.5})`
                return (
                  <td key={s.index} className="num h-8 min-w-[52px] rounded-1 px-1 text-center text-ff-text" style={{ background: Math.abs(s.gap) < 0.25 ? 'rgb(var(--ff-sunken))' : bg }} title={`${s.slot}: ${s.pts.toFixed(1)} pts/wk, league ${s.leagueAvg.toFixed(1)}`}>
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
      <h2 className="text-13.5 font-medium text-ff-text">Trades are closed</h2>
      <p className="mt-0.5 text-12.5 text-ff-text2">
        {w.deadline != null ? `The deadline was week ${w.deadline}.` : 'Not until next season.'}
        {w.dynasty ? ' Ideas below value this season only, not your dynasty.' : w.keepers ? ` Keepers: ${w.keepers} a team. Ideas below value this season only.` : ''}
      </p>
    </div>
    <Button size="sm" variant="outline" onClick={onToggle} aria-expanded={open}>
      {open ? 'Hide ideas' : 'Show ideas'}
    </Button>
  </section>
)
