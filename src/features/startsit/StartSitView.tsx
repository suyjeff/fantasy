import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { feedback } from '@/shared/lib/feedback'
import { lastName } from '@/shared/lib/names'
import { MAX_PICKS, SET_SIZE, type Strength } from '@/engine/startSit'
import type { PosFilter } from '@/engine/availability'
import type { Usage } from '@/engine/context'
import { pronouns } from '@/shared/lib/pronoun'
import { useFantasy } from '@/shared/store/fantasy'
import { AvailabilityChip, InjuryTag } from '@/shared/ui/AvailabilityChip'
import { useAsgmContext } from '@/features/assistant/AsgmProvider'
import { GmTake } from './GmTake'
import { Outcomes, type OutcomeRow } from './Outcomes'
import { Picker } from './Picker'
import { ReadMark } from './ReadMark'
import { useStartSitPicks, useStartSitRead } from './useStartSit'
import {
  AddIcon,
  TradeIcon,
  Button,
  CLOSE,
  Empty,
  Glyph,
  IconButton,
  PageHeader,
  Panel,
  PlayerAvatar,
  Reasons,
  Swap,
  TabSection,
  Tabs,
  TextButton,
  cx,
  fmt,
  fmtSigned,
  pct,
  signedPct,
  usePhone,
  type PageChange,
  odds,
} from '@/shared/ds'
import type { Mode, PlayerRead, Read, OptionRead } from '@/yours/startSitRead'

// Start or sit: two to four players head to head, or two pairs of players against each other, for this week.

type Target = { mode: Mode; set?: number; index: number; swap?: string } | null

const SLOTS = ['s1', 's2', 's3', 's4'] as const

/** Each player keeps his colour while he is in the comparison, whoever else comes and goes. */
const useStableSlots = (ids: string[]) => {
  const map = useRef(new Map<string, number>())
  const m = map.current
  for (const id of [...m.keys()]) if (!ids.includes(id)) m.delete(id)
  for (const id of ids)
    if (!m.has(id)) {
      const used = new Set(m.values())
      m.set(id, [0, 1, 2, 3].find((i) => !used.has(i)) ?? 0)
    }
  return (id: string) => SLOTS[m.get(id) ?? 0]
}

const STRENGTH: { key: Strength; label: string }[] = [
  { key: 'toss-up', label: 'Toss-up' },
  { key: 'lean', label: 'Lean' },
  { key: 'start', label: 'Start' },
  { key: 'easy', label: 'Easy' },
]

const Dot = ({ slot, className }: { slot: string; className?: string }) => <span aria-hidden className={cx('inline-block size-2 shrink-0 rounded-full', className)} style={{ background: `rgb(var(--ff-${slot}))` }} />

/** A player's week in one line of facts: position, team, game, day. */
const gameLine = (r: PlayerRead) => [r.player.pos, r.player.team ?? 'FA', r.game, r.day && r.game !== 'BYE' ? r.day : null].filter(Boolean).join(' · ')

// ---------- The players ----------

const PlayerCard = ({ r, slot, pick, close, fresh, onRemove, onSwap }: { r: PlayerRead; slot: string; pick: boolean; close: boolean; /** Just added: fades in, as what joins a trade does. Never on the page's first draw. */ fresh: boolean; onRemove: () => void; onSwap: () => void }) => {
  const { openPlayer, analysis } = useFantasy('openPlayer', 'analysis')
  const phone = usePhone()
  const risk = r.outlook.play < 1 && r.scored == null
  return (
    <article className={cx('relative flex min-w-0 flex-col border bg-ff-panel', fresh && 'ff-fade-in', pick ? 'border-ff-accent/60 shadow-[inset_0_2px_0_rgb(var(--ff-accent))]' : 'border-ff-line')}>
      <div className="absolute inset-e-1 top-1">
        <IconButton label={`Remove ${r.player.name}`} size="sm" intent="danger" onClick={onRemove}>
          <Glyph d={CLOSE} size={12} />
        </IconButton>
      </div>
      <div className="flex min-w-0 flex-col gap-2 p-2.5 pe-9 sm:flex-row sm:items-start sm:gap-3 sm:p-3 sm:pe-10">
        <span className="relative w-fit shrink-0">
          <PlayerAvatar id={r.id} player={r.player} size={phone ? 44 : 52} />
          <Dot slot={slot} className="absolute -bottom-0.5 -inset-e-0.5 ring-2 ring-ff-panel" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <TextButton tone="ink" onClick={() => openPlayer(r.id)} className="line-clamp-2 min-w-0 text-start text-13 leading-tight sm:text-14">
              {r.player.name}
            </TextButton>
            {r.player.injury && <InjuryTag status={r.player.injury} />}
          </div>
          <div className="mt-1 font-mono text-10.5 leading-[1.4] text-ff-muted">
            <span className="whitespace-nowrap">
              {r.player.pos} · {r.player.team ?? 'FA'}
            </span>
            {r.game && (
              <>
                {' · '}
                <span className="whitespace-nowrap">{[r.game, r.game !== 'BYE' ? r.day : null].filter(Boolean).join(' ')}</span>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1 px-2.5 pb-2 sm:px-3">
        <AvailabilityChip a={r.own} short teamName={(id) => analysis.teamById[id]?.name} />
        {pick && <span className="bg-ff-accent px-1.5 font-mono text-10 font-semibold uppercase leading-18 text-ff-panel">{close ? 'Lean' : 'Start'}</span>}
      </div>
      <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 border-t border-ff-line px-2.5 py-2 sm:px-3">
        <div className="min-w-0">
          <span className="num text-24 font-medium leading-none tracking-[-0.02em] text-ff-text">{fmt(r.scored ?? r.exp)}</span>
          <span className="ms-1 font-mono text-10.5 text-ff-muted">{r.scored != null ? 'scored' : 'pts'}</span>{' '}
          <ReadMark read={r.read} />
          <div className="num mt-1 truncate font-mono text-10.5 text-ff-muted">
            {r.scored != null ? 'final' : r.outlook.play === 0 ? (r.game === 'BYE' ? 'bye' : 'out') : `${fmt(r.sum.p10, 0)}–${fmt(r.sum.p90, 0)}`}
            {risk && r.outlook.play > 0 && <span className="text-ff-warn"> · {pct(r.outlook.play)} to play</span>}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onSwap} aria-label={`Swap ${r.player.name} for another player`} className="-me-1.5 -mb-1">
          Swap
        </Button>
      </div>
    </article>
  )
}

/** The way to add someone: a dashed slot on the canvas, with the page's one Aqua action. */
const AddSlot = ({ onAdd, label, hint, compact, wide, quiet }: { onAdd: () => void; label: string; hint?: string; compact?: boolean; /** Alone on its row in two columns: the row's width, half the height. */ wide?: boolean; /** Not the next one to fill: an outline, so one Aqua leads. */ quiet?: boolean }) => (
  <div
    data-ss-add=""
    className={cx(
      'flex min-w-0 items-center justify-center gap-x-3 gap-y-2 border border-dashed border-ff-line2 bg-ff-panel/50 p-3 text-center',
      wide ? 'col-span-2 min-h-16 flex-row xl:col-span-1 xl:min-h-36 xl:flex-col' : cx('flex-col', compact ? 'min-h-24' : 'min-h-36'),
    )}
  >
    <Button variant={quiet ? 'outline' : 'aqua'} size="sm" onClick={onAdd}>
      <AddIcon size={12} />
      {label}
    </Button>
    {hint && <span className="font-mono text-10.5 text-ff-muted">{hint}</span>}
  </div>
)

/** A combo's set: its two players, its total, and a slot for whoever is missing. */
const SetCard = ({ name, ids, read, option, slot, lead, onAdd, onRemove }: { name: string; ids: string[]; read: Read; option: OptionRead | undefined; slot: string; /** Its first empty slot is the page's next one to fill. */ lead: boolean; onAdd: (index: number) => void; onRemove: (id: string) => void }) => {
  const { openPlayer } = useFantasy('openPlayer')
  const v = read.verdict
  const pick = !read.problem && v?.pick === option?.key && v?.strength !== 'toss-up'
  return (
    <article className={cx('flex min-w-0 flex-col border bg-ff-panel', pick ? 'border-ff-accent/60 shadow-[inset_0_2px_0_rgb(var(--ff-accent))]' : 'border-ff-line')}>
      <header className="flex h-8 items-center justify-between gap-2 border-b border-ff-line px-3">
        <span className="flex items-center gap-2">
          <Dot slot={slot} />
          <span className="ff-label text-ff-text2">{name}</span>
          {pick && <span className="bg-ff-accent px-1.5 font-mono text-10 font-semibold uppercase leading-18 text-ff-panel">{v?.close ? 'Lean' : 'Start'}</span>}
        </span>
        {option && ids.length === SET_SIZE && (
          <span className="num text-13 font-medium text-ff-text">
            {fmt(option.sum.mean)}
            <span className="ms-1 font-mono text-10.5 font-normal text-ff-muted">pts</span>
          </span>
        )}
      </header>
      <ul className="rule-y rule-ff-line">
        {Array.from({ length: SET_SIZE }, (_, i) => {
          const id = ids[i]
          const r = id ? read.players[id] : undefined
          if (!r)
            return (
              <li key={i} className="p-2">
                <AddSlot compact quiet={!(lead && i === ids.length)} label="Add a player" onAdd={() => onAdd(i)} />
              </li>
            )
          return (
            <li key={id} className="flex min-h-14 items-center gap-2.5 px-3 py-2">
              <PlayerAvatar id={r.id} player={r.player} size={36} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <TextButton tone="ink" onClick={() => openPlayer(r.id)} className="min-w-0 truncate text-start text-13">
                    {r.player.name}
                  </TextButton>
                  {r.player.injury && <InjuryTag status={r.player.injury} />}
                </span>
                <span className="mt-0.5 block truncate font-mono text-10.5 text-ff-muted">{gameLine(r)}</span>
              </span>
              <ReadMark read={r.read} />
              <span className="num shrink-0 text-13 text-ff-text">{fmt(r.state === 'final' ? r.scored : r.exp)}</span>
              <IconButton label={`Remove ${r.player.name}`} size="sm" intent="danger" onClick={() => onRemove(r.id)} className="-me-1.5">
                <Glyph d={CLOSE} size={12} />
              </IconButton>
            </li>
          )
        })}
      </ul>
    </article>
  )
}

// ---------- The call ----------

const StrengthScale = ({ value }: { value: Strength }) => {
  const at = STRENGTH.findIndex((s) => s.key === value)
  return (
    <div className="min-w-0" role="img" aria-label={`How sure: ${STRENGTH[at]?.label}`}>
      <div className="grid grid-cols-4 gap-0.5">
        {STRENGTH.map((s, i) => (
          <span key={s.key} aria-hidden className={cx('h-1', i <= at ? (at <= 1 ? 'bg-ff-warn' : 'bg-ff-pos') : 'bg-ff-line')} />
        ))}
      </div>
      <div className="mt-1 grid grid-cols-4 gap-0.5 font-mono text-10 text-ff-muted">
        {STRENGTH.map((s, i) => (
          <span key={s.key} aria-hidden className={cx('truncate', i === at && 'font-semibold text-ff-text')}>
            {s.label}
          </span>
        ))}
      </div>
    </div>
  )
}

const Figure = ({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'pos' | 'neg' }) => (
  <div className="min-w-0">
    <div className="ff-label">{label}</div>
    <div className={cx('num mt-1 text-18 font-medium leading-none tracking-[-0.02em]', tone === 'pos' ? 'text-ff-pos' : tone === 'neg' ? 'text-ff-neg' : 'text-ff-text')}>{value}</div>
    {sub && <div className="mt-1 truncate font-mono text-10.5 text-ff-muted">{sub}</div>}
  </div>
)

const Verdict = ({ read, name, avatars, mode }: { read: Read; name: (k: string) => string; avatars: (k: string) => ReactNode; mode: Mode }) => {
  const { data } = useFantasy('data')
  const v = read.verdict
  if (!v) return null
  const pick = read.options.find((o) => o.key === v.pick)
  const next = read.options.find((o) => o.key === v.next)
  const forPick = read.scenarios.filter((s) => s.toward === v.pick)
  const forNext = read.scenarios.filter((s) => s.toward === v.next)
  const eyebrow = v.strength === 'toss-up' ? 'Toss-up' : v.close ? 'Close call' : 'The call'
  return (
    <section aria-label="The call" className={cx('border', v.close ? 'border-ff-warn/30 bg-ff-warn/6' : 'border-ff-pos/30 bg-ff-pos/6')}>
      <Swap k={`${v.pick}|${v.next}|${v.strength}`}>
        <div className="grid gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] lg:gap-6">
          <div className="min-w-0">
            <div className="ff-label">{eyebrow}</div>
            <h2 className="mt-2 flex min-w-0 items-center gap-2.5">
              <span className="flex shrink-0 -space-x-2">{v.strength === 'toss-up' ? [avatars(v.pick), avatars(v.next)] : avatars(v.pick)}</span>
              <span className="min-w-0 text-20 font-medium leading-tight tracking-[-0.015em] text-ff-text sm:text-24">
                {v.strength === 'toss-up' ? (
                  <span className="wrap-anywhere">
                    {name(v.pick)} or {name(v.next)}
                  </span>
                ) : (
                  <>
                    {v.close ? 'Lean' : 'Start'} <span className="wrap-anywhere">{name(v.pick)}</span>
                  </>
                )}
              </span>
            </h2>
            {v.strength === 'toss-up' && (
              <p className="mt-1.5 text-12.5 text-ff-text2">
                A coin flip. {name(v.pick)} by a nose on {v.dMean >= 0.05 ? 'points' : 'your odds'}.
              </p>
            )}
            {read.reads.length > 0 && (
              <p className="mt-1.5 text-12.5 text-ff-text2">
                With your {read.reads.length === 1 ? 'read' : 'reads'}: {read.reads.map(({ id, pct: p }) => `${read.short[id] ?? lastName(data.players[id]?.name ?? id)} ${signedPct(p)}`).join(', ')}.
              </p>
            )}
            {read.outside && <p className="mt-1.5 text-12.5 text-ff-text2">{read.options.length > 2 ? 'None of them cracks' : 'Neither cracks'} your lineup this week: a straight head to head.</p>}
            {read.benched.length > 0 && (
              <p className="mt-1.5 text-12.5 text-ff-text2">
                {read.benched.map((id) => read.short[id] ?? id).join(' and ')} {mode === 'players' ? `${read.benched.length > 1 ? 'have' : 'has'} no slot in your lineup this week.` : `wouldn’t start: your lineup has better at ${read.benched.length > 1 ? 'their spots' : `${pronouns(data.players[read.benched[0]]?.pos).his} spot`}.`}
              </p>
            )}
            {read.outranked.map((o) => (
              <p key={o.key} className="mt-1.5 text-12.5 text-ff-text2">
                {name(o.key)} projects more, but adds less: {mode === 'combos' ? 'they’d' : `${pronouns(data.players[o.key]?.pos).he}’d`} push out {read.short[o.pushes] ?? lastName(data.players[o.pushes]?.name ?? o.pushes)} ({fmt(o.pts)}).
              </p>
            ))}
            {v.basis === 'odds' && (
              <p className="mt-1.5 text-12.5 text-ff-text2">
                You’re the {v.lean === 'ceiling' ? 'underdog' : 'favorite'}: {v.lean === 'ceiling' ? `${name(v.pick)}’s bigger weeks` : `${name(v.pick)}’s steadier floor`} win{mode === 'combos' ? '' : 's'} you more often{v.dMean < -0.05 ? `, though ${name(v.next)} projects more` : ''}.
              </p>
            )}
          </div>
          <div className="flex min-w-0 flex-col justify-end">
            <StrengthScale value={v.strength} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 border-t border-ff-line/70 px-3 py-3 sm:px-4">
          {v.strength === 'toss-up' ? (
            // Each side's share of the simulated weeks, in the heading's order (the pick, then the next best), one line
            // each so a name never has to be cut to fit a phone's third of the row.
            <div className="min-w-0">
              <div className="ff-label">Sim weeks won</div>
              <dl className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-0.5">
                {[
                  [v.pick, Math.round(v.pBeat * 100)],
                  [v.next, 100 - Math.round(v.pBeat * 100)],
                ].map(([k, n]) => (
                  <React.Fragment key={k}>
                    <dt className="min-w-0 text-12 leading-tight text-ff-text2 wrap-anywhere">{name(String(k))}</dt>
                    <dd className="num text-15 font-medium leading-tight text-ff-text">{n}%</dd>
                  </React.Fragment>
                ))}
              </dl>
            </div>
          ) : (
            <Figure label={read.basis === 'lineup' ? 'Better in' : `Beats ${name(v.next)}`} value={pct(v.pBeat)} sub="of sim weeks" />
          )}
          <Figure label={read.basis === 'lineup' ? 'Lineup pts' : 'Points'} value={fmtSigned(v.dMean)} sub="expected" tone={v.dMean >= 0.05 ? 'pos' : v.dMean <= -0.05 ? 'neg' : undefined} />
          {pick?.win != null && next?.win != null ? (
            <Figure label="Win odds" value={odds(pick.win)} sub={`${fmtSigned((pick.win - next.win) * 100, 1)}% vs ${name(v.next)}`} />
          ) : (
            <Figure label="Win odds" value="–" sub="no game this week" />
          )}
        </div>
        {read.why || read.scenarios.length > 0 ? (
          <div className="grid gap-3 border-t border-ff-line/70 px-3 py-3 sm:px-4">
            {read.why && <p className="max-w-[72ch] text-13 leading-normal text-ff-text">{read.why}</p>}
            {read.scenarios.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { key: v.pick, items: forPick },
                  { key: v.next, items: forNext },
                ].map((col) => (
                  <div key={col.key} className="min-w-0">
                    <div className="ff-label">Leans {name(col.key)} if</div>
                    {col.items.length ? (
                      <ul className="mt-1.5 space-y-1">
                        {col.items.map((s) => (
                          <li key={s.text} className="flex gap-2 text-12.5 leading-[1.45] text-ff-text2">
                            <span aria-hidden className="mt-[0.45em] size-1 shrink-0 bg-ff-muted" />
                            <span className="min-w-0">{s.text}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1.5 text-12.5 text-ff-muted">Nothing on the report would.</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          read.reasons.length > 0 && (
            <div className="border-t border-ff-line/70 py-1">
              <Reasons items={read.reasons} columns={2} />
            </div>
          )
        )}
        {read.tip && <p className="border-t border-ff-line/70 px-3 py-2 font-mono text-10.5 leading-normal text-ff-text2 sm:px-4">{read.tip}</p>}
      </Swap>
    </section>
  )
}

// ---------- Head to head ----------

type Row = { label: string; title?: string; values: (o: OptionRead) => { text: ReactNode; n?: number | null }; best?: 'high' | 'low' }

const H2H = ({ read, mode, label, colour }: { read: Read; mode: Mode; label: (o: OptionRead) => ReactNode; colour: (o: OptionRead) => string }) => {
  const opts = read.options
  const n = opts.length
  const one = (o: OptionRead) => (o.ids.length === 1 ? read.players[o.ids[0]] : undefined)
  const sumOf = (o: OptionRead, f: (r: PlayerRead) => number | null) => {
    const xs = o.ids.map((id) => read.players[id]).map((r) => (r ? f(r) : null))
    return xs.some((x) => x == null) ? null : xs.reduce<number>((s, x) => s + (x ?? 0), 0)
  }
  const hasRead = (o: OptionRead) => o.ids.some((id) => (read.players[id]?.read ?? 1) !== 1)
  // The model's own points: your reads get a row of their own under it.
  const modelOf = (o: OptionRead) => sumOf(o, (r) => r.model)
  const yoursOf = (o: OptionRead) => sumOf(o, (r) => r.exp)
  const usageRow = (label: string, title: string, format: (v: number) => string, get: (u: Usage) => [season: number, recent: number]): Row => ({
    label,
    title,
    values: (o) => {
      const u = one(o)?.usage
      if (!u || u.games < 2) return { text: '–', n: null }
      const [season, recent] = get(u)
      return {
        text: (
          <>
            <span className="max-sm:hidden">{format(season)} / </span>
            {format(recent)}
          </>
        ),
        n: recent,
      }
    },
    best: 'high',
  })
  const sections: { title: string; rows: Row[] }[] = [
    {
      title: 'This week',
      rows: [
        { label: 'Model', title: 'Expected points: the projection with prop lines, injury odds and role changes folded in', values: (o) => ({ text: fmt(modelOf(o)), n: modelOf(o) }), best: 'high' },
        { label: 'Sleeper', title: 'Sleeper’s projection in your league’s scoring', values: (o) => ({ text: fmt(sumOf(o, (r) => r.sleeper)), n: sumOf(o, (r) => r.sleeper) }), best: 'high' },
        ...(read.options.some(hasRead) ? [{ label: 'With your read', title: 'The model’s points with your own reads on. The rows below and the call use this', values: (o: OptionRead) => ({ text: hasRead(o) ? <span className="text-ff-accent">{fmt(yoursOf(o))}</span> : fmt(yoursOf(o)), n: yoursOf(o) }), best: 'high' as const }] : []),
        { label: 'Floor', title: 'The 10th-percentile week in the simulation', values: (o) => ({ text: fmt(o.sum.p10), n: o.sum.p10 }), best: 'high' },
        { label: 'Ceiling', title: 'The 90th-percentile week', values: (o) => ({ text: fmt(o.sum.p90), n: o.sum.p90 }), best: 'high' },
        {
          label: mode === 'players' && n && opts.every((o) => one(o)?.player.pos === one(opts[0])?.player.pos) && one(opts[0]) ? `Boom ${one(opts[0])!.lines.boom}+` : 'Boom',
          title: 'Chance of a week half again what an avg starter at the position scores here',
          values: (o) => ({ text: pct(o.sum.boom), n: o.sum.boom }),
          best: 'high',
        },
        { label: 'Bust', title: 'Chance of a week under half what an avg starter at the position scores', values: (o) => ({ text: pct(o.sum.bust), n: o.sum.bust }), best: 'low' },
      ],
    },
  ]
  if (mode === 'players')
    sections.push({
      title: 'Matchup and role',
      rows: [
        { label: 'Plays', title: 'The model’s chance of playing', values: (o) => ({ text: pct(one(o)?.outlook.play ?? 0), n: one(o)?.outlook.play ?? null }), best: 'high' },
        {
          label: 'Defense',
          title: 'Points the opponent allows to the position, against the league avg',
          values: (o) => {
            const m = one(o)?.matchup
            return { text: m ? <span className={m.dir === 'favorable' ? 'text-ff-pos' : m.dir === 'unfavorable' ? 'text-ff-neg' : ''}>{`${m.pct >= 0 ? '+' : '−'}${Math.abs(Math.round(m.pct))}%`}</span> : '–', n: m ? m.pct : null }
          },
          best: 'high',
        },
        { label: 'Team total', title: 'Points the team is expected to score (betting lines where there are some)', values: (o) => ({ text: fmt(one(o)?.teamTotal ?? null), n: one(o)?.teamTotal ?? null }), best: 'high' },
        usageRow('Snaps', 'Offensive snap share: season, then the last two games (the last two alone on a phone)', pct, (u) => [u.snaps, u.recentSnaps]),
        usageRow('Touches', 'Carries plus targets a game: season, then the last two', fmt, (u) => [u.opps, u.recentOpps]),
        {
          label: 'Last 3',
          title: 'Points in the last three games, oldest first',
          values: (o) => {
            const g = one(o)?.recent ?? []
            return { text: g.length ? g.map((x) => (x.pts == null ? '–' : fmt(x.pts, 0))).join(' ') : '–', n: null }
          },
        },
      ],
    })
  const bestOf = (row: Row) => {
    if (!row.best || n < 2) return null
    const xs = opts.map((o) => row.values(o).n)
    if (xs.some((x) => x == null)) return null
    const target = row.best === 'high' ? Math.max(...(xs as number[])) : Math.min(...(xs as number[]))
    const at = xs.map((x, i) => (Math.abs((x as number) - target) < 1e-9 ? i : -1)).filter((i) => i >= 0)
    return at.length === n ? null : new Set(at)
  }
  const cols = `repeat(${n}, minmax(0, 1fr))`
  const vars = { '--h2h': cols, '--h2h-wide': `minmax(0, 9rem) ${cols}` } as React.CSSProperties
  return (
    <Panel title="Head to head" pad={false}>
      <div role="table" aria-label="Head to head" className="min-w-0">
        <div role="row" className="grid border-b border-ff-line grid-cols-(--h2h) md:grid-cols-(--h2h-wide)" style={vars}>
          <span role="columnheader" className="hidden md:block" />
          {opts.map((o) => (
            <span role="columnheader" key={o.key} className="flex min-w-0 items-center gap-1.5 px-2 py-2 md:px-3">
              <Dot slot={colour(o)} />
              <span className="min-w-0 truncate text-12 font-medium text-ff-text">{label(o)}</span>
            </span>
          ))}
        </div>
        {sections.map((sec) => (
          <div key={sec.title} role="rowgroup">
            <div role="row" className="border-b border-ff-line bg-ff-sunken/60 px-2 py-1 md:px-3">
              <span role="rowheader" className="ff-label">
                {sec.title}
              </span>
            </div>
            {sec.rows.filter((row) => opts.some((o) => row.values(o).text !== '–')).map((row) => {
              const best = bestOf(row)
              return (
                <div role="row" key={row.label} className="grid border-b border-ff-line/60 last:border-b-0 grid-cols-(--h2h) md:grid-cols-(--h2h-wide)" style={vars}>
                  <span role="rowheader" title={row.title} className="col-span-full truncate px-2 pt-1.5 font-mono text-10 text-ff-muted md:col-span-1 md:flex md:items-center md:px-3 md:py-1.5 md:text-10.5">
                    {row.label}
                  </span>
                  {opts.map((o, i) => {
                    const v = row.values(o)
                    const on = best?.has(i)
                    return (
                      <span role="cell" key={o.key} className={cx('num min-w-0 truncate px-2 pb-1.5 text-12.5 md:px-3 md:py-1.5', on ? 'font-semibold text-ff-text' : 'text-ff-text2')}>
                        {v.text}
                        {on && <span className="sr-only"> (best)</span>}
                        {on && <span aria-hidden className="ms-1 inline-block size-1 -translate-y-0.5 bg-ff-accent align-middle" />}
                      </span>
                    )
                  })}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </Panel>
  )
}

// ---------- Your lineup ----------

/** Each option in your lineup this week: the slot it takes, who sits for it, the total and your odds. */
const LineupPanel = ({ read, mode, name, colour }: { read: Read; mode: Mode; name: (k: string) => string; colour: (o: OptionRead) => string }) => {
  const { data } = useFantasy('data')
  if (read.totalNow == null) return null
  const best = Math.max(...read.options.map((o) => o.win ?? o.seat?.total ?? 0))
  return (
    <Panel
      title="In your lineup"
      pad={false}
      actions={
        <span className="num">
          now {fmt(read.totalNow)} pts
          {read.pNow != null && ` · ${odds(read.pNow)}`}
        </span>
      }
    >
      {read.lineupReads.length > 0 && (
        <p className="border-b border-ff-line/60 px-3 py-1.5 font-mono text-10.5 text-ff-accent">
          With your {read.lineupReads.length === 1 ? 'read' : 'reads'}: {read.lineupReads.map(({ id, pct: p }) => `${read.short[id] ?? lastName(data.players[id]?.name ?? id)} ${signedPct(p)}`).join(', ')}
        </p>
      )}
      <ul className="rule-y rule-ff-line/60">
        {read.options.map((o) => {
          const s = o.seat
          const top = (o.win ?? s?.total ?? 0) >= best
          const slot = mode === 'players' ? (s?.slot ?? 'Bench') : `${s?.starters.filter((x) => x && o.ids.includes(x)).length ?? 0} of ${o.ids.length} start`
          return (
            <li key={o.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <Dot slot={colour(o)} />
                <span className="min-w-0">
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <span className="truncate text-12.5 font-medium text-ff-text">{name(o.key)}</span>
                    <span className={cx('shrink-0 font-mono text-10.5', s?.slot || mode === 'combos' ? 'text-ff-accent' : 'text-ff-muted')}>{slot}</span>
                  </span>
                  <span className="block truncate font-mono text-10.5 text-ff-muted">
                    {s?.displaces.length ? `sits ${s.displaces.map((id) => read.short[id] ?? lastName(data.players[id]?.name ?? id)).join(', ')}` : s?.slot || mode === 'combos' ? 'no change' : 'no slot this week'}
                  </span>
                </span>
              </span>
              <span className="text-end">
                <span className={cx('num block text-13', top ? 'font-semibold text-ff-text' : 'text-ff-text2')}>{o.win != null ? odds(o.win) : fmt(s?.total ?? null)}</span>
                {o.win != null && (
                  <span className="num block font-mono text-10.5 text-ff-muted">
                    {fmt(s?.total ?? null)}
                    <span className="sr-only"> pts</span>
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

// ---------- The page ----------

const StartSitView = ({ sub, onSub }: { sub: string | null; onSub: PageChange }) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const phone = usePhone()
  const mode: Mode = sub === 'combos' ? 'combos' : 'players'
  const { picks, update, seeds } = useStartSitPicks()
  const sets = picks.sets
  const ids = picks.players
  const read = useStartSitRead(mode, ids, sets)
  const [target, setTarget] = useState<Target>(null)
  const colourOf = useStableSlots(ids)
  const me = analysis.myRosterId
  const oppName = read.opponent != null ? analysis.teamById[read.opponent]?.name : null

  const name = (k: string) => {
    const o = read.options.find((x) => x.key === k)
    return o ? o.ids.map((id) => read.short[id] ?? lastName(data.players[id]?.name ?? id)).join(' + ') : k
  }
  const avatars = (k: string) => {
    const o = read.options.find((x) => x.key === k)
    return (o?.ids ?? []).map((id) => (
      <span key={id} className="ring-2 ring-ff-panel">
        <PlayerAvatar id={id} player={data.players[id]} size={32} />
      </span>
    ))
  }
  const optionColour = (o: OptionRead) => (mode === 'players' ? colourOf(o.ids[0]) : SLOTS[read.options.indexOf(o)] ?? 's1')

  // The call lands, felt and heard. Only a change someone made: not the first draw, not numbers settling as the league fills in, not a tab switch.
  const callKey = read.verdict ? `${mode}|${read.verdict.pick}|${read.verdict.strength}` : `${mode}|`
  const lastCall = useRef<string | null>(null)
  const acted = useRef(false)
  useEffect(() => {
    const was = lastCall.current
    if (acted.current && was != null && was.split('|')[0] === mode && !callKey.endsWith('|') && callKey !== was) feedback.count()
    acted.current = false
    lastCall.current = callKey
  }, [callKey, mode])

  // What Assistant GM sees when it is asked from here.
  const optionIds = mode === 'players' ? ids.map((id) => [id]) : sets
  const ctxLabel = `Start or sit: ${read.options.map((o) => name(o.key)).join(' vs ')}`
  const context = useMemo(
    () => ({ view: `startsit/${mode}`, label: ctxLabel, focus: { kind: 'startsit' as const, week: read.week, options: optionIds, label: ctxLabel } }),
    [mode, ctxLabel, read.week, JSON.stringify(optionIds)], // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the ids' values, not the array's identity
  )
  useAsgmContext(read.options.length >= 2 ? context : null)
  const question =
    mode === 'players'
      ? `Start or sit in week ${read.week}: ${read.options.map((o) => data.players[o.ids[0]]?.name).join(' or ')}? Answer in two or three sentences.`
      : `Start or sit in week ${read.week}: ${read.options.map((o) => o.ids.map((id) => data.players[id]?.name).join(' and ')).join(', or ')}? Answer in two or three sentences.`

  // ---- Changes ----
  const added = useRef(new Set<string>())
  const pick = (id: string) => {
    const t = target
    if (!t) return
    added.current.add(id)
    acted.current = true
    // Felt as what it is: a player put in, or one swapped for another.
    if (t.swap) feedback.tap()
    else feedback.toggle()
    if (t.mode === 'players')
      update((s) => {
        const players = [...s.players]
        const at = t.swap ? players.indexOf(t.swap) : -1
        if (at >= 0) players[at] = id
        else if (players.length < MAX_PICKS) players.push(id)
        return { ...s, players }
      })
    else
      update((s) => {
        const next = s.sets.map((x) => [...x])
        const set = next[t.set ?? 0]
        set[Math.min(t.index, set.length)] = id
        return { ...s, sets: next.map((x) => x.filter(Boolean).slice(0, SET_SIZE)) }
      })
  }
  const body = useRef<HTMLDivElement>(null)
  /** Take him out of the head to head, or out of one set only (he may be in both). */
  const remove = (id: string, set?: number) => {
    feedback.toggle()
    acted.current = true
    // The button goes with the card: focus moves on to the next way to add someone, not to the page's top.
    if (body.current?.contains(document.activeElement)) requestAnimationFrame(() => body.current?.querySelector<HTMLElement>('[data-ss-add] button')?.focus())
    update((s) => (mode === 'players' ? { ...s, players: s.players.filter((x) => x !== id) } : { ...s, sets: s.sets.map((x, i) => (i === set ? x.filter((y) => y !== id) : x)) }))
  }
  const flipSets = () => {
    feedback.tap()
    acted.current = true
    update((s) => ({ ...s, sets: [s.sets[1] ?? [], s.sets[0] ?? []] }))
  }
  // The picker opens on the position in question: the player being swapped, else the one already compared.
  const pickerPos = (t: NonNullable<Target>): PosFilter => {
    const first = t.swap ?? (t.mode === 'players' ? ids[0] : (sets[t.set ?? 0]?.[0] ?? sets[t.set === 1 ? 0 : 1]?.[0]))
    const p = first ? data.players[first] : undefined
    if (!p) return 'ALL'
    return ['RB', 'WR', 'TE'].includes(p.pos) && analysis.slots.some((s) => s.eligible.length > 1 && s.eligible.includes(p.pos)) ? 'FLEX' : (p.pos as PosFilter)
  }
  const taken = mode === 'players' ? ids : target?.set != null ? (sets[target.set] ?? []) : []

  const empty = mode === 'players' ? ids.length === 0 : sets.every((s) => !s.length)
  const outcomeRows: OutcomeRow[] = read.options.map((o, i) => ({
    key: o.key,
    name: name(o.key),
    slot: optionColour(o),
    sum: o.sum,
    draws: read.draws[o.key] ?? new Float64Array(0),
    top: o.top,
    label: (
      <span className="flex min-w-0 items-center gap-2">
        {mode === 'players' ? (
          <PlayerAvatar id={o.ids[0]} player={data.players[o.ids[0]]} size={24} />
        ) : (
          <span className="ff-label shrink-0">{i === 0 ? 'A' : 'B'}</span>
        )}
        <span className="min-w-0 truncate text-12 text-ff-text">{name(o.key)}</span>
      </span>
    ),
  }))

  return (
    <>
      <PageHeader
        title="Start or sit"
        meta={`Wk ${read.week}${oppName ? ` · vs ${oppName}${read.pNow != null ? ` · ${odds(read.pNow)} to win${read.lineupReads.length ? ' with your reads' : ''}` : ''}` : ''}`}
        tabs={
          <Tabs<Mode>
            items={[
              { key: 'players', label: 'Head to head', count: ids.length || null },
              { key: 'combos', label: 'Combos' },
            ]}
            value={mode}
            onChange={onSub}
            stacked={phone}
          />
        }
      />
      <div ref={body} className="ff-page-body ff-stack max-w-7xl">
        {me == null && <Empty title="You’re not in this league">Pick players from anywhere to compare them; lineup and win odds need a team of your own.</Empty>}

        <TabSection id="players" active={mode === 'players'}>
          <section aria-label="Players" className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
            {ids.map((id) => {
              const r = read.players[id]
              if (!r) return null
              return (
                <PlayerCard
                  key={id}
                  r={r}
                  slot={colourOf(id)}
                  pick={read.verdict?.pick === id && read.verdict.strength !== 'toss-up'}
                  close={!!read.verdict?.close}
                  fresh={added.current.has(id)}
                  onRemove={() => remove(id)}
                  onSwap={() => setTarget({ mode: 'players', index: ids.indexOf(id), swap: id })}
                />
              )
            })}
            {ids.length === 0 ? (
              <div data-ss-add="" className="col-span-2 flex min-h-36 flex-col items-center justify-center gap-3 border border-dashed border-ff-line2 bg-ff-panel/50 p-4 text-center xl:col-span-4">
                <Button variant="aqua" size="sm" onClick={() => setTarget({ mode: 'players', index: 0 })}>
                  <AddIcon size={12} />
                  Add a player
                </Button>
                <p className="max-w-[40ch] text-12.5 text-ff-muted">Your roster first, then any free agent or player in the league.</p>
                {seeds.call && seeds.call.every((id) => data.players[id]) && (
                  <TextButton
                    onClick={() => {
                      feedback.toggle()
                      acted.current = true
                      update((s) => ({ ...s, players: [...seeds.call!] }))
                    }}
                    className="font-mono text-11"
                  >
                    Or your closest call: {seeds.call.map((id) => lastName(data.players[id].name)).join(' vs ')}
                  </TextButton>
                )}
              </div>
            ) : (
              ids.length < MAX_PICKS && (
                <AddSlot
                  label={ids.length === 1 ? 'Add a second' : 'Add a player'}
                  hint={ids.length >= 2 ? `up to ${MAX_PICKS}` : undefined}
                  wide={ids.length === 2}
                  onAdd={() => setTarget({ mode: 'players', index: ids.length })}
                />
              )
            )}
          </section>
        </TabSection>

        <TabSection id="combos" active={mode === 'combos'}>
          <section aria-label="Sets" className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:gap-3">
            <SetCard name="Set A" lead={(sets[0]?.length ?? 0) < SET_SIZE} ids={sets[0] ?? []} read={read} option={read.options[0]} slot="s1" onAdd={(i) => setTarget({ mode: 'combos', set: 0, index: i })} onRemove={(id) => remove(id, 0)} />
            <div className="flex items-center justify-center gap-2 sm:flex-col">
              <span className="font-mono text-10.5 text-ff-muted">vs</span>
              <IconButton size="sm" label="Swap the two sets" onClick={flipSets}>
                <TradeIcon size={14} />
              </IconButton>
            </div>
            <SetCard name="Set B" lead={(sets[0]?.length ?? 0) >= SET_SIZE} ids={sets[1] ?? []} read={read} option={read.options[1]} slot="s2" onAdd={(i) => setTarget({ mode: 'combos', set: 1, index: i })} onRemove={(id) => remove(id, 1)} />
          </section>
          {read.problem && !empty && <p className="font-mono text-11 text-ff-muted">{read.problem}.</p>}
        </TabSection>

        {read.verdict && (
          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <div className="ff-stack min-w-0">
              <Verdict read={read} name={name} avatars={avatars} mode={mode} />
              <Panel title="Outcomes">
                <Outcomes rows={outcomeRows} />
              </Panel>
            </div>
            <div className="ff-stack min-w-0">
              <LineupPanel read={read} mode={mode} name={name} colour={optionColour} />
              <GmTake question={question} context={context} cacheKey={`${read.week}|${mode}|${read.options.map((o) => o.key).join('|')}${read.reads.map((x) => `|${x.id}${x.pct}`).join('')}`} />
            </div>
          </div>
        )}
        {mode === 'players' && ids.length === 1 && <p className="text-12.5 text-ff-muted">Add a second player to make the call.</p>}

        {read.options.length >= 2 && !read.problem && <H2H read={read} mode={mode} label={(o) => name(o.key)} colour={optionColour} />}
      </div>

      {target && <Picker pos={pickerPos(target)} title={target.swap ? `Swap ${data.players[target.swap]?.name ?? ''}` : mode === 'combos' ? `Add to set ${target.set === 1 ? 'B' : 'A'}` : 'Add a player'} taken={[...new Set([...taken, ...(mode === 'players' ? ids : [])])]} week={read.week} onPick={pick} onClose={() => setTarget(null)} />}
    </>
  )
}

export default StartSitView
