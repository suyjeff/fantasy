import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { analyze, withWeights, type Analysis } from '@/engine/analysis'
import { BASE_AVAILABILITY, SKILL_POSITIONS } from '@/engine/context'
import { starterDemand } from '@/engine/lineup'
import { DEFAULT_POWER_WEIGHTS, RESULTS_PRIOR_GAMES, type PowerWeights } from '@/engine/power'
import { clearFantasyCache } from '@/data/sleeper'
import type { LeagueData } from '@/data/useLeagueData'
import { DEFAULT_MODEL, type ModelConfig } from '@/engine/war'
import { Histogram, Legend } from '@/shared/ui/charts'
import PlayerName from '@/shared/ui/PlayerName'
import { useFantasy } from '@/shared/store/fantasy'
import { MONKE } from '@/shared/shell/brand'
import {
  Avatar,
  Badge,
  Button,
  N,
  Num,
  PageHeader,
  Panel,
  Stat,
  StatGrid,
  Table,
  TabSection,
  Tabs,
  cx,
  usePhone,
  fmt,
  fmtSigned,
  pct,
  type Column,
  type PageChange,
  Disclosure,
  Footnote,
} from '@/shared/ds'
import { sharingOn } from '@/data/sharedGrades'
import { BehaviorTab, ForecastTab, OverviewTab, SystemTab } from './ModelSystem'
import { COMPONENTS } from '@/features/power/PowerView'
import { YOU } from '@/shared/lib/labels'

import { READOUT, TUNING, type Sub } from './modelTabs'
import { feedback } from '@/shared/lib/feedback'
const LABEL: Record<Sub, string> = {
  overview: 'Overview',
  system: 'Wiring',
  forecast: 'Forecast',
  behavior: 'Behaviour',
  data: 'Data',
  value: 'Player value',
  power: 'Composite',
  availability: 'Availability',
}
/** Each tab in one line: what it is for, and what, if anything, you can change there (`you`) or do (`how`). */
const INTRO: Partial<Record<Sub, { what: string; you: string | null; how?: string }>> = {
  system: { what: 'The inputs, the models, and what feeds what.', how: 'Hover a box to trace it; click to open it.', you: null },
  forecast: { what: 'The team ratings and simulated seasons behind playoff odds and Power Rank.', you: null },
  behavior: { what: 'How each manager trades, read from the league’s transactions. Feeds the yes-odds on trade cards.', you: null },
  data: { what: 'What was loaded, from where, and when.', you: null },
  value: { what: 'What a player is worth: points per week over the starter you could replace him with.', you: 'replacement depth (moves values, trades and the forecast) and recency half-life (moves “Now” and roster strength).' },
  power: { what: 'How the Composite ranking weighs each signal.', you: 'the weights. They only change the Composite view on Power Rank.' },
  availability: { what: 'How injuries and absences are priced, and where the lost points go.', you: null },
}

const fill = (slot: string) => `rgb(var(--ff-${slot}))`
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps

// ---------- Console pieces ----------

/**
 * One tunable. The track carries a tick at the default so you can see how far
 * you have pushed it; the readout turns accent when it is off default.
 */
const Param = ({
  label,
  value,
  def,
  min,
  max,
  step,
  onChange,
  format = (v) => String(v),
  hint,
  className,
  onRelease = false,
}: {
  /**
   * Apply on release rather than on every step: a drag shows its value as it goes and sets it once let go (each arrow
   * key still sets it at once). For settings that redo the whole forecast, the season simulation included.
   */
  onRelease?: boolean
  label: string
  value: number
  def: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  hint?: ReactNode
  className?: string
}) => {
  // The value under the thumb while a drag is held, set when it is let go. Let go is the input's change event, or
  // the pointer lifting, cancelled or focus leaving (a drag that ends where it began fires no change): each settles
  // the draft, and sets the value only if it moved. A new value from outside (reset, Reset all) drops any draft.
  const [draft, setDraft] = useState<number | null>(null)
  const [was, setWas] = useState(value)
  if (was !== value) {
    setWas(value)
    if (draft != null) setDraft(null)
  }
  const input = useRef<HTMLInputElement>(null)
  const commit = useRef(onChange)
  commit.current = onChange
  const current = useRef(value)
  current.current = value
  useEffect(() => {
    const el = input.current
    if (!el || !onRelease) return
    // A drag let go redoes the forecast: heard once, as its numbers come in (never per step, nor per arrow key).
    let dragging = false
    const done = () => {
      setDraft(null)
      const v = Number(el.value)
      const dragged = dragging
      dragging = false
      if (v !== current.current) {
        current.current = v
        commit.current(v)
        if (dragged) feedback.count({ duration: 500 })
      }
    }
    const events = ['change', 'pointerup', 'pointercancel', 'blur'] as const
    for (const t of events) el.addEventListener(t, done)
    // A drag let go outside the input (no implicit capture) still ends it.
    const down = () => {
      dragging = true
      window.addEventListener('pointerup', done, { once: true })
    }
    el.addEventListener('pointerdown', down)
    return () => {
      for (const t of events) el.removeEventListener(t, done)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', done)
    }
  }, [onRelease])
  value = draft ?? value
  const changed = !near(value, def, step / 2)
  const at = (v: number) => (v - min) / (max - min || 1)
  // A 14px thumb travels 14px less than the track; keep the tick under its centre.
  const tickLeft = `calc(${at(def) * 100}% + ${(0.5 - at(def)) * 14}px)`
  return (
    <div className={cx('border-b border-ff-line px-3 py-2.5 last:border-b-0', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-13 text-ff-text">{label}</span>
        <div className="flex shrink-0 items-baseline gap-2">
          {changed && (
            <button onClick={() => onChange(def)} className="ff-hit font-mono text-10 uppercase tracking-wider text-ff-muted hover:text-ff-accent">
              reset
            </button>
          )}
          <span className={cx('num min-w-11 rounded-xs bg-ff-sunken px-1.5 py-0.5 text-end text-12.5', changed ? 'text-ff-accent' : 'text-ff-text')}>{format(value)}</span>
        </div>
      </div>
      <div className="relative mt-1">
        <span className="pointer-events-none absolute top-[3px] h-3 w-px bg-ff-muted/70" style={{ left: tickLeft }} aria-hidden />
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          ref={input}
          onChange={(e) => (onRelease ? setDraft(Number(e.target.value)) : onChange(Number(e.target.value)))}
          className="ff-range relative w-full"
          style={{ ['--fill' as string]: `${at(value) * 100}%` }}
        />
      </div>
      <div className="flex justify-between font-mono text-10 text-ff-muted">
        <span>{format(min)}</span>
        <span>default {format(def)}</span>
        <span>{format(max)}</span>
      </div>
      {hint && <p className="mt-1 text-11.5 leading-snug text-ff-muted">{hint}</p>}
    </div>
  )
}

const Code = ({ children }: { children: string }) => (
  <pre className="ff-scroll ff-scroll-x rounded-xs border border-ff-line bg-ff-sunken px-3 py-2.5 font-mono text-11.5 leading-relaxed text-ff-text2">{children}</pre>
)

/** z-score as a bar either side of a centre line, clipped at ±2.5. */
const ZBar = ({ z, slot }: { z: number; slot: string }) => {
  const w = Math.min(1, Math.abs(z) / 2.5) * 50
  return (
    <span className="inline-flex items-center gap-1.5" title={`z ${fmtSigned(z, 2)}`}>
      <span className="relative h-2.5 w-14 rounded-2 bg-ff-sunken">
        <span className="absolute inset-y-0 left-1/2 w-px bg-ff-line2" />
        <span className="absolute inset-y-px rounded-2" style={{ background: fill(slot), width: `${w}%`, left: z >= 0 ? '50%' : `${50 - w}%` }} />
      </span>
      <span className="num w-9 text-end text-11 text-ff-text2">{fmtSigned(z, 1)}</span>
    </span>
  )
}

const RankDelta = ({ d }: { d: number }) =>
  d === 0 ? <span className="num text-ff-muted">·</span> : <span className={cx('num text-11.5', d > 0 ? 'text-ff-pos' : 'text-ff-neg')}>{d > 0 ? `▲${d}` : `▼${-d}`}</span>

/** Every parameter that differs from its default, as `key: default → now`. */
const diffList = (model: ModelConfig, weights: PowerWeights) => {
  const out: string[] = []
  for (const k of Object.keys(DEFAULT_MODEL) as (keyof ModelConfig)[]) if (!near(model[k], DEFAULT_MODEL[k], 1e-6)) out.push(k)
  for (const k of Object.keys(DEFAULT_POWER_WEIGHTS) as (keyof PowerWeights)[]) if (!near(weights[k], DEFAULT_POWER_WEIGHTS[k], 1e-6)) out.push(`w.${k}`)
  return out
}

// ---------- View ----------

type Props = {
  data: LeagueData
  analysis: Analysis
  sub: string | null
  onSub: PageChange
  model: ModelConfig
  setModel: (m: ModelConfig) => void
  weights: PowerWeights
  setWeights: (w: PowerWeights) => void
  reload: () => void
}

const ModelView = ({ mode, data, analysis, sub, onSub, model, setModel, weights, setWeights, reload }: Props & { mode: 'readout' | 'tuning' }) => {
  const { go } = useFantasy('go')
  const subs = mode === 'readout' ? READOUT : TUNING
  const tab: Sub = subs.includes(sub as Sub) ? (sub as Sub) : subs[0]
  const changed = diffList(model, weights)
  // On phones each tab is a page of its own and the tab choice moves to the top bar.
  const stacked = usePhone()
  // A link to any tab, on whichever page holds it.
  const open = (s: string) => (subs.includes(s as Sub) ? onSub(s) : go(TUNING.includes(s as Sub) ? 'model' : 'monke', s))

  // The same league run at the defaults, so every readout can show what your settings moved.
  // Weights alone only re-rank, so that case skips the full re-analysis.
  // From the model as the page has settled on it (src/App defers it), so the defaults' analysis runs in the same
  // deferred render as the page's own, never in the slider's release.
  const settled = useDeferredValue(model)
  const modelChanged = diffList(settled, weights).some((k) => !k.startsWith('w.'))
  // The defaults' analysis depends on the league alone: worked out once, not again for every step of a slider.
  const defaults = useMemo(() => (modelChanged ? analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS) : null), [data, modelChanged])
  const atDefaults = !changed.length
  const baseline = useMemo(() => (atDefaults ? analysis : (defaults ?? withWeights(analysis, DEFAULT_POWER_WEIGHTS))), [atDefaults, defaults, analysis])

  return (
    <>
      <PageHeader
        title={mode === 'readout' ? <span title={MONKE.long}>{MONKE.name}</span> : 'Tuning'}
        actions={
          changed.length > 0 && (
            <>
              <Badge tone="accent">{changed.length} off default</Badge>
              <Button
                size="sm"
                onClick={() => {
                  setModel(DEFAULT_MODEL)
                  setWeights(DEFAULT_POWER_WEIGHTS)
                }}
              >
                Reset all
              </Button>
            </>
          )
        }
        tabs={
          <Tabs<Sub>
            requested={sub}
            value={tab}
            onChange={onSub}
            stacked={stacked}
            items={subs.map((k) => ({ key: k, label: LABEL[k] }))}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        {subs.map((k) => {
          const base = INTRO[k]
          // With shared grades on, the yes-odds also learn from the league's other managers.
          const intro = base && k === 'behavior' && sharingOn() ? { ...base, what: `${base.what} They also learn from every manager’s grades in this league, anonymously.` } : base
          return (
            <TabSection key={k} id={k} active={tab === k}>
              {intro && (
                <p className="max-w-[80ch] border-s-2 border-ff-line2 ps-3 text-12.5 leading-snug text-ff-text2">
                  {intro.what}
                  {intro.how && ` ${intro.how}`}
                  {intro.you && <span className="text-ff-text"> Yours to set: {intro.you}</span>}
                </p>
              )}
              {k === 'overview' && <OverviewTab open={open} />}
              {k === 'system' && <SystemTab onSub={open} />}
              {k === 'forecast' && <ForecastTab />}
              {k === 'behavior' && <BehaviorTab />}
              {k === 'value' && <ValueTab data={data} analysis={analysis} baseline={baseline} model={model} setModel={setModel} />}
              {k === 'power' && <PowerTab analysis={analysis} baseline={baseline} weights={weights} setWeights={setWeights} />}
              {k === 'availability' && <AvailabilityTab data={data} analysis={analysis} />}
              {k === 'data' && <DataTab data={data} analysis={analysis} reload={reload} />}
            </TabSection>
          )
        })}
      </div>
    </>
  )
}

// ---------- Player value ----------

const ValueTab = ({ data, analysis, baseline, model, setModel }: { data: LeagueData; analysis: Analysis; baseline: Analysis; model: ModelConfig; setModel: (m: ModelConfig) => void }) => {
  const players = data.players
  const numTeams = data.league.total_rosters || data.rosters.length
  const demand = starterDemand(data.league.roster_positions ?? [], numTeams)
  const positions = Object.keys(demand)
  const isDefault = analysis === baseline

  const avgLevel = (a: Analysis, pos: string) => {
    const xs = data.valueWeeks.map((w) => a.levels[w]?.[pos] ?? 0)
    return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0
  }
  const levelRows = positions.map((pos) => ({
    pos,
    demand: demand[pos],
    rank: Math.round(demand[pos] * (1 + model.benchFactor)),
    toDate: avgLevel(analysis, pos),
    toDateBase: avgLevel(baseline, pos),
    ahead: analysis.horizonReplacement[pos] ?? 0,
    aheadBase: baseline.horizonReplacement[pos] ?? 0,
    starter: analysis.horizonStarter[pos] ?? 0,
  }))

  const withGames = Object.values(analysis.values).filter((v) => v.games > 0)
  const above = withGames.filter((v) => v.war > 0).length
  const aboveBase = Object.values(baseline.values).filter((v) => v.games > 0 && v.war > 0).length
  const repriced = Object.keys(analysis.market).filter((id) => analysis.rosteredBy[id] !== undefined && Math.abs((analysis.market[id] ?? 0) - (baseline.market[id] ?? 0)) >= 0.25).length

  // Replacement depth shifts every player at a position by the same amount, so
  // what it really changes is the order across positions. Show that.
  const movers = useMemo(() => {
    if (isDefault) return []
    const rank = (m: Record<string, number>) => {
      const ids = Object.keys(m).filter((id) => players[id] && (m[id] ?? 0) > -50)
      ids.sort((a, b) => (m[b] ?? 0) - (m[a] ?? 0))
      return Object.fromEntries(ids.map((id, i) => [id, i + 1])) as Record<string, number>
    }
    const now = rank(analysis.market)
    const before = rank(baseline.market)
    return Object.keys(now)
      .filter((id) => now[id] <= 100 && (before[id] ?? 999) <= 100)
      .map((id) => ({ id, rank: now[id], move: (before[id] ?? now[id]) - now[id], value: analysis.market[id] ?? 0, delta: (analysis.market[id] ?? 0) - (baseline.market[id] ?? 0) }))
      .filter((m) => m.move !== 0)
      .sort((a, b) => Math.abs(b.move) - Math.abs(a.move) || a.rank - b.rank)
      .slice(0, 20)
  }, [isDefault, analysis, baseline, players])

  const top = useMemo(() => [...withGames].sort((a, b) => b.war - a.war).slice(0, 12), [withGames])

  const phone = usePhone()
  const params = (
    <Panel title="Parameters" pad={false}>
      <Param
        onRelease
        label="Replacement depth"
        value={model.benchFactor}
        def={DEFAULT_MODEL.benchFactor}
        min={0}
        max={1.5}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onChange={(v) => setModel({ ...model, benchFactor: v })}
        hint={
          <>
            Where replacement sits past the league&apos;s starters. <N>0</N> = the worst starter (classic VBD); <N>0.6</N> ≈ the best free agent.
          </>
        }
      />
      <Param
        onRelease
        label="Recency half-life"
        value={model.halfLife}
        def={DEFAULT_MODEL.halfLife}
        min={0}
        max={8}
        step={1}
        format={(v) => (v === 0 ? 'off' : `${v} wk`)}
        onChange={(v) => setModel({ ...model, halfLife: v })}
        hint="How fast old weeks fade in “Now” WAR and roster strength. A week this old counts half."
      />
    </Panel>
  )
  const definitions = (
    <Panel title="Definitions" bodyClassName="space-y-2 text-12.5 leading-relaxed text-ff-text2">
      <Code>{`PAR_w  = pts_w − repl(pos, w)
WAR_w  = Φ(PAR_w / σ√2) − 0.5
σ      = ${fmt(analysis.sigma, 2)}  (team score sd)
Value  = perActive − repl_horizon(pos)`}</Code>
      <p>
        WAR converts points to wins against a random opponent, so one huge week caps at one win. <b className="font-medium text-ff-text">Value</b> is the forward-looking version trades
        use.
      </p>
    </Panel>
  )
  const effect = (
    <StatGrid>
      <Stat
        label="Above replacement"
        value={above}
        unit={`of ${withGames.length}`}
        vs={!isDefault && above !== aboveBase ? { d: above - aboveBase, digits: 0, ref: 'vs default' } : undefined}
        hint="Players with games who score above replacement level."
      />
      <Stat label="Team score σ" value={fmt(analysis.sigma, 1)} unit="pts" hint="The spread of team scores in a week; it sets the WAR scale." />
      <Stat label="Trade prices moved" value={isDefault ? '–' : repriced} sub={isDefault ? 'at defaults' : undefined} hint="Rostered players whose price moved by 0.25 pts/wk or more." />
      <Stat label="Value weeks" value={data.valueWeeks.length} sub={`${data.valueSeason} wks ${data.valueWeeks[0] ?? '–'}–${data.valueWeeks[data.valueWeeks.length - 1] ?? '–'}`} />
    </StatGrid>
  )
  const levels = (
    <Panel title="Replacement level by position" pad={false} actions={!isDefault && <Badge tone="accent">Δ vs default</Badge>}>
      <Table
        rows={levelRows}
        rowKey={(r) => r.pos}
        dense
        columns={[
          { key: 'pos', label: 'Pos', render: (r) => <span className="font-mono text-11.5 text-ff-text">{r.pos}</span> },
          { key: 'demand', label: 'Started/wk', align: 'right', title: 'League-wide starter demand, flex slots split by usage', render: (r) => fmt(r.demand) },
          { key: 'rank', label: 'Repl rank', align: 'right', render: (r) => `${r.pos}${r.rank}` },
          { key: 'td', label: 'To date', align: 'right', title: 'Replacement points per week, season to date', render: (r) => <span className="text-ff-text">{fmt(r.toDate)}</span> },
          ...(!isDefault ? [{ key: 'tdd', label: 'Δ', align: 'right' as const, render: (r: (typeof levelRows)[number]) => <Num value={r.toDate - r.toDateBase} signed /> }] : []),
          { key: 'ah', label: 'Ahead', align: 'right', title: 'Replacement points per active week over the pricing horizon', render: (r) => <span className="text-ff-text">{fmt(r.ahead)}</span> },
          ...(!isDefault ? [{ key: 'ahd', label: 'Δ', align: 'right' as const, render: (r: (typeof levelRows)[number]) => <Num value={r.ahead - r.aheadBase} signed /> }] : []),
          { key: 'st', label: 'Avg starter', align: 'right', title: 'Average starter’s points per active week over the pricing horizon', render: (r) => fmt(r.starter) },
        ]}
      />
    </Panel>
  )
  const spread = (
    <div className="ff-grid-gap grid grid-cols-1 xl:grid-cols-2">
      <Panel title="WAR distribution" actions={<span className="num">{withGames.length} players</span>}>
        <Histogram values={withGames.map((v) => v.war)} bins={24} marker={0} markerLabel="replacement" format={(v) => fmt(v, 1)} />
      </Panel>
      {isDefault ? (
        <Panel title="Top WAR" pad={false}>
          <Table
            rows={top}
            rowKey={(v) => v.id}
            dense
            maxHeight={260}
            columns={[
              { key: 'p', label: 'Player', render: (v) => <PlayerName player={players[v.id]} id={v.id} size={22} /> },
              { key: 'ppg', label: 'PPG', align: 'right', render: (v) => fmt(v.ppg) },
              { key: 'war', label: 'WAR', align: 'right', render: (v) => <Num value={v.war} signed digits={2} /> },
            ]}
          />
        </Panel>
      ) : (
        <Panel title="Value rank, reordered" pad={false} actions={<span>top 100</span>}>
          <Table
            rows={movers}
            rowKey={(m) => m.id}
            dense
            maxHeight={260}
            empty="No one in the top 100 changed places."
            columns={[
              { key: 'rk', label: 'Rk', align: 'right', render: (m) => <span className="num text-ff-text">{m.rank}</span> },
              { key: 'mv', label: 'Δ', render: (m) => <RankDelta d={m.move} /> },
              { key: 'p', label: 'Player', render: (m) => <PlayerName player={players[m.id]} id={m.id} size={22} /> },
              { key: 'v', label: 'Value', align: 'right', title: 'Pts/wk above replacement over the horizon', render: (m) => <span className="text-ff-text">{fmt(m.value)}</span> },
              { key: 'd', label: 'Δ', align: 'right', render: (m) => <Num value={m.delta} signed /> },
            ]}
          />
        </Panel>
      )}
    </div>
  )

  // On a phone the sliders and what they did come first; the definitions and the distributions fold away.
  if (phone)
    return (
      <div className="ff-stack">
        {params}
        {effect}
        {levels}
        <Disclosure summary="The working: definitions, WAR distribution, top players" className="ff-stack">
          {definitions}
          {spread}
        </Disclosure>
      </div>
    )

  return (
    <div className="ff-grid-gap grid grid-cols-1 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
      <div className="ff-stack">
        {params}
        {definitions}
      </div>
      <div className="min-w-0 ff-stack">
        {effect}
        {levels}
        {spread}
      </div>
    </div>
  )
}

// ---------- Power ----------

const POWER_HINT: Record<keyof PowerWeights, string> = {
  allPlay: 'Record against every team every week. Removes schedule luck.',
  points: 'Raw points per game.',
  recent: 'Points per game over the last three weeks.',
  roster: 'Recency-weighted WAR of the optimal lineup plus a discounted bench. The forward-looking piece.',
  efficiency: 'Points scored as a share of the optimal lineup. Rewards setting lineups well.',
}

const PowerTab = ({ analysis, baseline, weights, setWeights }: { analysis: Analysis; baseline: Analysis; weights: PowerWeights; setWeights: (w: PowerWeights) => void }) => {
  const sum = COMPONENTS.reduce((a, c) => a + Math.max(0, weights[c.key]), 0) || 1
  const shares = COMPONENTS.map((c) => ({ ...c, share: Math.max(0, weights[c.key]) / sum }))
  const changed = analysis !== baseline
  const moved = analysis.power.filter((p) => baseline.powerById[p.rosterId]?.rank !== p.rank).length

  const columns: Column<(typeof analysis.power)[number]>[] = [
    { key: 'rk', label: 'Rk', sort: (p) => -p.rank, render: (p) => <span className="num text-ff-text">{p.rank}</span> },
    ...(changed
      ? [
          {
            key: 'd',
            label: 'Δ',
            sort: (p: (typeof analysis.power)[number]) => baseline.powerById[p.rosterId].rank - p.rank,
            render: (p: (typeof analysis.power)[number]) => <RankDelta d={baseline.powerById[p.rosterId].rank - p.rank} />,
          },
        ]
      : []),
    {
      key: 'team',
      label: 'Team',
      sticky: true,
      render: (p) => {
        const t = analysis.teamById[p.rosterId]
        return (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar src={t.avatar} name={t.name} size={20} />
            <span className={cx('max-w-[150px] truncate', p.rosterId === analysis.myRosterId ? 'font-medium text-ff-accent' : 'text-ff-text')}>{t.name}</span>
          </span>
        )
      },
    },
    { key: 'score', label: 'Score', align: 'right', title: 'Chance to beat an avg team in a week', sort: (p) => p.score, render: (p) => <span className="text-ff-text">{fmt(p.score, 0)}</span> },
    ...COMPONENTS.map((c, i) => ({
      key: c.key,
      label: c.label,
      hideBelow: (i < 2 ? undefined : i < 4 ? 'sm' : 'md') as Column<unknown>['hideBelow'],
      sort: (p: (typeof analysis.power)[number]) => p.components[c.key],
      render: (p: (typeof analysis.power)[number]) => <ZBar z={p.components[c.key]} slot={c.slot} />,
    })),
  ]

  const method = (
    <Panel title="Method">
      <Code>{`z_k    = (x_k − μ_k) / σ_k
r      = n / (n + ${RESULTS_PRIOR_GAMES})   results only; roster r = 1
c      = Σ (w_k / Σw) · r · z_k
margin = c · sd(PPG)          pts/wk vs avg
power  = 100 · Φ(margin / (σ√2))`}</Code>
      <div className="mt-2">
        <Footnote label="How the weights become a score">
          Components are z-scored across the <N>{analysis.teams.length}</N> teams, so only weight shares matter; one with no data yet drops out. Results shrink toward avg by
          games played; roster strength doesn&apos;t. <N>50</N> = an avg team. Bars show regressed z, clipped at <N>±2.5</N>.
        </Footnote>
      </div>
    </Panel>
  )

  return (
    <div className="ff-stack">
      <Panel title="Weights" pad={false}>
        <div className="space-y-2 border-b border-ff-line px-3 py-2.5">
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-3" role="img" aria-label="Normalized weights">
            {shares.map((s) => (s.share > 0 ? <span key={s.key} style={{ width: `${s.share * 100}%`, background: fill(s.slot) }} title={`${s.label} ${pct(s.share)}`} /> : null))}
          </div>
          <Legend items={shares.map((s) => ({ label: s.label, slot: s.slot, value: pct(s.share) }))} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5">
          {COMPONENTS.map((c) => (
            <Param
              key={c.key}
              label={c.label}
              value={weights[c.key]}
              def={DEFAULT_POWER_WEIGHTS[c.key]}
              min={0}
              max={1}
              step={0.05}
              format={(v) => v.toFixed(2)}
              onChange={(v) => setWeights({ ...weights, [c.key]: v })}
              hint={POWER_HINT[c.key]}
              className="sm:odd:border-e xl:border-b-0 xl:border-e last:xl:border-e-0"
            />
          ))}
        </div>
      </Panel>
      <div className="ff-grid-gap grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Rankings at these weights" pad={false} actions={changed ? <span className="num">{moved} teams moved</span> : <span>defaults</span>}>
          <Table rows={analysis.power} rowKey={(p) => p.rosterId} columns={columns} defaultSort="rk" defaultDesc rowClass={(p) => cx(p.rosterId === analysis.myRosterId && 'ff-mine')} />
        </Panel>
        {method}
      </div>
    </div>
  )
}

// ---------- Availability ----------

const AvailabilityTab = ({ data, analysis }: { data: LeagueData; analysis: Analysis }) => {
  const players = data.players
  const rostered = Object.keys(analysis.rosteredBy).filter((id) => SKILL_POSITIONS.includes(players[id]?.pos as (typeof SKILL_POSITIONS)[number]))
  const rates = rostered.map((id) => data.availability[id]?.rate).filter((r): r is number => r != null)
  const adjusted = useMemo(
    () =>
      rostered
        .map((id) => ({ id, c: data.context[id] }))
        .filter((r) => r.c && (r.c.lost > 0.05 || r.c.gained > 0.05))
        .sort((a, b) => Math.abs(b.c.adjusted - b.c.raw) - Math.abs(a.c.adjusted - a.c.raw)),
    [rostered.join(','), data.context], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const totalLost = adjusted.reduce((a, r) => a + r.c.lost, 0)
  const totalGained = adjusted.reduce((a, r) => a + r.c.gained, 0)
  const owner = (id: string) => (analysis.rosteredBy[id] === analysis.myRosterId ? <span className="text-ff-accent">{YOU}</span> : analysis.teamById[analysis.rosteredBy[id]]?.name)

  return (
    <div className="ff-stack">
      <StatGrid>
        <Stat label="League prior" value={pct(BASE_AVAILABILITY)} hint="The share of games a player suits up for, league-wide." />
        <Stat label="Rostered median" value={rates.length ? pct([...rates].sort((a, b) => a - b)[Math.floor(rates.length / 2)]) : '–'} sub={`${rates.length} skill players`} />
        <Stat label="Pts/wk removed" value={fmt(totalLost)} hint="Points a week taken off for injury risk, league-wide." />
        <Stat label="Pts/wk reassigned" value={fmt(totalGained)} hint="Points a week handed to the next men up." />
      </StatGrid>

      <Panel title="Largest adjustments on rosters" pad={false} actions={<span className="num">{adjusted.length} players</span>}>
        <Table
          rows={adjusted}
          rowKey={(r) => r.id}
          maxHeight={420}
          defaultSort="net"
          columns={[
            { key: 'p', label: 'Player', sticky: true, sort: (r) => players[r.id]?.name ?? '', render: (r) => <PlayerName player={players[r.id]} id={r.id} size={22} sub={owner(r.id)} /> },
            { key: 'raw', label: 'Base', align: 'right', title: 'Before injury and role adjustments', sort: (r) => r.c.raw, render: (r) => fmt(r.c.raw) },
            { key: 'adj', label: 'Exp', align: 'right', sort: (r) => r.c.adjusted, render: (r) => <span className="text-ff-text">{fmt(r.c.adjusted)}</span> },
            {
              key: 'lost',
              label: 'Risk',
              align: 'right',
              hideBelow: 'sm',
              sort: (r) => r.c.lost,
              render: (r) => (r.c.lost > 0.05 ? <span className="text-ff-neg">−{fmt(r.c.lost, 2)}</span> : <span className="text-ff-muted">·</span>),
            },
            {
              key: 'gain',
              label: 'Inherits',
              align: 'right',
              hideBelow: 'sm',
              sort: (r) => r.c.gained,
              render: (r) => (r.c.gained > 0.05 ? <span className="text-ff-pos">+{fmt(r.c.gained, 2)}</span> : <span className="text-ff-muted">·</span>),
            },
            { key: 'net', label: 'Net', align: 'right', sort: (r) => Math.abs(r.c.adjusted - r.c.raw), render: (r) => <Num value={r.c.adjusted - r.c.raw} signed digits={2} /> },
            { key: 'play', label: 'Plays', align: 'right', sort: (r) => r.c.play, render: (r) => <span className={r.c.play < 0.8 ? 'text-ff-neg' : ''}>{pct(r.c.play)}</span> },
            {
              key: 'hist',
              label: 'History',
              align: 'right',
              hideBelow: 'md',
              title: 'Games played of team games in the seasons counted, and the shrunk rate',
              sort: (r) => r.c.availability?.rate ?? 1,
              render: (r) => (r.c.availability ? `${r.c.availability.played}/${r.c.availability.games} · ${pct(r.c.availability.rate)}` : '–'),
            },
          ]}
        />
      </Panel>
    </div>
  )
}

// ---------- Data ----------

const DataTab = ({ data, analysis, reload }: { data: LeagueData; analysis: Analysis; reload: () => void }) => {
  const matchupWeeks = Object.keys(data.matchupsByWeek).length
  const espn = data.provider === 'espn'
  const scheduleGames = data.schedule ? Object.values(data.schedule.opp).reduce((a, o) => a + Object.keys(o).length, 0) / 2 : 0
  const rows: { src: string; what: string; n: ReactNode }[] = [
    { src: '/players/nfl', what: 'Player database', n: Object.keys(data.players).length },
    // An ESPN league comes from ESPN's league API; everything else is Sleeper's either way.
    ...(espn
      ? [
          { src: 'espn:/leagues/{id}?view=mSettings…', what: `${data.league.name} · rosters · schedule`, n: `${data.league.total_rosters} teams` },
          { src: 'espn:/leagues/{id}?scoringPeriodId={w}', what: 'Weekly lineups and moves', n: `${matchupWeeks} wks` },
        ]
      : [
          { src: '/league/{id}', what: data.league.name, n: `${data.league.total_rosters} teams` },
          { src: '/league/{id}/rosters', what: 'Rosters', n: data.rosters.length },
          { src: '/league/{id}/matchups/{w}', what: 'Weekly matchups', n: `${matchupWeeks} wks` },
        ]),
    { src: '/stats/nfl/regular/{s}/{w}', what: `Weekly stats (${data.valueSeason})`, n: `${data.valueWeeks.length} wks` },
    { src: '/projections/nfl/regular/{s}/{w}', what: 'Weekly projections', n: `${data.rawHorizon.length} wks` },
    { src: '/stats/nfl/regular/{s}', what: 'Season games played (history)', n: `${Object.keys(data.availability).length} players` },
    { src: '/schedule/nfl/regular/{s}', what: 'NFL schedule', n: `${Math.round(scheduleGames)} games` },
    { src: '/players/nfl/trending/add', what: 'Trending adds', n: data.trending.length },
    { src: espn ? 'espn:view=mTransactions2' : '/league/{id}/transactions/{w}', what: `Transactions${data.history ? ` (+${data.history.season})` : ''}`, n: data.transactions.length + (data.history?.transactions.length ?? 0) },
    { src: '/lines/available?sports[]=nfl', what: `Prop lines${data.market ? ` (wk ${data.market.week})` : ''}`, n: data.market ? `${data.market.props} props · ${data.market.players} players` : 'none open' },
    { src: 'github:dynastyprocess/…/db_fpecr_latest.csv', what: `FantasyPros ECR ${data.consensus?.date ?? ''}`, n: data.consensus ? `${data.consensus.matched} matched` : 'unavailable' },
  ]
  return (
    <div className="ff-stack">
      <StatGrid>
        <Stat label="Week" value={data.state.week ?? '–'} sub={`${data.state.season} ${data.state.season_type}`} />
        <Stat label="Points source" value={<span className="text-15">{data.pointsSource}</span>} hint="Where player value's points come from." />
        <Stat label="Horizon source" value={<span className="text-15">{data.horizonSource}</span>} hint="Where trade pricing's weeks come from." />
        <Stat label="Players modelled" value={Object.keys(analysis.values).length} sub={`${Object.keys(analysis.rosteredBy).length} rostered`} />
      </StatGrid>
      <Panel title="Sources" pad={false} actions={<span className="font-mono text-10.5">{espn ? 'espn · ' : ''}sleeper · github raw</span>}>
        <Table
          rows={rows}
          rowKey={(r) => r.src}
          dense
          columns={[
            { key: 'src', label: 'Endpoint', render: (r) => <code className="font-mono text-11.5 text-ff-text2">{r.src}</code> },
            { key: 'what', label: 'Feeds', hideBelow: 'sm', render: (r) => <span className="text-ff-text">{r.what}</span> },
            { key: 'n', label: 'Rows', align: 'right', render: (r) => r.n },
          ]}
        />
      </Panel>
      <Panel title="Cache">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-12.5 text-ff-muted">
            Cached in this browser (IndexedDB). Clearing refetches everything above.
          </p>
          <Button
            onClick={() => {
              clearFantasyCache()
              reload()
            }}
          >
            Clear cache and reload
          </Button>
        </div>
      </Panel>
    </div>
  )
}

export default ModelView
