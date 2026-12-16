import React, { useId, useMemo, useState, type ReactNode } from 'react'
import type { AsgmCard } from '../../lib/assistant'
import { COMPACT_ROWS, oddsWindow } from '../../lib/assistant/cards'
import type { Deal } from '../../lib/deal'
import { useFantasy } from '../FantasyContext'
import PlayerName from '../PlayerName'
import TeamName from '../TeamName'
import { headline, useDealRead } from '../dealRead'
import { useTradeDock } from '../TradeDock'
import { BuildIcon, ChevronIcon } from '../icons'
import { Badge, OddsWord, cx, fmt, fmtSigned, pct } from '../ui'
import { oddsPhrase } from '../../lib/behavior'
import { cardVerdict } from './text'
import { aquaSound } from '../../lib/sound'

// The card an answer shows (lib/assistant/cards.ts picks it), drawn with the app's own pieces: player and team names
// that open their sheets, the trade builder's pricing, odds as thin bars. A card is a small table inside a hairline:
// its title, then dense rows with mono figures. Compact by default, the rows that answer the question; "All 12 teams"
// opens the rest in place. A card the question asked for whole (`full`) starts open.

type More = { count: number; noun: string; open: boolean; toggle: () => void; controls: string }

/** The card's frame: a hairline, the title, and the control that shows every row. */
const CardFrame = ({ card, n, fresh, meta, more, children }: { card: AsgmCard; n: number; fresh: boolean; meta?: ReactNode; more?: More | null; children: ReactNode }) => {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cx('asgm-card min-w-0 border border-ff-line', fresh && 'is-fresh')} style={{ '--d': `${Math.min(n, 3) * 40}ms` } as React.CSSProperties}>
      <div className={cx('flex min-h-8 items-center gap-2 border-b border-ff-line/70 pl-2.5', more ? 'pr-1' : 'pr-2.5')}>
        <h3 id={id} className="min-w-0 flex-1 py-1.5 text-[12px] font-semibold leading-snug text-ff-text [overflow-wrap:anywhere]">
          {card.title}
        </h3>
        {meta && <span className="shrink-0 text-[11px] text-ff-muted">{meta}</span>}
        {more && (
          <button
            type="button"
            onClick={more.toggle}
            aria-expanded={more.open}
            aria-controls={more.controls}
            className="ff-hit asgm-press flex h-6 shrink-0 items-center gap-1 px-1.5 text-[11.5px] text-ff-text2 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent [@media(hover:hover)]:hover:bg-[var(--asgm-wash-hover)] [@media(hover:hover)]:hover:text-ff-text"
          >
            All {more.count} {more.noun}
            <ChevronIcon dir="down" size={9} open={more.open} />
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

/** Open or compact: a card asked for whole starts open. */
const useOpen = (card: AsgmCard) => {
  const [open, setOpen] = useState(!!card.full)
  const controls = useId()
  /** The control, when the compact card leaves something out. */
  const more = (count: number, noun: string, hides: boolean): More | null => (hides ? { count, noun, open, toggle: () => setOpen(!open), controls } : null)
  return { open, controls, more }
}

const TONE = { good: 'text-ff-pos', bad: 'text-ff-neg', neutral: 'text-ff-text' } as const
/** A tone is never colour alone: a mark beside the figure, and words for a screen reader. */
const TONE_MARK = { good: '▲', bad: '▼' } as const
const TONE_WORDS = { good: '(favorable)', bad: '(unfavorable)' } as const

/** A figure in a tone, its mark beside it. */
const Toned = ({ value, tone }: { value: ReactNode; tone?: 'good' | 'bad' | 'neutral' }) => (
  <span className={cx('num flex shrink-0 items-baseline justify-end gap-1 text-right text-[12px]', TONE[tone ?? 'neutral'])}>
    {value}
    {tone && tone !== 'neutral' && (
      <>
        <span aria-hidden className="text-[8.5px]">
          {TONE_MARK[tone]}
        </span>
        <span className="sr-only">{TONE_WORDS[tone]}</span>
      </>
    )}
  </span>
)

/** A row of a card's table: hairlines between rows, none around them. */
const ROWS = 'divide-y divide-ff-line/60'
/** The note beside a row's name, under it where the card is narrow (styles/fantasy.css, .asgm-row). */
const ROW = 'asgm-row grid items-center gap-x-3 px-2.5 py-1'

const PlayersCard = ({ card, n, fresh }: { card: Extract<AsgmCard, { kind: 'players' }>; n: number; fresh: boolean }) => {
  const { data } = useFantasy()
  const o = useOpen(card)
  const hidden = card.rows.length > COMPACT_ROWS + 1
  const rows = o.open || !hidden ? card.rows : card.rows.slice(0, COMPACT_ROWS)
  return (
    <CardFrame card={card} n={n} fresh={fresh} more={o.more(card.rows.length, 'players', hidden)}>
      <ul id={o.controls} className={ROWS}>
        {rows.map((r) => (
          <li key={r.id} className={ROW}>
            <PlayerName player={data.players[r.id]} id={r.id} size={20} className="asgm-row-name min-w-0" />
            {r.note ? <span className="asgm-row-note text-[11px] leading-snug text-ff-text2 [overflow-wrap:anywhere]">{r.note}</span> : <span className="asgm-row-note" />}
            {r.value ? <Toned value={r.value} tone={r.tone} /> : <span />}
          </li>
        ))}
      </ul>
    </CardFrame>
  )
}

const LineupCard = ({ card, n, fresh }: { card: Extract<AsgmCard, { kind: 'lineup' }>; n: number; fresh: boolean }) => {
  const { data } = useFantasy()
  const o = useOpen(card)
  const gain = card.total.after - card.total.before
  const hidden = card.changes.length > 2
  const changes = o.open || !hidden ? card.changes : card.changes.slice(0, 2)
  return (
    <CardFrame
      card={card}
      n={n}
      fresh={fresh}
      more={o.more(card.changes.length, 'changes', hidden)}
      meta={
        <span className="num flex items-baseline gap-1.5 text-[11.5px]" title="Projected points, set lineup to best lineup">
          <span className="sr-only">Projected from </span>
          <span className="text-ff-muted line-through decoration-ff-muted/50">{fmt(card.total.before)}</span>
          <span aria-hidden className="text-ff-muted">→</span>
          <span className="sr-only"> to </span>
          <span className="font-medium text-ff-text">{fmt(card.total.after)}</span>
          <span className={cx(gain > 0 ? 'text-ff-pos' : 'text-ff-muted')}>{fmtSigned(gain, 1)}</span>
        </span>
      }
    >
      <ol id={o.controls} className={ROWS}>
        {changes.map((c) => (
          <li key={`${c.out}-${c.in}`} className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-2.5 py-1.5">
            <span className="row-span-2 self-start pt-[3px] font-mono text-[10px] font-semibold text-ff-text2">{c.slot.replace('SUPER_FLEX', 'SF')}</span>
            <span className="flex min-w-0 items-center gap-2">
              <Badge tone="pos" className="w-9 shrink-0 justify-center">
                START
              </Badge>
              <PlayerName player={data.players[c.in]} id={c.in} size={18} className="min-w-0" />
            </span>
            <span className="num row-span-2 self-center text-right text-[12px] font-medium text-ff-pos">{fmtSigned(c.gain, 1)}</span>
            {/* The SIT badge sets it apart; dimming the row would take its text under 4.5:1. */}
            <span className="flex min-w-0 items-center gap-2">
              <Badge tone="neg" className="w-9 shrink-0 justify-center">
                SIT
              </Badge>
              <PlayerName player={data.players[c.out]} id={c.out} size={18} className="min-w-0" />
            </span>
          </li>
        ))}
      </ol>
    </CardFrame>
  )
}

/** A deal as the builder prices it: what each team gets, and what it does to their lineup a week. Always whole. */
const TradeCardView = ({ card, n, fresh, onOpen }: { card: Extract<AsgmCard, { kind: 'trade' }>; n: number; fresh: boolean; onOpen?: (deal: Deal) => void }) => {
  const { data, analysis } = useFantasy()
  const read = useDealRead(card.deal)
  const me = analysis.myRosterId
  const teams = [...card.deal.teams].sort((a, b) => Number(b === me) - Number(a === me))
  const verdict = cardVerdict(card.verdict, card.odds)
  return (
    <CardFrame card={card} n={n} fresh={fresh}>
      {/* The sides' columns keep a hairline between them: that is the deal's structure. */}
      <div className={cx('grid', teams.length > 2 ? 'divide-ff-line/60 max-sm:divide-y sm:grid-cols-3 sm:divide-x' : 'grid-cols-2 divide-x divide-ff-line/60')}>
        {teams.map((t) => {
          const gets = card.deal.moves.filter((m) => m.to === t).map((m) => m.player)
          const faab = card.deal.faab.filter((f) => f.to === t).reduce((a, f) => a + f.dollars, 0) - card.deal.faab.filter((f) => f.from === t).reduce((a, f) => a + f.dollars, 0)
          const v = headline(read?.sides.find((s) => s.rosterId === t))
          return (
            <div key={t} className="flex min-w-0 flex-col px-2.5 py-1.5">
              {/* The team whole (a name is never cut to make room for its figure), then what it gets, then the figure. */}
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-1 text-[12px]">
                <TeamName id={t} size={14} className="min-w-0 font-medium" />
                <span className="text-ff-muted">gets</span>
              </span>
              <ul className="mt-1 flex-1 space-y-1">
                {gets.map((id) => (
                  <li key={id} className="min-w-0">
                    <PlayerName player={data.players[id]} id={id} size={18} />
                  </li>
                ))}
                {faab > 0 && <li className="num text-[12px] text-ff-text2">${faab} FAAB</li>}
                {!gets.length && faab <= 0 && <li className="text-[12px] text-ff-muted">nothing</li>}
              </ul>
              <span className="mt-1 flex items-baseline gap-1" title="Points a week added to their best lineup, rest of season">
                <span className={cx('num text-[12.5px] font-semibold', v == null ? 'text-ff-muted' : v > 0.25 ? 'text-ff-pos' : v < -0.25 ? 'text-ff-neg' : 'text-ff-text')}>{v == null ? '…' : fmtSigned(v, 1)}</span>
                <span className="font-mono text-[10px] text-ff-muted">pts/wk</span>
              </span>
            </div>
          )
        })}
      </div>
      {(verdict.text || verdict.odds != null || onOpen) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-ff-line/60 px-2.5 py-1.5">
          {(verdict.text || verdict.odds != null) && (
            <p className="min-w-0 flex-1 text-[12px] leading-snug text-ff-text2">
              {verdict.text}
              {/* Their answer in the app's words, coloured as on the trade cards; a card saved with a percentage shows its word too. */}
              {verdict.odds != null && (
                <>
                  {verdict.text ? '; ' : ''}
                  <OddsWord index={verdict.odds} label={verdict.text ? oddsPhrase(verdict.odds) : `${oddsPhrase(verdict.odds)[0].toUpperCase()}${oddsPhrase(verdict.odds).slice(1)}`} />
                </>
              )}
            </p>
          )}
          {onOpen && (
            <button type="button" onClick={() => onOpen(card.deal)} {...aquaSound} className="ff-aqua ff-aqua-soft !h-ctl-sm shrink-0">
              <BuildIcon size={12} />
              Open in builder
            </button>
          )}
        </div>
      )}
    </CardFrame>
  )
}

const OddsCard = ({ card, n, fresh }: { card: Extract<AsgmCard, { kind: 'odds' }>; n: number; fresh: boolean }) => {
  const { analysis } = useFantasy()
  const o = useOpen(card)
  const byName = useMemo(() => new Map(analysis.teams.map((t) => [t.name, t.rosterId])), [analysis.teams])
  const me = analysis.myRosterId
  // Cards saved before rows carried their team find it by name.
  const rid = (r: (typeof card.rows)[number]) => r.rosterId ?? byName.get(r.label.replace(/ \(you\)$/, ''))
  const asked = card.focus?.length ? card.focus : me != null ? [me] : []
  const focus = card.rows.flatMap((r, i) => (asked.includes(rid(r) ?? -1) ? [i] : []))
  const shown = oddsWindow(card.rows.length, focus, o.open)
  const hidden = oddsWindow(card.rows.length, focus, false).length < card.rows.length
  const cut = card.cut && card.cut < card.rows.length ? card.cut : null
  // Ranks only for the whole race: a trade's or a what-if's few teams are not places in it.
  const race = card.rows.length === analysis.teams.length
  return (
    <CardFrame card={card} n={n} fresh={fresh} more={o.more(card.rows.length, 'teams', hidden)}>
      <ol id={o.controls} className={cx(ROWS, !race && 'list-none')}>
        {shown.map((i, k) => {
          const r = card.rows[i]
          const team = rid(r)
          const hit = focus.includes(i)
          // The playoff line, over the first team out, where both sides of it show.
          const line = cut != null && i === cut && shown[k - 1] === cut - 1
          const d = r.before != null ? Math.round((r.after - r.before) * 100) : null
          return (
            <li
              key={r.label}
              // The rank in the race, which a compact table's list position is not.
              value={race ? i + 1 : undefined}
              className={cx(
                'asgm-odds grid items-center gap-x-2.5 px-2.5 py-1',
                race ? 'grid-cols-[16px_minmax(0,1fr)_minmax(28px,64px)_auto]' : 'grid-cols-[minmax(0,1fr)_minmax(28px,64px)_auto]',
                hit && 'bg-ff-accent/[0.07] shadow-[inset_2px_0_0_rgb(var(--ff-accent))]',
                line && '!border-dashed !border-t-ff-text2/60',
              )}
            >
              {race && <span className="num text-right text-[10.5px] text-ff-muted">{i + 1}</span>}
              <span className={cx('flex min-w-0 items-center text-[12px] text-ff-text', hit && 'font-semibold')}>
                {team != null ? <TeamName id={team} size={14} /> : r.label}
                {hit && <span className="sr-only"> (asked about)</span>}
              </span>
              <span aria-hidden className="asgm-odds-bar relative h-[3px] bg-ff-line">
                <span className="absolute inset-y-0 left-0 bg-ff-accent" style={{ width: `${Math.max(0, Math.min(1, r.after)) * 100}%` }} />
              </span>
              <span className="flex items-baseline justify-end gap-1.5">
                <span className="num w-9 text-right text-[12px] font-medium text-ff-text">{pct(r.after)}</span>
                {d != null && r.before != null && (
                  <span className={cx('num w-7 text-right text-[10.5px]', d > 0 ? 'text-ff-pos' : d < 0 ? 'text-ff-neg' : 'text-ff-muted')}>
                    {d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0'}
                    <span className="sr-only"> points, from {pct(r.before)}</span>
                  </span>
                )}
                {cut != null && i === cut - 1 && <span className="sr-only">, the last playoff spot</span>}
              </span>
            </li>
          )
        })}
      </ol>
    </CardFrame>
  )
}

const WaiversCard = ({ card, n, fresh }: { card: Extract<AsgmCard, { kind: 'waivers' }>; n: number; fresh: boolean }) => {
  const { data } = useFantasy()
  const o = useOpen(card)
  const hidden = card.rows.length > 2
  const rows = o.open || !hidden ? card.rows : card.rows.slice(0, 2)
  return (
    <CardFrame card={card} n={n} fresh={fresh} more={o.more(card.rows.length, 'claims', hidden)}>
      <ol id={o.controls} className={ROWS} style={{ '--asgm-note-in': '70px' } as React.CSSProperties}>
        {rows.map((r) => (
          <li key={r.add} className={ROW}>
            <div className="asgm-row-name min-w-0 space-y-1 py-0.5">
              <span className="flex min-w-0 items-center gap-2">
                <Badge tone="pos" className="w-9 shrink-0 justify-center">
                  ADD
                </Badge>
                <PlayerName player={data.players[r.add]} id={r.add} size={18} className="min-w-0" />
              </span>
              {r.drop && (
                <span className="flex min-w-0 items-center gap-2">
                  <Badge tone="neg" className="w-9 shrink-0 justify-center">
                    DROP
                  </Badge>
                  <PlayerName player={data.players[r.drop]} id={r.drop} size={18} className="min-w-0" />
                </span>
              )}
            </div>
            {r.note ? <span className="asgm-row-note text-[11px] leading-snug text-ff-text2 [overflow-wrap:anywhere]">{r.note}</span> : <span className="asgm-row-note" />}
            <span className={cx('num text-right text-[13px] font-semibold', r.bid != null ? 'text-ff-text' : 'text-ff-muted')} title="FAAB bid">
              {r.bid != null ? `$${r.bid}` : '–'}
              <span className="sr-only"> bid</span>
            </span>
          </li>
        ))}
      </ol>
    </CardFrame>
  )
}

/** Players side by side on the figures the app reads them by; the better figure in each row is marked. */
const CompareCard = ({ card, n, fresh }: { card: Extract<AsgmCard, { kind: 'compare' }>; n: number; fresh: boolean }) => {
  const { data, analysis } = useFantasy()
  const o = useOpen(card)
  const ids = card.ids.filter((id) => data.players[id]).slice(0, 3)
  const rows: { label: string; title: string; get: (id: string) => number | null; show: (v: number) => string; low?: boolean }[] = [
    { label: 'This week', title: 'Projected points this week', get: (id) => data.projections?.[id] ?? null, show: (v) => fmt(v) },
    { label: 'Proj / wk', title: 'Projected points a week, rest of season', get: (id) => analysis.horizon.perWeek[id] ?? null, show: (v) => fmt(v) },
    { label: 'Value', title: 'Points a week over a waiver pickup', get: (id) => analysis.market[id] ?? null, show: (v) => fmtSigned(v, 1) },
    { label: 'Experts', title: 'Experts’ rank at his position, rest of season', get: (id) => data.consensus?.byId[id]?.posRank ?? null, show: (v) => `#${Math.round(v)}`, low: true },
    { label: 'Plays', title: 'Chance he plays in a given week', get: (id) => data.context[id]?.play ?? null, show: (v) => pct(v) },
  ]
  const all = rows.filter((r) => ids.some((id) => r.get(id) != null))
  const hidden = all.length > COMPACT_ROWS + 1
  const shown = o.open || !hidden ? all : all.slice(0, COMPACT_ROWS)
  const cols = { gridTemplateColumns: `64px repeat(${ids.length}, minmax(0, 1fr))` }
  return (
    <CardFrame card={card} n={n} fresh={fresh} more={o.more(all.length, 'figures', hidden)}>
      {/* A table: its rows keep their hairlines; the columns are told apart by alignment, and the better figure is marked. */}
      <div className="grid px-2.5" style={cols}>
        <span />
        {ids.map((id) => (
          <div key={id} className="min-w-0 py-1.5 pl-2">
            <PlayerName player={data.players[id]} id={id} size={18} className="min-w-0 max-w-full" />
          </div>
        ))}
      </div>
      <dl id={o.controls} className="px-2.5 text-[12px]">
        {shown.map((r) => {
          const vals = ids.map((id) => r.get(id))
          const nums = vals.filter((v): v is number => v != null)
          const best = nums.length > 1 ? (r.low ? Math.min(...nums) : Math.max(...nums)) : null
          const tie = best != null && vals.filter((v) => v === best).length > 1
          return (
            <div key={r.label} className="grid border-t border-ff-line/60" style={cols}>
              <dt className="ff-label flex items-center whitespace-nowrap py-1" title={r.title}>
                {r.label}
              </dt>
              {vals.map((v, i) => {
                const top = v != null && v === best && !tie
                return (
                  <dd key={ids[i]} className={cx('num flex items-center gap-1 py-1 pl-2 text-[12px]', top ? 'font-semibold text-ff-pos' : 'text-ff-text')}>
                    {v == null ? <span className="text-ff-muted">–</span> : r.show(v)}
                    {top && (
                      <>
                        <span aria-hidden className="text-[8.5px]">
                          ▲
                        </span>
                        <span className="sr-only">(better)</span>
                      </>
                    )}
                  </dd>
                )
              })}
            </div>
          )
        })}
      </dl>
    </CardFrame>
  )
}

/** One card, whichever kind. `fresh` cards land; ones restored from an earlier visit are simply there. */
export const AsgmCardView = ({ card, n, fresh }: { card: AsgmCard; n: number; fresh: boolean }) => {
  const dock = useTradeDock()
  const { analysis } = useFantasy()
  const me = analysis.myRosterId
  return card.kind === 'players' ? (
    <PlayersCard card={card} n={n} fresh={fresh} />
  ) : card.kind === 'lineup' ? (
    <LineupCard card={card} n={n} fresh={fresh} />
  ) : card.kind === 'trade' ? (
    <TradeCardView card={card} n={n} fresh={fresh} onOpen={dock && card.deal.teams.includes(me ?? -1) ? (d) => dock.open(d, 'review') : undefined} />
  ) : card.kind === 'odds' ? (
    <OddsCard card={card} n={n} fresh={fresh} />
  ) : card.kind === 'waivers' ? (
    <WaiversCard card={card} n={n} fresh={fresh} />
  ) : (
    <CompareCard card={card} n={n} fresh={fresh} />
  )
}
