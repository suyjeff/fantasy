import React, { useMemo, useState } from 'react'
import { objectOf } from '@/shared/lib/pronoun'
import type { Analysis } from '@/engine/analysis'
import { suggestBid, type BidAdvice } from '@/engine/faab'
import { lastName } from '@/shared/lib/names'
import type { LeagueData } from '@/data/useLeagueData'
import { planWaivers, type PlanTarget } from '@/engine/waivers'
import { contextReasons } from '@/shared/ui/ContextNotes'
import { useFantasy } from '@/shared/store/fantasy'
import PlayerName from '@/shared/ui/PlayerName'
import {
  Badge,
  Button,
  Empty,
  N,
  Panel,
  Reasons,
  Stat,
  StatGrid,
  compact,
  cx,
  fmt,
  fmtSigned,
  usePhone,
  type Reason,
  Callout,
  Footnote,
  ChevronIcon,
} from '@/shared/ds'
import { InsightMark } from '@/shared/ui/InsightMark'
import { AskGm } from '@/features/assistant/AsgmButtons'

/** The bid's basis in words, so a range of "$1-1" never has to explain itself. */
const bidNote = (b: BidAdvice, min: number) =>
  b.tier === 'stream' ? 'the minimum: streamers turn over weekly' : b.low === b.high ? (b.bid <= min ? 'the league minimum' : `league pays about $${b.low}`) : `league pays $${b.low}–${b.high}`

/** " · wk 17 9.4": a playoff stream's projection in your later playoff weeks, to hold him through them. */
const laterText = (later?: { week: number; proj: number }[]) => (later?.length ? later.map((l) => ` · wk ${l.week} ${l.proj > 0 ? fmt(l.proj) : 'bye'}`).join('') : '')

// Bid reasons the outcome block already says in its own words; the rest stay with the case for the move.
const SHOWN_IN_BID = /^(League pays|Kickers and defenses|A hot add)/

/**
 * One move, in four parts read top to bottom: who comes and goes, what it buys you and what to bid, why, and who
 * else would do. The swap and the outcome share a row on wide screens; on a phone the outcome is a full-width strip
 * under the swap, so the two figures sit side by side at any width.
 */
const MoveCard = ({
  rank,
  add,
  addSub,
  drop,
  dropSub,
  gain,
  gainUnit,
  gainNote,
  bid,
  why,
  alts,
  mark,
  ask,
}: {
  rank: number
  add: string
  addSub?: React.ReactNode
  drop: string | null
  dropSub?: React.ReactNode
  gain: number
  gainUnit: string
  gainNote: React.ReactNode
  bid: { amount: number; note: string; title?: string } | null
  why: Reason[]
  alts: { id: string; text: React.ReactNode }[]
  mark?: React.ReactNode
  /** Assistant GM, for a bid that is a real judgement call. */
  ask?: React.ReactNode
}) => {
  const { data } = useFantasy('data')
  const players = data.players
  return (
    <li className="px-3 py-4 sm:px-4">
      <div className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-2 gap-y-3 sm:grid-cols-[26px_minmax(0,1fr)_auto] sm:gap-x-3">
        <span className="num pt-[5px] text-11 text-ff-muted">{rank}</span>
        {/* The swap: the add leads, the drop sits right under it on the same edge. */}
        <div className="min-w-0 space-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <Badge tone="pos" className="w-11 shrink-0 justify-center">
              ADD
            </Badge>
            <PlayerName player={players[add]} id={add} size={28} sub={addSub} />
            {mark}
          </div>
          {drop && (
            <div className="flex min-w-0 items-center gap-2">
              <Badge tone="neg" className="w-11 shrink-0 justify-center">
                DROP
              </Badge>
              <PlayerName player={players[drop]} id={drop} size={28} sub={dropSub} />
            </div>
          )}
        </div>
        {/* The outcome: two labelled figures, each with its basis in words under it. */}
        <dl className="col-span-2 grid grid-cols-2 self-start border border-ff-line sm:col-span-1 sm:row-span-2 sm:w-[272px]">
          <div className="min-w-0 px-3 py-2">
            <dt className="ff-label">Gain</dt>
            <dd className="mt-1 flex items-baseline gap-1.5">
              <span className={cx('num text-20 font-medium leading-none', gain > 0 ? 'text-ff-pos' : 'text-ff-text')}>{fmtSigned(gain, 1)}</span>
              <span className="font-mono text-10.5 text-ff-muted">{gainUnit}</span>
            </dd>
            <dd className="mt-1 text-11 leading-snug text-ff-muted">{gainNote}</dd>
          </div>
          <div className="min-w-0 border-s border-ff-line px-3 py-2" title={bid?.title}>
            <dt className="ff-label">Bid</dt>
            <dd className={cx('num mt-1 text-20 font-medium leading-none', bid ? 'text-ff-text' : 'text-ff-muted')}>{bid ? `$${bid.amount}` : '–'}</dd>
            <dd className="mt-1 text-11 leading-snug text-ff-muted">{bid ? bid.note : 'no FAAB in this league'}</dd>
            {ask && <dd className="mt-1.5">{ask}</dd>}
          </div>
        </dl>
        {(why.length > 0 || alts.length > 0) && (
          <div className="col-span-2 min-w-0 space-y-3 border-t border-ff-line/60 pt-3 sm:col-span-1 sm:col-start-2">
            {why.length > 0 && (
              <section className="min-w-0 sm:grid sm:grid-cols-[48px_minmax(0,1fr)] sm:gap-x-2">
                <h4 className="ff-label pb-0.5 sm:pt-2.5">Why</h4>
                <MoveWhy items={why} />
              </section>
            )}
            {alts.length > 0 && (
              <section className="min-w-0 sm:grid sm:grid-cols-[48px_minmax(0,1fr)] sm:gap-x-2">
                <h4 className="ff-label pb-1.5 sm:pb-0 sm:pt-2">Or</h4>
                <ul className="flex min-w-0 flex-wrap gap-2">
                  {alts.map((a) => (
                    <li key={a.id} className="flex min-w-0 max-w-full items-center gap-2 border border-ff-line py-1 ps-1.5 pe-2">
                      <PlayerName player={players[a.id]} id={a.id} avatar={false} />
                      <span className="shrink-0">{a.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

/** The heads over a list of light moves: the figure column's says what it counts, once. */
const PickHead = ({ figure }: { figure: string }) => (
  <div aria-hidden className="flex items-center justify-between gap-3 border-b border-ff-line/60 px-3 py-1.5">
    <span className="ff-label">Player</span>
    <span className="ff-label">{figure}</span>
  </div>
)

/** A light move (a stash, a handcuff): the player, the one reason, and the number it is ranked by, under PickHead. */
const PickRow = ({ id, why, figure, unit }: { id: string; why: React.ReactNode; figure: React.ReactNode; /** For a screen reader, which meets the figure away from its head. */ unit: string }) => {
  const { data } = useFantasy('data')
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-3 py-2.5">
      <div className="min-w-0">
        <PlayerName player={data.players[id]} id={id} size={26} />
        <p className="mt-1 ps-[34px] text-12 leading-snug text-ff-text2 wrap-anywhere">{why}</p>
      </div>
      <div className="num pt-0.5 text-end text-15 leading-none text-ff-text">
        {figure}
        <span className="sr-only"> {unit}</span>
      </div>
    </li>
  )
}

/**
 * The waiver moves worth making, grouped by the decision each one is: lineup upgrades for the rest of the season,
 * this week's streams, stashes for later and handcuffs for the backs you start. Each group ranks on its own number.
 */
const WaiverMoves = ({
  data,
  analysis,
  adds,
  trending,
  drops,
  playoffWeeks,
  onBrowse,
  onStream,
}: {
  data: LeagueData
  analysis: Analysis
  adds: PlanTarget[]
  trending: Record<string, number>
  drops: string[]
  /** Playoff mode: the weeks you still play. Gains count only these, streams aim at them, and FAAB is spent on them. */
  playoffWeeks?: number[] | null
  onBrowse: () => void
  onStream: () => void
}) => {
  const { models } = useFantasy('models')
  const phone = usePhone()
  const faab = models.faab
  const me = analysis.myRosterId
  const players = data.players
  const po = playoffWeeks?.length ? playoffWeeks : null
  const week = po ? po[0] : (data.horizon[0]?.week ?? null)
  const span = po ? (po.length === 1 ? `wk ${po[0]}` : `wks ${po[0]}–${po[po.length - 1]}`) : null

  // Model rank at the position, by rest-of-season value, to set beside FantasyPros'.
  const modelRank = useMemo(() => {
    const out: Record<string, number> = {}
    const byPos: Record<string, string[]> = {}
    for (const id of Object.keys(analysis.market)) {
      const pos = players[id]?.pos
      if (pos) (byPos[pos] ??= []).push(id)
    }
    for (const ids of Object.values(byPos)) ids.sort((a, b) => analysis.market[b] - analysis.market[a]).forEach((id, i) => (out[id] = i + 1))
    return out
  }, [analysis.market, players])

  const plan = useMemo(() => {
    if (me == null) return null
    const startable = [...new Set(analysis.slots.flatMap((s) => s.eligible))]
    const starts: Record<string, number> = {}
    for (const s of analysis.slots) if (s.eligible.length === 1) starts[s.eligible[0]] = (starts[s.eligible[0]] ?? 0) + 1
    return planWaivers({
      targets: adds,
      players,
      rosteredBy: analysis.rosteredBy,
      myPlayers: analysis.teamById[me]?.players ?? [],
      myStarters: (analysis.needs[me]?.slots.map((s) => s.starter).filter(Boolean) as string[]) ?? [],
      drops,
      weekPts: data.horizon[0]?.pts ?? {},
      perWeek: analysis.horizon.perWeek,
      value: analysis.market,
      trending,
      startable,
      starts,
      playoff: po
        ? {
            weeks: po,
            weekPtsBy: Object.fromEntries(data.horizon.map((h) => [h.week, h.pts])),
            // This week's chance to play, from the injury report.
            play: Object.fromEntries(Object.entries(data.context).flatMap(([id, c]) => c.notes.flatMap((n) => (n.kind === 'status' ? [[id, n.play]] : [])))),
          }
        : undefined,
    })
  }, [me, adds, players, analysis, drops, data.horizon, data.context, trending, po])

  const others = useMemo(() => (me == null ? [] : analysis.teams.map((t) => t.rosterId).filter((r) => r !== me)), [analysis.teams, me])

  // The case for an upgrade: what the experts and the rest of Sleeper think, who else wants him, his role, the bid's own reasons.
  const caseFor = (id: string, pos: string, bid: BidAdvice | null): Reason[] => {
    const why: Reason[] = []
    const ecr = data.consensus?.byId[id]
    if (ecr?.posRank != null) {
      const m = modelRank[id]
      const ahead = m != null && ecr.posRank < m - 3
      const behind = m != null && ecr.posRank > m + 3
      const theirs = (
        <N>
          {pos}
          {Math.round(ecr.posRank)}
        </N>
      )
      const ours = (
        <N>
          {pos}
          {m}
        </N>
      )
      why.push({
        text: ahead ? (
          <>Experts like {objectOf(pos)} more: {theirs} to our {ours}</>
        ) : behind ? (
          <>We like {objectOf(pos)} more than experts: {ours} to their {theirs}</>
        ) : (
          <>Experts agree: {theirs}</>
        ),
        tone: ahead ? 'pos' : 'neutral',
      })
    }
    if ((trending[id] ?? 0) >= 200)
      why.push({
        text: trending[id] >= 5000 ? 'A hot add across Sleeper' : 'Picking up adds across Sleeper',
        tone: trending[id] >= 5000 ? 'warn' : 'neutral',
      })
    const rivals = others.filter((r) => analysis.needs[r]?.worstPos === pos).length
    if (rivals) why.push({ text: `${rivals} ${rivals === 1 ? 'rival needs' : 'rivals need'} a ${pos} most and may bid`, tone: 'warn' })
    why.push(...contextReasons(data.context[id], players))
    if (bid) why.push(...bid.reasons.filter((r) => !SHOWN_IN_BID.test(r.text)).map((r) => ({ text: r.text, tone: r.tone })))
    return why
  }

  if (me == null || !plan) return null
  const bidFor = (id: string, gain: number, pos: string) => (faab ? suggestBid(faab, me, { gain, value: analysis.market[id] ?? 0, trending: trending[id] ?? 0, pos, playoffWeeks: po?.length }) : null)
  const bidBlock = (b: BidAdvice | null) =>
    b && faab
      ? {
          amount: b.bid,
          note: bidNote(b, faab.minBid),
          title: `This league has paid $${b.low}–${b.high} for similar players. The bid is his worth to you or that price, whichever is lower, and never more than $1 over the richest rival.`,
        }
      : null
  const mine = faab ? (faab.remaining[me] ?? 0) : 0
  const richer = faab ? Object.entries(faab.remaining).filter(([r, v]) => Number(r) !== me && v > mine).length : 0
  const rich = faab
    ? Object.entries(faab.remaining)
        .filter(([r]) => Number(r) !== me)
        .sort((a, b) => b[1] - a[1])[0]
    : null
  const best = plan.upgrades[0]?.gain ?? 0
  // The note below is about the best add and what to bid on him, so that move carries the mark.
  const lowValue = !!faab && best < 0.75 && plan.upgrades.length > 0
  const minBid = faab?.minBid ?? 0
  const total = plan.upgrades.length + plan.streams.length + plan.stashes.length + plan.handcuffs.length
  const valueText = (v: number) => `${fmtSigned(v, 1)}/wk value`
  const surname = (id: string) => (players[id] ? lastName(players[id].name) : 'yours')

  return (
    <div className="ff-stack">
      {faab && (
        <StatGrid>
          <Stat
            label="Your FAAB"
            value={`$${mine}`}
            meter={mine / faab.budget}
            sub={richer === 0 ? 'most in league' : `${richer} ${richer === 1 ? 'team has' : 'teams have'} more`}
            hint={`Of a $${faab.budget} budget.`}
          />
          <Stat
            label="Median bid"
            value={faab.going.n ? `$${faab.going.p50}` : '–'}
            sub={faab.going.n ? `big ones $${faab.going.p75}+` : 'no winning bids yet'}
            hint={faab.going.n ? `The median winning bid in your league; the top quarter went for $${faab.going.p75} or more.` : undefined}
          />
          {!phone && <Stat label="Richest rival" value={rich ? `$${rich[1]}` : '–'} sub={rich ? (analysis.teamById[Number(rich[0])]?.name ?? '–') : '–'} />}
          {!phone &&
            (po ? (
              <Stat label="Weeks to play" value={po.length} tone="warn" sub="spend it" hint="FAAB is worth nothing after the final." />
            ) : (
              <Stat
                label="Weeks left"
                value={faab.weeksLeft}
                tone={faab.weeksLeft <= 3 ? 'warn' : undefined}
                sub={faab.weeksLeft <= 3 ? 'spend it' : `about $${Math.round(mine / Math.max(1, faab.weeksLeft))} a week`}
                hint="FAAB left over at the end of the season is worth nothing."
              />
            ))}
        </StatGrid>
      )}

      {total === 0 && (
        <Empty title="Nothing to do">
          Nobody on waivers beats your starters by enough to matter.{faab ? ' Hold your FAAB for the next injury.' : ''}
        </Empty>
      )}

      {plan.upgrades.length > 0 && (
        <Panel title="Lineup upgrades" actions={<span>{span ?? 'rest of season'}</span>} pad={false}>
          <ol className="divide-y divide-ff-line">
            {plan.upgrades.map((u, i) => {
              const bid = bidFor(u.id, u.gain, u.pos)
              const slot = u.slot?.replace('SUPER_FLEX', 'SF')
              return (
                <MoveCard
                  key={u.id}
                  rank={i + 1}
                  add={u.id}
                  addSub={slot ? `starts at ${slot}` : undefined}
                  drop={u.drop}
                  dropSub={u.drop ? valueText(analysis.market[u.drop] ?? 0) : undefined}
                  gain={u.gain}
                  gainUnit="pts/wk"
                  gainNote={span ? `to your lineup, ${span}` : 'to your lineup, rest of season'}
                  bid={bidBlock(bid)}
                  why={caseFor(u.id, u.pos, bid)}
                  alts={u.alts.map((a) => ({ id: a.id, text: <N tone="pos">{fmtSigned(a.add, 1)}</N> }))}
                  mark={lowValue && i === 0 ? <InsightMark label="best add" title="See the note below" /> : undefined}
                  ask={
                    // A bid is a judgement call when the league's going rate is a range and it is real money, or rivals
                    // want him too: the top three such adds get a second opinion.
                    bid && faab && i < 3 && bid.bid > faab.minBid && (bid.high > bid.low || others.some((r) => analysis.needs[r]?.worstPos === u.pos)) ? (
                      <AskGm
                        prompt={`How much should I bid on ${players[u.id]?.name}${u.drop ? `, dropping ${players[u.drop]?.name}` : ''}? The app says $${bid.bid}; the league pays $${bid.low}–${bid.high} for this and I have $${mine} left.`}
                        context={{ view: 'waivers/moves', label: `Waivers: ${players[u.id]?.name}`, focus: { kind: 'waivers', rosterId: me!, label: 'Your waiver moves' } }}
                      />
                    ) : undefined
                  }
                />
              )
            })}
          </ol>
        </Panel>
      )}

      {plan.streams.length > 0 && (
        <Panel
          title={`Streams for week ${plan.streams[0]?.week ?? week ?? ''}`}
          pad={false}
          actions={
            <button type="button" onClick={onStream} className="inline-flex items-center gap-1 text-ff-accent underline-offset-2 hover:underline">
              All streamers
              <ChevronIcon dir="right" />
            </button>
          }
        >
          <ol className="divide-y divide-ff-line">
            {plan.streams.map((s, i) => {
              const team = players[s.id]?.team ?? ''
              const opp = week != null ? (data.schedule?.opp[team]?.[week] ?? null) : null
              const away = week != null && data.schedule?.home?.[team]?.[week] === false
              const where = opp ? ` ${away ? 'at' : 'vs'} ${opp}` : ''
              const why: Reason[] = [
                {
                  text: s.vs ? (
                    <>
                      Projected <N>{fmt(s.proj)}</N>
                      {where}; {players[s.vs]?.name ?? 'yours'} is at <N>{fmt(data.horizon[0]?.pts[s.vs] ?? 0)}</N>
                    </>
                  ) : (
                    <>
                      Projected <N>{fmt(s.proj)}</N>
                      {where}, and you have no {s.pos} playing
                    </>
                  ),
                  tone: 'pos',
                },
                ...contextReasons(data.context[s.id], players).slice(0, 2),
              ]
              return (
                <MoveCard
                  key={s.id}
                  rank={i + 1}
                  add={s.id}
                  addSub={opp ? `${away ? '@' : 'vs'} ${opp}${laterText(s.later)}` : undefined}
                  drop={s.drop}
                  dropSub={s.drop ? valueText(analysis.market[s.drop] ?? 0) : undefined}
                  gain={s.gain}
                  gainUnit="pts"
                  gainNote={s.vs ? `wk ${week ?? ''}, over ${surname(s.vs)}` : `wk ${week ?? ''}, you have no ${s.pos}`}
                  bid={faab ? { amount: minBid, note: 'the minimum, for one week' } : null}
                  why={why}
                  alts={s.alts.map((a) => ({ id: a.id, text: <N>{fmt(a.proj)}</N> }))}
                />
              )
            })}
          </ol>
        </Panel>
      )}

      {(plan.stashes.length > 0 || plan.handcuffs.length > 0) && (
        <div className="ff-grid-gap grid items-start lg:grid-cols-2">
          {plan.stashes.length > 0 && (
            <Panel
              title={po ? 'Stash for later rounds' : 'Stash for later'}
              actions={
                // Ranked on value with a nudge for Sleeper buzz, so the figure on each row is not the whole order.
                <span>
                  {faab ? 'bid the minimum' : 'bench bets'}
                </span>
              }
              pad={false}
            >
              <PickHead figure="value/wk" />
              <ol className="divide-y divide-ff-line">
                {plan.stashes.map((s) => {
                  const ctx = contextReasons(data.context[s.id], players)[0]
                  const why =
                    ctx
                      ? `${ctx.label}: ${typeof ctx.text === 'string' ? ctx.text.charAt(0).toLowerCase() + ctx.text.slice(1) : ctx.text}`
                      : s.trend >= 1000
                        ? `A hot add (${compact(s.trend)} today): grab ${objectOf(s.pos)} first`
                        : `One of the best ${s.pos}s left; not a starter for you yet`
                  return <PickRow key={s.id} id={s.id} why={why} figure={fmtSigned(s.value, 1)} unit="value a week" />
                })}
              </ol>
            </Panel>
          )}
          {plan.handcuffs.length > 0 && (
            <Panel title="Handcuffs" actions={<span>for the backs you start</span>} pad={false}>
              <PickHead figure="proj/wk" />
              <ol className="divide-y divide-ff-line">
                {plan.handcuffs.map((h) => (
                  <PickRow
                    key={h.id}
                    id={h.id}
                    why={
                      h.risk ? (
                        <>
                          <span className="text-ff-warn">{players[h.starter]?.name ?? h.starter} may sit this week.</span> He&apos;s next up
                        </>
                      ) : (
                        <>
                          Next up behind <span className="text-ff-text">{players[h.starter]?.name ?? h.starter}</span>, if he goes down
                        </>
                      )
                    }
                    figure={fmt(analysis.horizon.perWeek[h.id] ?? 0)}
                    unit="projected pts a week"
                  />
                ))}
              </ol>
            </Panel>
          )}
        </div>
      )}

      <div className="flex flex-col items-stretch sm:flex-row">
        <Button size="lg" onClick={onBrowse} className="shrink-0">
          Browse free agents
          <ChevronIcon dir="right" className="ms-1" />
        </Button>
      </div>

      {lowValue && (
        <Callout kind="insight">
          Your best add is worth under <N>0.75</N> pts/wk. Bid the minimum or hold; FAAB buys the most right after injuries.
        </Callout>
      )}
      <Footnote label="How gain and bids work">
        An upgrade&apos;s gain is your best lineup each week with him in and the drop out. A stream&apos;s is his projection this week
        over your weakest starter there. Bids weigh his worth to you against what this league pays for similar players
        {faab ? `, about $${Math.round(faab.rate)} per point a week${faab.rateN ? ` (from ${faab.rateN} bids this season)` : ' (a default until more bids land)'}` : ''}, and never go
        past $1 over the richest rival. Streams, stashes and handcuffs are long shots: bid the minimum.
      </Footnote>
    </div>
  )
}

/** The case for a move: the first few reasons, the rest a tap away. */
const MoveWhy = ({ items }: { items: Reason[] }) => {
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  const show = phone ? 2 : 4
  const long = items.length > show + 1
  return (
    <div className="min-w-0 [--ff-reason-pl:0px]">
      <Reasons items={long && !open ? items.slice(0, show) : items} />
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="py-1 font-mono text-11 text-ff-accent hover:underline">
          {open ? 'Fewer reasons' : `${items.length - show} more reasons`}
        </button>
      )}
    </div>
  )
}

export default WaiverMoves
