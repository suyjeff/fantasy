import React, { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { dealSummary } from '@/engine/deal'
import { myPlayoffs, playoffView } from '@/engine/playoffMode'
import { THEMES, themeById, type Scheme } from '@/shared/lib/themes'
import { useFantasy } from '@/shared/store/fantasy'
import { useAvailability } from '@/shared/hooks/useAvailability'
import { SECTIONS, sectionCode, type SectionKey } from '@/shared/shell/Shell'
import { Swatch, type Density } from '@/shared/ui/ThemePicker'
import { useOpenTrades, useTradeDock } from '@/features/trades/TradeDock'
import { HeadsetIcon, GearIcon, HistoryIcon, TradeIcon, Avatar, PlayerAvatar, cx, fmt, ownerLabel } from '@/shared/ds'
import { useAsgmControl } from '@/features/assistant/AsgmProvider'
import { SETTINGS_TABS, type SettingsTab } from '@/shared/shell/settingsTabs'

// Cmd/Ctrl+K: one box that reaches every section and tab, every player in the
// league's pool, every team, and the settings worth changing in a hurry.
// Results rank by how well the query matches (whole word, word start, inside,
// then letters in order), players then by how much they matter here.

type Item = {
  id: string
  group: 'Go to' | 'Players' | 'Teams' | 'Actions'
  label: string
  /** Extra words that should find it ("odds" finds Power Rank › Playoff odds). */
  keywords?: string
  hint?: ReactNode
  icon?: ReactNode
  /** Tie-break for equally good matches, higher first. */
  weight?: number
  run: () => void
}

const TABS: Partial<Record<SectionKey, [string, string][]>> = {
  slate: [
    ['week', 'Your week'],
    ['matchups', 'Matchups'],
    ['games', 'Games'],
    ['managers', 'Every manager'],
  ],
  trades: [
    ['suggested', 'Suggested trades'],
    ['compare', 'Compare trades'],
    ['targets', 'Trade targets'],
    ['needs', 'League needs'],
    ['injuries', 'Injuries & roles'],
  ],
  me: [
    ['overview', 'Overview'],
    ['lineup', 'Lineup'],
    ['roster', 'Roster'],
  ],
  waivers: [
    ['moves', 'Recommended moves'],
    ['available', 'Free agents'],
    ['stream', 'Streamers'],
  ],
  teams: [
    ['rankings', 'Power Rank'],
    ['standings', 'Standings'],
    ['schedule', 'Schedule'],
  ],
  playoffs: [
    ['race', 'The race'],
    ['whatif', 'What if'],
    ['bracket', 'Bracket'],
    ['season', 'Simulate'],
    ['seeds', 'Every seed'],
    ['history', 'Champions'],
  ],
  startsit: [
    ['players', 'Head to head'],
    ['combos', 'Combos'],
  ],
  players: [
    ['ahead', 'Rest of season'],
    ['todate', 'Season to date'],
  ],
  monke: [
    ['overview', 'Overview'],
    ['system', 'Wiring'],
    ['forecast', 'Forecast'],
    ['backtest', 'Backtest'],
    ['behavior', 'Behaviour'],
    ['data', 'Data'],
  ],
  model: [
    ['value', 'Player value'],
    ['power', 'Composite weights'],
    ['availability', 'Availability'],
    ['engine', 'Trade engine'],
  ],
}

/** The Playoffs page once the bracket is set has only these tabs (views/PlayoffsView's PlayoffsLive). */
const PLAYOFFS_SET: [string, string][] = [
  ['bracket', 'Bracket'],
  ['history', 'Champions'],
]

/** Words that find a page by what used to be its own page, or by what it holds. */
const SECTION_WORDS: Partial<Record<SectionKey, string>> = {
  // Matchups, Power Rank, standings and schedule are tabs with entries of their own, which these would outrank.
  slate: 'nfl this week',
  teams: 'league table',
  playoffs: 'playoff odds race seeds bracket title toilet bowl champion',
  monke: 'monke model engine forecast backtest',
  model: 'tuning settings weights',
  startsit: 'start sit bench who to start lineup decision compare players flex',
}
/** The same for a tab, where its label alone misses a common word for it. */
const TAB_WORDS: Record<string, string> = { 'playoffs/race': 'playoff odds', 'teams/rankings': 'rankings', 'slate/matchups': 'scoreboard' }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** How well `q` matches `text`: 0 for no match, higher is better. */
export const matchScore = (q: string, text: string) => {
  if (!q) return 1
  const t = norm(text)
  const words = t.split(/[^a-z0-9]+/).filter(Boolean)
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (words.some((w) => w.startsWith(q))) return 60
  if (t.includes(q)) return 40
  // Letters in order, and every term of a multi-word query somewhere.
  const terms = q.split(/\s+/).filter(Boolean)
  if (terms.length > 1 && terms.every((x) => t.includes(x))) return 35
  let i = 0
  for (const ch of t) if (ch === q[i]) i++
  return i === q.length ? 10 : 0
}

const RECENT_KEY = 'ff:palette:recent'
const loadRecent = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

const CommandPalette = ({
  open,
  onClose,
  theme,
  scheme,
  onTheme,
  onScheme,
  density,
  onDensity,
  onReload,
  source = 'Sleeper',
  onTour,
  leagues,
  onLeague,
  onSettings,
  onRun,
  reveal,
}: {
  open: boolean
  onClose: () => void
  theme: string | undefined
  scheme: Scheme
  onTheme: (id: string) => void
  onScheme: (s: Scheme) => void
  density: Density
  onDensity: (d: Density) => void
  onReload: () => void
  /** Where the league loads from, for the reload label. */
  source?: string
  onTour: () => void
  leagues: { id: string; name: string }[]
  onLeague: (id: string) => void
  /** Opens the settings dialog, at a category when given. */
  onSettings: (tab?: SettingsTab) => void
  /** Called with a command's id just before it runs. */
  onRun?: (id: string) => void
  /** The latest power-rank reveal, to replay; null before one has dropped. */
  reveal: { week: number; open: () => void } | null
}) => {
  // The analysis before the power weights: the palette reads no power ranking, so a weight slider never rebuilds its
  // player pool or rereads the bracket.
  const { data, core: analysis, models, go, openPlayer, openMatchup } = useFantasy('data', 'core', 'models', 'go', 'openPlayer', 'openMatchup')
  const { status } = useAvailability(data, analysis)
  // Once the bracket is set the Playoffs page drops the race, What if, Simulate and Every seed, so the palette does too.
  const bracketSet = useMemo(() => {
    const phase = playoffView(data, analysis, models).phase
    return phase === 'playoffs' || phase === 'done'
  }, [data, analysis, models])
  const dock = useTradeDock()
  const trades = useOpenTrades()
  const asgm = useAsgmControl()
  const current = themeById(theme)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    setQ('')
    setActive(0)
    setRecent(loadRecent())
    const back = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => input.current?.focus())
    return () => back?.focus?.({ preventScroll: true })
  }, [open])

  // Everything the palette can reach that is not a player; players are searched separately, there are thousands.
  const fixed = useMemo<Item[]>(() => {
    const items: Item[] = []
    for (const s of SECTIONS) {
      const code = sectionCode(s.key)
      items.push({ id: `go:${s.key}`, group: 'Go to', label: s.label, keywords: SECTION_WORDS[s.key], hint: code ? <span className="num max-sm:hidden">{code}</span> : undefined, weight: 3, run: () => go(s.key) })
      for (const [sub, label] of (s.key === 'playoffs' && bracketSet ? PLAYOFFS_SET : TABS[s.key]) ?? [])
        items.push({ id: `go:${s.key}/${sub}`, group: 'Go to', label: `${s.label} › ${label}`, keywords: [label, TAB_WORDS[`${s.key}/${sub}`]].filter(Boolean).join(' '), weight: 2, run: () => go(s.key, sub) })
    }
    // Your playoff game this week, a step from anywhere.
    const pm = bracketSet ? myPlayoffs(data, analysis.myRosterId) : null
    if (pm?.opponent != null && analysis.myRosterId != null)
      items.push({ id: 'po:matchup', group: 'Go to', label: 'Playoffs › Your matchup', keywords: `playoff game opponent ${analysis.teamById[pm.opponent]?.name ?? ''}`, weight: 3, run: () => openMatchup(pm.week, analysis.myRosterId!, pm.opponent!) })
    items.push({ id: 'go:settings', group: 'Go to', label: 'Settings', keywords: 'preferences options theme appearance mode dark light density season horizon account sync data', icon: <GearIcon size={14} />, hint: <span className="num max-sm:hidden">,</span>, weight: 3, run: () => onSettings() })
    const SETTINGS_WORDS: Record<SettingsTab, string> = { account: 'user league season switch tour', appearance: 'theme colour color mode dark light density', forecast: 'horizon playoff weight pricing', data: 'sync reload synced start over reset clear', feedback: 'bug idea report contact message' }
    for (const t of SETTINGS_TABS)
      items.push({ id: `settings:${t.key}`, group: 'Go to', label: `Settings › ${t.label}`, keywords: SETTINGS_WORDS[t.key], weight: 2, run: () => onSettings(t.key) })
    for (const t of analysis.teams)
      items.push({
        id: `team:${t.rosterId}`,
        group: 'Teams',
        label: t.name,
        keywords: t.owner,
        icon: <Avatar src={t.avatar} name={t.name} size={18} />,
        hint: t.rosterId === analysis.myRosterId ? 'you' : t.owner !== t.name ? `@${t.owner}` : undefined,
        weight: t.rosterId === analysis.myRosterId ? 2 : 1,
        run: () => go('teams', String(t.rosterId)),
      })
    for (const th of THEMES.filter((x) => x !== current))
      items.push({
        id: `theme:${th.id}`,
        group: 'Actions',
        label: `Theme: ${th.label}`,
        keywords: `color colour ${th.family}`,
        icon: <Swatch theme={th} />,
        run: () => onTheme(th.id),
      })
    for (const [m, label] of [
      ['system', 'Follow the system'],
      ['light', 'Light mode'],
      ['dark', 'Dark mode'],
    ] as [Scheme, string][])
      // A theme with one mode ignores the setting, so offer it only where it does something.
      if (m !== scheme && current.light && current.dark) items.push({ id: `scheme:${m}`, group: 'Actions', label, keywords: 'theme appearance', run: () => onScheme(m) })
    items.push(
      density === 'compact'
        ? { id: 'density:comfortable', group: 'Actions', label: 'Comfortable density', keywords: 'larger text type size bigger rows spacing', run: () => onDensity('comfortable') }
        : { id: 'density:compact', group: 'Actions', label: 'Compact density', keywords: 'smaller text type size dense rows spacing', run: () => onDensity('compact') },
    )
    // The builder is a panel over any page now, not a Trades tab, so it opens straight from here.
    if (dock)
      items.push({ id: 'build', group: 'Actions', label: 'Build a trade', keywords: 'trade builder deal offer new', icon: <TradeIcon size={14} />, weight: 2, run: () => dock.open() })
    // Each trade already open in the dock, to go straight back to, by the number its bar and the switcher show.
    if (dock && analysis.myRosterId != null)
      [...trades].sort((a, b) => a.label - b.label).forEach((t) =>
        items.push({
          id: `trade:${t.id}`,
          group: 'Actions',
          label: `Open trade ${t.label}: ${dealSummary(t.deal, analysis.myRosterId!, (r) => analysis.teamById[r]?.name ?? `#${r}`)}`,
          keywords: 'trade builder deal minimized',
          icon: <TradeIcon size={14} />,
          weight: 2,
          run: () => dock.openTrade(t.id),
        }),
      )
    if (asgm) {
      items.push({ id: 'asgm', group: 'Actions', label: 'Ask Assistant GM', keywords: 'ai assistant gm chat question help advice', icon: <HeadsetIcon size={14} className="text-ff-accent" />, hint: 'G', weight: 3, run: () => asgm.open() })
      items.push({ id: 'asgm:past', group: 'Actions', label: 'Assistant GM › Past conversations', keywords: 'past conversations history previous chats old questions ai assistant gm', icon: <HistoryIcon size={14} />, weight: 2, run: () => asgm.openPast() })
    }
    if (reveal)
      items.push({ id: 'reveal', group: 'Actions', label: `Replay the week ${reveal.week} power rank`, keywords: 'reveal power rank recap crown weekly', weight: 2, run: reveal.open })
    items.push({ id: 'tour', group: 'Actions', label: 'Replay the tour', keywords: 'help guide onboarding intro walkthrough', run: onTour })
    items.push({ id: 'reload', group: 'Actions', label: `Reload from ${source}`, keywords: 'refresh sync', hint: 'R', run: onReload })
    for (const l of leagues)
      if (l.id !== data.league.league_id) items.push({ id: `league:${l.id}`, group: 'Actions', label: `Switch league: ${l.name}`, keywords: 'league', run: () => onLeague(l.id) })
    return items
  }, [analysis, go, onTheme, onScheme, current, scheme, density, onDensity, onReload, source, onTour, leagues, onLeague, data.league.league_id, dock, trades, onSettings, reveal, asgm, bracketSet, data, openMatchup])

  // Players worth finding: anyone rostered here or with a value or a projection ahead.
  const pool = useMemo(
    () =>
      Object.values(data.players)
        .filter((p) => analysis.rosteredBy[p.id] != null || analysis.market[p.id] != null || (analysis.horizon.perWeek[p.id] ?? 0) > 0)
        .map((p) => ({ p, key: norm(`${p.name} ${p.team ?? ''} ${p.pos}`), weight: Math.max(analysis.market[p.id] ?? 0, 0) + (analysis.rosteredBy[p.id] != null ? 3 : 0) })),
    [data.players, analysis],
  )
  const playerItem = (p: (typeof pool)[number]['p']): Item => ({
    id: `player:${p.id}`,
    group: 'Players',
    label: p.name,
    icon: <PlayerAvatar id={p.id} player={p} size={20} />,
    hint: (
      <span className="font-mono">
        {p.pos} {p.team ?? 'FA'}
        <span className="hidden sm:inline">
          {' · '}
          {ownerLabel(status(p.id), analysis.teamById)}
          {analysis.horizon.perWeek[p.id] ? ` · ${fmt(analysis.horizon.perWeek[p.id])}/wk` : ''}
        </span>
      </span>
    ),
    run: () => openPlayer(p.id),
  })

  const results = useMemo(() => {
    const query = norm(q.trim())
    if (!query) {
      const byId = new Map(fixed.map((i) => [i.id, i]))
      const recents = recent
        .map((id) => byId.get(id) ?? (id.startsWith('player:') && data.players[id.slice(7)] ? playerItem(data.players[id.slice(7)]) : null))
        .filter((x): x is Item => !!x)
        .map((i) => ({ ...i, group: 'Recent' as Item['group'] }))
      const sections = fixed.filter((i) => i.id.startsWith('go:') && !i.id.includes('/'))
      return [...recents.slice(0, 5), ...sections]
    }
    const scored = fixed.map((i) => ({ i, s: Math.max(matchScore(query, i.label), i.keywords ? matchScore(query, i.keywords) * 0.9 : 0) })).filter((x) => x.s > 0)
    const players = pool
      .map((x) => ({ x, s: matchScore(query, x.key) }))
      .filter((y) => y.s >= 35)
      .sort((a, b) => b.s - a.s || b.x.weight - a.x.weight)
      .slice(0, 8)
      .map((y) => ({ i: playerItem(y.x.p), s: y.s }))
    const order: Item['group'][] = ['Go to', 'Players', 'Teams', 'Actions']
    const found = [...scored, ...players]
      .sort((a, b) => order.indexOf(a.i.group) - order.indexOf(b.i.group) || b.s - a.s || (b.i.weight ?? 0) - (a.i.weight ?? 0))
      .reduce<Item[]>((out, { i }) => {
        // At most 8 a group, so one kind of result never buries the rest.
        if (out.filter((o) => o.group === i.group).length < 8) out.push(i)
        return out
      }, [])
    // Something that reads like a question can go straight to Assistant GM: first when it ends in "?", else last.
    const asked = q.trim()
    if (asgm && asked.length >= 6 && (asked.includes(' ') || asked.endsWith('?'))) {
      const ask: Item = { id: 'asgm:ask', group: 'Actions', label: `Ask Assistant GM: “${asked}”`, icon: <HeadsetIcon size={14} className="text-ff-accent" />, run: () => asgm.open({ prompt: asked, send: true }) }
      return asked.endsWith('?') ? [ask, ...found] : [...found, ask]
    }
    return found
  }, [q, fixed, pool, recent, status, asgm]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null

  const run = (item: Item | undefined) => {
    if (!item) return
    const id = item.id
    if (id !== 'asgm:ask') try {
      const next = [id, ...loadRecent().filter((x) => x !== id)].slice(0, 8)
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      // Recents simply do not persist in a private window.
    }
    onClose()
    onRun?.(id)
    item.run()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) {
      e.preventDefault()
      setActive((a) => Math.min(results.length - 1, a + 1))
    } else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(results[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (e.key === 'Tab') e.preventDefault()
  }

  return (
    <div className="fixed inset-0 z-60 flex items-start justify-center px-2 pt-[max(12px,10vh)] sm:px-4" role="presentation">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative flex max-h-[min(560px,80dvh)] w-full max-w-[620px] flex-col border border-ff-line2 bg-ff-panel shadow-[0_24px_64px_rgba(0,0,0,0.35)]"
        onKeyDown={onKey}
      >
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-ff-line px-3.5">
          <span aria-hidden className="font-mono text-14 text-ff-accent">
            ›
          </span>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jump to a page, player, team or setting"
            aria-label="Jump to a page, player, team or setting"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            enterKeyHint="go"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-14 text-ff-text placeholder:text-ff-muted focus:outline-hidden"
          />
          <kbd className="hidden border border-ff-line px-1.5 py-0.5 font-mono text-10 text-ff-muted sm:inline">esc</kbd>
        </div>
        <div ref={list} id={listId} role="listbox" aria-label="Results" className="ff-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
          {results.length === 0 && <div className="px-4 py-8 text-center text-13 text-ff-muted">Nothing matches &ldquo;{q}&rdquo;. Try a surname, a team or a page.</div>}
          {results.map((item, i) => {
            const heading = item.group !== results[i - 1]?.group ? item.group : null
            return (
              <React.Fragment key={item.id}>
                {heading && (
                  <div role="presentation" className="ff-label px-3.5 pb-1 pt-2.5">
                    {heading}
                  </div>
                )}
                <div
                  id={`${listId}-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={i === active}
                  onPointerMove={() => i !== active && setActive(i)}
                  onClick={() => run(item)}
                  className={cx('mx-1.5 flex h-9 cursor-pointer items-center gap-2.5 px-2 text-13', i === active ? 'bg-ff-raised text-ff-text' : 'text-ff-text2')}
                >
                  <span className="flex w-5 shrink-0 justify-center">{item.icon ?? <span className="size-1.5 bg-ff-line2" />}</span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="min-w-0 max-w-3/5 truncate text-11 text-ff-muted">{item.hint}</span>}
                  {i === active && (
                    <span aria-hidden className="shrink-0 font-mono text-11 text-ff-accent">
                      ↵
                    </span>
                  )}
                </div>
              </React.Fragment>
            )
          })}
        </div>
        {/* The keys, for a keyboard; a phone has none of them. */}
        <div className="hidden h-8 shrink-0 items-center gap-4 border-t border-ff-line px-3.5 font-mono text-10.5 text-ff-muted sm:flex">
          <span>↑↓ move</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
      </div>
    </div>
  )
}

export default CommandPalette
