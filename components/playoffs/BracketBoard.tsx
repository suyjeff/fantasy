// The bracket, drawn: a column a round with the games joined by hairline connectors on wide screens, the rounds one
// under another on phones. Each game shows both sides (seed, team), the score as it stands or the projection, and
// each side's chance; an undecided side shows where it comes from and who it most likely is. A game opens its sheet.

import React, { useLayoutEffect, useMemo, useState } from 'react'
import { onPath, type BGame, type Bracket, type BracketOdds, type Side } from '../../lib/bracket'
import { useFantasy } from '../FantasyContext'
import { Crown } from '../RevealBanner'
import { Avatar, Pts, ScoreState, Segmented, cx, fmt, odds, useMedia } from '../ui'
import type { BracketLayout } from '../../lib/bracketView'
import type { LiveNow } from '../usePlayoffs'
import { StickyScroll, type ColumnEnter } from '../StickyScroll'

/** Main games in the order they meet: depth-first from the title game, so each round lines up with the next. */
export const boardOrder = (b: Bracket) => {
  const byId = new Map(b.rounds.flatMap((r) => r.games).map((g) => [g.id, g]))
  const seen: number[] = []
  const walk = (g: BGame | undefined) => {
    if (!g || seen.includes(g.id)) return
    for (const s of [g.a, g.b]) if (s.from?.take === 'w') walk(byId.get(s.from.game))
    seen.push(g.id)
  }
  const last = b.rounds[b.rounds.length - 1]
  walk(last?.games.find((g) => g.place === 1) ?? last?.games.find((g) => g.place == null))
  // Anything the walk missed (an odd layout) keeps the league's order after it.
  const rank = (g: BGame) => {
    const i = seen.indexOf(g.id)
    return i < 0 ? 1000 + g.id : i
  }
  const main = (r: number) => b.rounds[r].games.filter((g) => g.place == null || g.place === 1).sort((x, y) => rank(x) - rank(y))
  return { main, extra: b.rounds.flatMap((r) => r.games.filter((g) => g.place != null && g.place !== 1)) }
}

const nth = (p: number) => `${p}${p % 100 >= 11 && p % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][p % 10] ?? 'th')}`
/**
 * What a placement game is for, the better of its two places: third and fifth in the title bracket; in a consolation
 * bowl, counted on from the last playoff seed; in a toilet bowl, counted up from last.
 */
export const placeName = (b: Bracket, place: number) => {
  const seeds = Object.values(b.seeds)
  if (b.kind === 'winners') return `${nth(place)} place`
  if (!b.toilet) return `${nth(Math.min(...seeds) - 1 + place)} place`
  return place === 1 ? 'Last place' : `${nth(Math.max(...seeds) - place)} place`
}

type Ctx = {
  b: Bracket
  o: BracketOdds | null
  me: number | null
  live: Record<number, LiveNow>
  /** The bracket as it stands, before the playoffs: projections read "if it ended today". */
  sketch: boolean
  onOpen?: (g: BGame) => void
  compact?: boolean
}

const sourceText = (b: Bracket, s: Side) => {
  if (!s.from) return 'To be decided'
  const g = b.rounds.flatMap((r) => r.games).find((x) => x.id === s.from!.game)
  const seeds = g ? [g.a.seed, g.b.seed].filter((x) => x != null) : []
  const who = seeds.length === 2 ? `#${seeds[0]}–#${seeds[1]}` : 'game ' + s.from.game
  return `${who} ${s.from.take === 'w' ? (b.toilet ? 'loser' : 'winner') : b.toilet ? 'winner' : 'loser'}`
}

/** One side of a game: seed, avatar, name, its chance, its points. */
const SideRow = ({ g, s, which, c }: { g: BGame; s: Side; which: 'a' | 'b'; c: Ctx }) => {
  const { analysis } = useFantasy()
  const t = s.team != null ? analysis.teamById[s.team] : null
  const go = g.winner != null && g.winner === s.team
  const gone = g.winner != null && g.winner !== s.team
  const mine = s.team != null && s.team === c.me
  const odd = c.o?.games[g.id]
  const p = odd?.pA == null ? null : which === 'a' ? odd.pA : 1 - odd.pA
  const pts = which === 'a' ? (g.state === 'final' || g.state === 'live' ? g.pa : odd?.muA) : g.state === 'final' || g.state === 'live' ? g.pb : odd?.muB
  const live = s.team != null ? c.live[s.team] : undefined
  const kind = g.state === 'final' ? 'final' : g.state === 'live' ? (live && live.left === 0 && !live.sd ? 'banked' : 'live') : 'proj'
  const likely = !t && odd?.likely ? (which === 'a' ? odd.likely.a : odd.likely.b) : null
  const L = likely != null ? analysis.teamById[likely] : null
  return (
    <div
      data-side={which}
      className={cx(
        'flex h-8 items-center gap-1.5 pl-1.5 pr-2 text-[12.5px]',
        mine && 'shadow-[inset_2px_0_0_rgb(var(--ff-accent))]',
        gone && 'text-ff-muted',
      )}
    >
      <span className="num w-5 shrink-0 text-right text-[10px] text-ff-muted">{s.seed ?? ''}</span>
      {t ? (
        <>
          <span className={cx(gone && 'opacity-55 grayscale-[0.6]')}>
            <Avatar src={t.avatar} name={t.name} size={18} />
          </span>
          <span className={cx('min-w-0 flex-1 truncate', go ? 'font-medium text-ff-text' : gone ? '' : 'text-ff-text', mine && !gone && 'text-ff-accent')}>{t.name}</span>
        </>
      ) : L ? (
        <>
          <span className="opacity-60">
            <Avatar src={L.avatar} name={L.name} size={18} />
          </span>
          <span className="min-w-0 flex-1 truncate text-ff-text2" title={sourceText(c.b, s)}>
            {L.name}
          </span>
        </>
      ) : (
        <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-ff-muted">{sourceText(c.b, s)}</span>
      )}
      {t && p != null && g.state !== 'final' && <span className={cx('num w-8 shrink-0 text-right text-[10.5px]', p >= 0.5 ? 'text-ff-text2' : 'text-ff-muted')}>{odds(p)}</span>}
      {!t && likely != null && odd?.likely && (
        <span className="num w-8 shrink-0 text-right text-[10.5px] text-ff-muted" title={onPath(g) ? 'Chance this team gets here' : 'How often it is this pairing'}>
          {odds(onPath(g) ? (c.o?.reach[likely]?.[g.round] ?? odd.likely.share) : odd.likely.share)}
        </span>
      )}
      {t && pts != null && (
        <span className={cx('w-11 shrink-0 text-right text-[12px]', go && 'font-medium')}>
          <Pts value={pts} kind={kind} quiet className={cx(gone && '!text-ff-muted')} />
        </span>
      )}
    </div>
  )
}

/** A game's foot: when it is played and how it stands. */
const GameFoot = ({ g, c }: { g: BGame; c: Ctx }) => {
  const label = g.place != null && g.place !== 1 ? placeName(c.b, g.place) : null
  return (
    <div className="flex h-5 items-center gap-1.5 border-t border-ff-line/60 px-2 font-mono text-[9.5px] uppercase tracking-[0.05em] text-ff-muted">
      <span className="min-w-0 flex-1 truncate">
        {label ? `${label} · ` : ''}
        {g.weeks.length ? `wk ${g.weeks.join('–')}` : ''}
      </span>
      {g.state === 'final' ? (
        <ScoreState kind="final" />
      ) : g.state === 'live' ? (
        <ScoreState kind="live" />
      ) : null}
    </div>
  )
}

const GameCard = ({ g, c }: { g: BGame; c: Ctx }) => {
  const { analysis } = useFantasy()
  const name = (t: number | null) => (t != null ? (analysis.teamById[t]?.name ?? '?') : 'to be decided')
  const mine = c.me != null && (g.a.team === c.me || g.b.team === c.me)
  // The name stands in for the card's contents, so it carries what they show of the state: a live score, or who won.
  const label = `${name(g.a.team)} vs ${name(g.b.team)}${g.state === 'final' ? `, ${name(g.winner)} ${c.b.toilet ? 'goes on' : 'won'}` : g.state === 'live' ? `, live, ${fmt(g.pa)} to ${fmt(g.pb)}` : ''}`
  const body = (
    <>
      <SideRow g={g} s={g.a} which="a" c={c} />
      <div className="mx-1.5 h-px bg-ff-line/60" />
      <SideRow g={g} s={g.b} which="b" c={c} />
      {/* The foot says what the round's heading does not: a placement game's place, or a game on or over. */}
      {!c.compact && (g.state === 'final' || g.state === 'live' || (g.place != null && g.place !== 1)) && <GameFoot g={g} c={c} />}
    </>
  )
  const cls = cx(
    'ff-bk-game relative block w-full border bg-ff-panel text-left',
    mine ? 'border-ff-accent/60' : 'border-ff-line',
    g.state === 'live' && 'is-live',
  )
  return c.onOpen && (g.a.team != null || g.b.team != null) ? (
    <button type="button" data-game={g.id} onClick={() => c.onOpen!(g)} aria-label={label} className={cx(cls, 'transition-colors hover:border-ff-line2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ff-accent')}>
      {body}
    </button>
  ) : (
    <div data-game={g.id} className={cls}>
      {body}
    </div>
  )
}

/** A team into the next round without playing this one: its row as a game's, and "bye" where the chance would be. */
const ByeCard = ({ s, into, c }: { s: Side; into: string; c: Ctx }) => {
  const { analysis } = useFantasy()
  const t = s.team != null ? analysis.teamById[s.team] : null
  const mine = s.team != null && s.team === c.me
  return (
    <div data-bye={into} className="ff-bk-game relative block w-full border border-dashed border-ff-line2 bg-ff-panel">
      <div data-side="a" className={cx('flex h-8 items-center gap-1.5 pl-1.5 pr-2 text-[12.5px]', mine && 'shadow-[inset_2px_0_0_rgb(var(--ff-accent))]')}>
        <span className="num w-5 shrink-0 text-right text-[10px] text-ff-muted">{s.seed ?? ''}</span>
        {t ? (
          <>
            <Avatar src={t.avatar} name={t.name} size={18} />
            <span className={cx('min-w-0 flex-1 truncate', mine ? 'text-ff-accent' : 'text-ff-text')}>{t.name}</span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-ff-muted">Seed {s.seed}</span>
        )}
        <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.05em] text-ff-muted">bye</span>
      </div>
    </div>
  )
}

/** A column of the mapped bracket's first round: its games, and where a later game has a side that skipped it, that
 *  side's bye, in the order the next round meets them, so each feeds the game beside it. */
type Col0 = { kind: 'game'; g: BGame } | { kind: 'bye'; s: Side; into: string }
export const firstColumn = (b: Bracket, main: (r: number) => BGame[]): Col0[] => {
  const first = main(0)
  if (b.rounds.length < 2) return first.map((g) => ({ kind: 'game', g }))
  const used = new Set<number>()
  const out: Col0[] = []
  for (const g of main(1))
    for (const which of ['a', 'b'] as const) {
      const s = g[which]
      if (s.from?.take === 'w') {
        const src = first.find((x) => x.id === s.from!.game)
        if (src && !used.has(src.id)) {
          used.add(src.id)
          out.push({ kind: 'game', g: src })
        }
      } else if (!s.from && (s.team != null || s.seed != null)) out.push({ kind: 'bye', s, into: `${g.id}${which}` })
    }
  for (const g of first) if (!used.has(g.id)) out.push({ kind: 'game', g })
  return out
}

/** Who wins it: the champion once crowned, the favourites before. */
const ChampionSlot = ({ c }: { c: Ctx }) => {
  const { analysis } = useFantasy()
  const { b, o } = c
  const champ = b.champion != null ? analysis.teamById[b.champion] : null
  const favs = o
    ? Object.entries(o.title)
        .map(([t, p]) => ({ t: Number(t), p }))
        .filter((x) => x.p > 0)
        .sort((x, y) => y.p - x.p)
        .slice(0, 3)
    : []
  if (b.kind === 'losers')
    return champ ? (
      <div className="border border-ff-line bg-ff-panel px-2.5 py-2">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ff-muted">{b.toilet ? 'Last place' : 'Consolation'}</div>
        <div className="mt-1 flex items-center gap-1.5 text-[13px] font-medium">
          <Avatar src={champ.avatar} name={champ.name} size={18} />
          <span className="min-w-0 truncate">{champ.name}</span>
        </div>
      </div>
    ) : null
  return (
    <div data-champ className={cx('ff-bk-champ relative border px-2.5 pb-2 pt-2', champ ? 'is-crowned' : 'border-ff-line bg-ff-panel')}>
      <div className="flex items-center gap-2">
        <Crown size={20} outline={!champ} />
        <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ff-text2">Champion</span>
      </div>
      {champ ? (
        <div className="mt-1.5 flex items-center gap-2 text-[14px] font-medium">
          <Avatar src={champ.avatar} name={champ.name} size={22} />
          <span className={cx('min-w-0 truncate', b.champion === c.me && 'text-ff-accent')}>{champ.name}</span>
        </div>
      ) : (
        <ol className="mt-1.5 space-y-1">
          {favs.map(({ t, p }) => (
            <li key={t} className="flex items-center gap-1.5 text-[12px]">
              <Avatar src={analysis.teamById[t]?.avatar ?? null} name={analysis.teamById[t]?.name ?? '?'} size={16} />
              <span className={cx('min-w-0 flex-1 truncate', t === c.me ? 'text-ff-accent' : 'text-ff-text2')}>{analysis.teamById[t]?.name}</span>
              <span className="num text-[11px] text-ff-text">{odds(p)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/**
 * Hairline elbows from each game to the one its winner goes to, measured off the drawn cards: out of the middle of a
 * game (between its two sides), into the row of the side it fills; the title game runs on into the champion.
 */
const Connectors = ({ root, b, deps }: { root: HTMLDivElement | null; b: Bracket; deps: unknown }) => {
  const [paths, setPaths] = useState<{ d: string; on: boolean }[]>([])
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = root
    if (!el) return
    const draw = () => {
      const base = el.getBoundingClientRect()
      const card = (id: number) => el.querySelector<HTMLElement>(`[data-game="${id}"]`)
      const mid = (r: DOMRect) => r.top + r.height / 2
      /** Where a line leaves a game: its right edge, level with the hairline between its two sides. */
      const exit = (c: HTMLElement) => {
        const r = c.getBoundingClientRect()
        const a = c.querySelector('[data-side="a"]')?.getBoundingClientRect()
        const z = c.querySelector('[data-side="b"]')?.getBoundingClientRect()
        return { x: r.right - base.left, y: (a && z ? (a.bottom + z.top) / 2 : mid(r)) - base.top }
      }
      const px = (v: number) => Math.round(v) + 0.5
      const elbow = (x1: number, y1: number, x2: number, y2: number) => {
        const mx = px((x1 + x2) / 2)
        return `M${px(x1)} ${px(y1)}H${mx}V${px(y2)}H${px(x2) - 1}`
      }
      const all = b.rounds.flatMap((x) => x.games)
      const out: { d: string; on: boolean }[] = []
      for (const g of all) {
        if (g.place != null && g.place !== 1) continue
        const to = card(g.id)
        if (!to) continue
        for (const s of [g.a, g.b]) {
          const which = s === g.a ? 'a' : 'b'
          // A side that skipped the round before: from its bye card, where the mapped bracket draws one.
          const bye = !s.from ? el.querySelector<HTMLElement>(`[data-bye="${g.id}${which}"]`) : null
          if (bye) {
            const row = to.querySelector(`[data-side="${which}"]`)?.getBoundingClientRect() ?? to.getBoundingClientRect()
            const e = exit(bye)
            out.push({ d: elbow(e.x, e.y, to.getBoundingClientRect().left - base.left, mid(row) - base.top), on: false })
            continue
          }
          if (s.from?.take !== 'w') continue
          const from = card(s.from.game)
          if (!from) continue
          const row = to.querySelector(`[data-side="${s === g.a ? 'a' : 'b'}"]`)?.getBoundingClientRect() ?? to.getBoundingClientRect()
          const e = exit(from)
          const src = all.find((x) => x.id === s.from!.game)
          out.push({ d: elbow(e.x, e.y, to.getBoundingClientRect().left - base.left, mid(row) - base.top), on: src?.winner != null && src.winner === s.team })
        }
      }
      const last = b.rounds[b.rounds.length - 1]?.games.find((g) => g.place === 1 || g.place == null)
      const fin = last && card(last.id)
      const champ = el.querySelector<HTMLElement>('[data-champ]')
      if (fin && champ) {
        const e = exit(fin)
        const r = champ.getBoundingClientRect()
        out.push({ d: elbow(e.x, e.y, r.left - base.left, Math.min(Math.max(e.y, r.top - base.top + 12), r.bottom - base.top - 12)), on: last.winner != null })
      }
      setPaths(out)
      setBox({ w: el.scrollWidth, h: el.scrollHeight })
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    return () => ro.disconnect()
  }, [root, b, deps])
  return (
    <svg aria-hidden className="pointer-events-none absolute left-0 top-0" width={box.w} height={box.h}>
      {paths.map((p, i) => (
        <path key={i} d={p.d} fill="none" strokeWidth={1} shapeRendering="crispEdges" className={p.on ? 'stroke-ff-text2' : 'stroke-ff-line2'} />
      ))}
    </svg>
  )
}

/** A round's column in the mapped bracket, its gap included: the width the board needs to show it as columns
 *  (auto-fit) and the least it draws them at when asked to on a narrower screen (it then scrolls in its own box). */
const COL_W = { full: 244, compact: 240 } as const

/**
 * The whole bracket, as a `list` (each round under the last, its games side by side from sm) or a `map` (rounds as
 * columns with connectors, byes in round one, the champion at the end, placement games beneath). `layout` picks one;
 * unset, it is the map where the board's own width fits COL_W a column, the list where it does not. `onLayout` shows
 * the switch, with `note` beside it.
 */
export const BracketBoard = ({
  b,
  o,
  live = {},
  sketch = false,
  onOpen,
  compact,
  current,
  layout,
  onLayout,
  note,
}: {
  b: Bracket
  o: BracketOdds | null
  live?: Record<number, LiveNow>
  sketch?: boolean
  onOpen?: (g: BGame) => void
  /** A smaller board, without game feet: the preview. */
  compact?: boolean
  /** The round being played, marked in its heading. */
  current?: number
  /** `list`: the rounds one under another; `map`: rounds as columns with connectors, scrolling sideways in its own box
   *  where the page is narrower. Unset: whichever fits the board's width. */
  layout?: BracketLayout | null
  /** Shows the List / Bracket switch over the board, with `note` beside it. */
  onLayout?: (l: BracketLayout) => void
  /** A line over the board: who is in it ("Top 6 qualify"). */
  note?: React.ReactNode
}) => {
  const { analysis } = useFantasy()
  // Rounds as columns need the room for them (COL_W a column, gaps included); short of it, the rounds stack, as on a
  // phone. Measured off the board's own box, not the window: a docked Assistant GM takes 400px from the page.
  const cols = b.rounds.length + (compact ? 0 : 1)
  // Before the board is measured: the window less the page's chrome, near enough.
  const guess = useMedia(compact ? '(max-width: 1023px)' : '(max-width: 1279px)')
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!box) return
    setWidth(box.clientWidth)
    const ro = new ResizeObserver(() => setWidth(box.clientWidth))
    ro.observe(box)
    return () => ro.disconnect()
  }, [box])
  const colW = COL_W[compact ? 'compact' : 'full']
  const fits = !(width == null ? guess : width < cols * colW)
  const shown: BracketLayout = layout ?? (fits ? 'map' : 'list')
  // Held in state, not a ref: the connectors measure it in a layout effect, which runs before a parent's ref is set.
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const { main, extra } = useMemo(() => boardOrder(b), [b])
  const col0 = useMemo(() => firstColumn(b, main), [b, main])
  const c: Ctx = { b, o, me: analysis.myRosterId, live, sketch, onOpen, compact }
  const head = (r: number) => (
    <div className="flex h-6 items-baseline justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.06em] text-ff-muted">
      <span className={cx(r === current ? 'text-ff-text' : '')}>{b.rounds[r].name}</span>
      {b.rounds[r].weeks.length > 0 && <span className="num normal-case">wk {b.rounds[r].weeks.join('–')}</span>}
    </div>
  )
  const bar = (note || onLayout) && (
    <div className="mb-2 flex min-h-7 items-center justify-between gap-3">
      <span className="min-w-0 truncate font-mono text-[10.5px] text-ff-muted">{note}</span>
      {onLayout && (
        <Segmented<BracketLayout>
          size="sm"
          label="Bracket view"
          value={shown}
          onChange={onLayout}
          options={[
            { key: 'list', label: 'List', title: 'Each round under the last' },
            { key: 'map', label: 'Bracket', title: 'Rounds as columns, joined to the game each winner plays next' },
          ]}
        />
      )}
    </div>
  )
  let body: React.ReactNode
  if (shown === 'list') {
    // From 640px a round's games sit side by side, and the champion beside the title game.
    const pair = 'grid gap-2 sm:grid-cols-2 sm:gap-x-3'
    const lastRound = b.rounds.length - 1
    const champBeside = !compact && main(lastRound).length === 1
    body = (
      <div className="grid gap-4">
        {b.rounds.map((r) => (
          <section key={r.index} aria-label={r.name}>
            {head(r.index)}
            <div className={cx(pair, 'sm:items-start')}>
              {main(r.index).map((g) => (
                <GameCard key={g.id} g={g} c={c} />
              ))}
              {champBeside && r.index === lastRound && <ChampionSlot c={c} />}
            </div>
          </section>
        ))}
        {!compact && !champBeside && <ChampionSlot c={c} />}
        {!compact && extra.length > 0 && (
          <section aria-label="Placement games" className="border-t border-dashed border-ff-line2 pt-4">
            <div className={pair}>
              {extra.map((g) => (
                <GameCard key={g.id} g={g} c={c} />
              ))}
            </div>
          </section>
        )}
      </div>
    )
  } else {
    // Each column at least a card's width: on a phone the board is wider than the screen and scrolls in its own box.
    body = (
      <div className="ff-scroll ff-scroll-x -mx-1 overflow-x-auto px-1 pb-1">
        <div ref={setRoot} className="relative" style={{ minWidth: cols * colW }}>
          <Connectors root={root} b={b} deps={`${shown}${compact}${o ? 1 : 0}${col0.length}`} />
          <div className="relative grid gap-x-6" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {b.rounds.map((r) => (
              <div key={r.index}>{head(r.index)}</div>
            ))}
            {!compact && <div>{b.kind === 'winners' ? <div className="h-6" /> : null}</div>}
            {b.rounds.map((r) => (
              <div key={r.index} className="flex flex-col justify-around gap-3 py-1">
                {r.index === 0
                  ? col0.map((x) => (x.kind === 'game' ? <GameCard key={x.g.id} g={x.g} c={c} /> : <ByeCard key={`bye${x.into}`} s={x.s} into={x.into} c={c} />))
                  : main(r.index).map((g) => <GameCard key={g.id} g={g} c={c} />)}
              </div>
            ))}
            {!compact && (
              <div className="flex flex-col justify-center py-1">
                <ChampionSlot c={c} />
              </div>
            )}
          </div>
          {!compact && extra.length > 0 && (
            <div aria-label="Placement games" role="group" className="relative mt-4 grid gap-x-6 border-t border-dashed border-ff-line2 pt-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
              {extra.map((g) => (
                <div key={g.id} style={{ gridColumn: `${g.round + 1} / span 1` }}>
                  <GameCard g={g} c={c} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }
  return (
    <div ref={setBox} className="min-w-0">
      {bar}
      {body}
    </div>
  )
}

export type OddsCol = { key: string; label: string; title?: string; get: (t: number) => { p: number | null; settled?: 'in' | 'out' | null; text?: string } }

/** Everyone's odds to get through each round and win it all, a row a team, tinted by the odds like the seed tables. */
export const OddsTable = ({ rows, cols, seeds, onTeam, onColumnEnter }: { rows: number[]; cols: OddsCol[]; seeds: Record<number, number>; onTeam?: (t: number) => void; onColumnEnter?: (e: ColumnEnter) => void }) => {
  const { analysis } = useFantasy()
  const me = analysis.myRosterId
  return (
    <StickyScroll onColumnEnter={onColumnEnter}>
      <table className="w-full border-separate border-spacing-0 text-[12px]">
        <thead>
          <tr className="ff-label">
            <th className="ff-stick sticky left-0 z-10 h-7 border-b border-ff-line bg-ff-panel pl-3 pr-2 text-left font-normal">
              <span className="ff-stick-name">team</span>
            </th>
            {cols.map((c, i) => (
              <th key={c.key} data-col={c.key} title={c.title} className={cx('h-7 whitespace-nowrap border-b border-ff-line px-1 text-right font-normal', i === cols.length - 1 && 'pr-3')}>
                {/* Inset as the figures below are inside their tint, so each label ends where its numbers do. */}
                <span className="px-1.5">{c.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const team = analysis.teamById[t]
            const out = cols.every((c) => c.get(t).settled === 'out' || c.get(t).p === 0)
            const who = (
              <>
                <Avatar src={team?.avatar ?? null} name={team?.name ?? '?'} size={16} />
                <span className={cx('min-w-0 truncate', t === me ? 'text-ff-accent' : 'text-ff-text')}>{team?.name}</span>
              </>
            )
            return (
              <tr key={t} className={cx(out && '[&_td]:text-ff-muted')}>
                <td className={cx('ff-stick sticky left-0 z-[1] h-8 border-b border-ff-line/60 bg-ff-panel pl-3 pr-2', t === me && 'shadow-[inset_2px_0_0_rgb(var(--ff-accent))]')}>
                  <span className="ff-stick-name">
                  <span className="flex max-w-[200px] items-center gap-1.5">
                    <span className="num w-4 shrink-0 text-right text-[10px] text-ff-muted">{seeds[t] ?? ''}</span>
                    {onTeam ? (
                      <button type="button" onClick={() => onTeam(t)} className={cx('flex min-w-0 items-center gap-1.5 hover:underline', out && 'opacity-60')}>
                        {who}
                      </button>
                    ) : (
                      <span className={cx('flex min-w-0 items-center gap-1.5', out && 'opacity-60')}>{who}</span>
                    )}
                  </span>
                  </span>
                </td>
                {cols.map((c, i) => {
                  const v = c.get(t)
                  return (
                    <td key={c.key} className={cx('h-8 border-b border-ff-line/60 px-1 text-right', i === cols.length - 1 && 'pr-3')}>
                      <span className={cx('num inline-block min-w-[44px] px-1.5 py-0.5 text-right', i === cols.length - 1 && 'font-medium')} style={{ background: v.p != null && !v.text ? heat(v.p) : undefined }}>
                        {v.text ? <span className="font-mono text-[10px] text-ff-muted">{v.text}</span> : v.p == null ? '–' : odds(v.p, v.settled)}
                      </span>
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </StickyScroll>
  )
}

/** A cell's tint: faint at a few percent, the accent's wash at a certainty; light enough that the number stays ink. */
const heat = (p: number) => (p > 0.004 ? `rgb(var(--ff-accent) / ${Math.min(0.32, 0.04 + p * 0.28).toFixed(3)})` : undefined)

export const fmtPts = (x: number | null | undefined) => fmt(x)
