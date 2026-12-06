import React, { useEffect, useMemo, useState } from 'react'
import { bandTone } from '../lib/behavior'
import { dealFromIdea, dealSummary, type Deal } from '../lib/deal'
import { startOutcome, type DockTrade } from '../lib/dock'
import { lastName } from '../lib/names'
import { tradeForIdeas } from '../lib/search'
import { EMPTY_TEXT, fewerNote, offerDeal, offerPrompt, pickPrompt, pickTradeFor, ROLE_LABEL, sendText, type TradeForPick } from '../lib/tradeFor'
import type { TradeIdea } from '../lib/trades'
import type { AsgmContext } from '../lib/assistant'
import { useFantasy, useTradeRead } from './FantasyContext'
import { BuildIcon, FootballIcon, Sparkle } from './icons'
import PlayerName from './PlayerName'
import { SheetBody, SheetContent, SheetFooter, SheetHeader, useSheet } from './Sheet'
import TeamName from './TeamName'
import { useOpenTrades, useTradeDock } from './TradeDock'
import { useAsgmControl, useAsgmMaybe } from './assistant/AsgmProvider'
import { Badge, Button, PlayerAvatar, PosTag, cx, fmt, fmtSigned, isOut } from './ui'

// "Trade for him": offers for one player on another roster, a step deeper in the player's sheet (Back returns to
// him). Three deals built from your roster by the trade engine (lib/tradeFor), each a compact card that opens in the
// builder or goes to Assistant GM; a way to build your own; and the GM's pick of the three, asked only on a tap (its
// free model has a small daily allowance). Every way out of the sheet into the builder or the GM closes it first, so
// panels never stack.

const TONE_TEXT = { pos: 'text-ff-pos', warn: 'text-ff-warn', neg: 'text-ff-neg' } as const
const TONE_BAR = { pos: 'bg-ff-pos', warn: 'bg-ff-warn', neg: 'bg-ff-neg' } as const

/** Wait for the sheet to settle (its entrance, or the step in from his sheet) before pricing a first time. */
const whenIdle = (fn: () => void) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout: 350 })
    return () => w.cancelIdleCallback?.(id)
  }
  const id = window.setTimeout(fn, 60)
  return () => window.clearTimeout(id)
}

/**
 * The deals for him, worked out once per analysis (lib/search tradeForIdeas): at once when known, else after a
 * skeleton. Pricing that throws ends in `failed` (with a way to try again), never in a skeleton that stays.
 */
export const useTradeForIdeas = (id: string, active: boolean) => {
  const { data, analysis } = useFantasy()
  const known = active ? tradeForIdeas(data, analysis, id, { cachedOnly: true }) : []
  const [late, setLate] = useState<{ key: object; ideas: TradeIdea[] | null; failed: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (known) return
    let live = true
    const cancel = whenIdle(() => {
      if (!live) return
      try {
        setLate({ key: analysis.market, ideas: tradeForIdeas(data, analysis, id), failed: false })
      } catch (e) {
        console.error('Pricing offers failed', e)
        setLate({ key: analysis.market, ideas: null, failed: true })
      }
    })
    return () => {
      live = false
      cancel()
    }
  }, [known, data, analysis, id, attempt])
  const mine = late?.key === analysis.market ? late : null
  return {
    ideas: known ?? mine?.ideas ?? null,
    failed: !known && !!mine?.failed,
    retry: () => {
      setLate(null)
      setAttempt((n) => n + 1)
    },
  }
}

/** Whether Assistant GM can take a question now, and what one costs: the free allowance, your own key, or nothing (mock). */
const useGmReach = () => {
  const control = useAsgmControl()
  const s = useAsgmMaybe()
  const [online, setOnline] = useState(true)
  useEffect(() => {
    const on = () => setOnline(navigator.onLine)
    on()
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', on)
    }
  }, [])
  if (!control || !s?.ready) return { ok: false as const, note: null, control: null }
  if (s.provider !== 'mock' && !online) return { ok: false as const, note: 'Assistant GM needs a connection. You’re offline.', control }
  if (s.provider === 'house' && s.house && s.house.remaining <= 0) {
    const at = new Date(s.house.resetsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return { ok: false as const, note: `Assistant GM is out of free questions today. More at ${at}, or add your own key in its settings.`, control }
  }
  if (s.running) return { ok: false as const, note: 'The GM is answering another question. Ask again once it’s done.', control }
  const note =
    s.provider === 'mock'
      ? 'Mock answers: no model is asked.'
      : s.provider !== 'house'
        ? 'Asks with your own key.'
        : s.house
          ? `Uses 1 of your ${s.house.remaining} free questions left today.`
          : 'Uses one of today’s free questions.'
  return { ok: true as const, note, control }
}

/** Assistant GM's mark on a control: the ball, the words, the AI spark. */
const GmLabel = ({ children }: { children: React.ReactNode }) => (
  <>
    <FootballIcon size={12} />
    {children}
    <Sparkle size={7} className="-ml-0.5 -mt-1.5" />
  </>
)

const GM_BUTTON =
  'motion-safe:transition-colors inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap border border-ff-accent/30 bg-ff-accent/[0.04] px-3 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ff-accent hover:border-ff-accent/60 hover:bg-ff-accent/[0.08] disabled:cursor-not-allowed disabled:border-ff-line disabled:bg-transparent disabled:text-ff-muted h-11 md:h-8'

/** One question to Assistant GM about this sheet, asked on the tap and not before. The sheet steps aside first. */
const AskGmButton = ({ prompt, context, label, className }: { prompt: string; context: AsgmContext; label: string; className?: string }) => {
  const { close } = useSheet()
  const gm = useGmReach()
  if (!gm.control) return null
  return (
    <button
      type="button"
      disabled={!gm.ok}
      onClick={() => {
        close()
        gm.control.open({ prompt, context, send: true })
      }}
      title={gm.ok ? `Ask Assistant GM: “${prompt}”` : (gm.note ?? undefined)}
      aria-label={`${label}: ${prompt}`}
      className={cx(GM_BUTTON, className)}
    >
      <GmLabel>{label}</GmLabel>
    </button>
  )
}

const names = (ids: string[], nm: (id: string) => string) => ids.map(nm).join(' + ')

/** One offer: what goes, what comes, whether they take it, what it does for you, and why it was picked. */
const OfferCard = ({ pick, target, onOpen, open }: { pick: TradeForPick; target: string; onOpen: (deal: Deal) => void; open: readonly Pick<DockTrade, 'id' | 'deal' | 'touched' | 'label'>[] }) => {
  const { data, analysis, models } = useFantasy()
  const { idea, read } = pick
  const me = analysis.myRosterId!
  const players = data.players
  const nm = (id: string) => players[id]?.name ?? id
  const team = analysis.teamById[idea.partnerId]?.name ?? 'them'
  const tone = bandTone(read.band)
  // With the FAAB the read assumed you add (TradeCard shows it the same way), so the builder prices what the card shows.
  const faab = read.faab != null && models.faab && data.tradeFaab ? read.faab : null
  const deal = useMemo<Deal>(() => offerDeal(me, idea, faab), [me, idea, faab])
  const outcome = startOutcome(open, deal)
  const summary = dealSummary(deal, me, (t) => analysis.teamById[t]?.name ?? `#${t}`)
  const roles = pick.roles.map((r) => ROLE_LABEL[r]).join(' · ')
  const who = (id: string) => (
    <li key={id} className="flex min-w-0 items-center justify-between gap-2">
      <PlayerName player={players[id]} id={id} size={22} className="min-w-0" />
      <span className="num shrink-0 text-[12px] text-ff-text2" title="Projected points a week, rest of season">
        {fmt(analysis.horizon.perWeek[id])}
        <span className="ml-0.5 font-mono text-[9.5px] text-ff-muted">/wk</span>
      </span>
    </li>
  )
  const extra = idea.get.filter((x) => x !== target)
  return (
    <article aria-label={`${roles}: send ${sendText(idea.give, nm, faab)} for ${names(idea.get, nm)}`} className="min-w-0 border border-ff-line bg-ff-panel">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-ff-line px-3 py-2">
        <span className="ff-label min-w-0 !text-ff-accent">{roles}</span>
        <span className="flex shrink-0 items-center gap-2" title={`${read.index} in 100 that ${team} accepts: their gain, how it looks to them, how often they trade`}>
          <span aria-hidden className="block h-1 w-10 bg-ff-text/10">
            <span className={cx('block h-full', TONE_BAR[tone])} style={{ width: `${Math.max(4, read.index)}%` }} />
          </span>
          <span className={cx('num text-[13px] font-medium', TONE_TEXT[tone])}>{read.index}%</span>
          <span className="font-mono text-[10.5px] text-ff-muted">{read.band}</span>
        </span>
      </header>
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2 gap-y-2 px-3 py-2.5">
        <div className="ff-label pt-1">Send</div>
        <ul className="min-w-0 space-y-1.5">
          {idea.give.map(who)}
          {faab != null && (
            <li className="flex min-w-0 items-center gap-2" title="FAAB that makes the deal look fair to them without adding a player">
              <span aria-hidden className="flex h-[22px] w-[22px] shrink-0 items-center justify-center border border-ff-line bg-ff-sunken font-mono text-[11px] text-ff-text2">
                $
              </span>
              <span className="min-w-0 leading-tight">
                <span className="num block text-[13px] text-ff-text">+ ${faab} FAAB</span>
                <span className="block truncate font-mono text-[10px] text-ff-muted">evens it; you have ${models.faab?.remaining[me] ?? 0}</span>
              </span>
            </li>
          )}
        </ul>
        <div className="ff-label pt-1">Get</div>
        <ul className="min-w-0 space-y-1.5">{[target, ...extra].map(who)}</ul>
      </div>
      <div className="border-t border-ff-line px-3 py-2 text-[12.5px] leading-snug">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-ff-text2">
            Your lineup{' '}
            <span className={cx('num font-medium', idea.myGain > 0.05 ? 'text-ff-pos' : idea.myGain < -0.05 ? 'text-ff-neg' : 'text-ff-text')}>{fmtSigned(idea.myGain, 1)}</span>
            <span className="font-mono text-[10px] text-ff-muted">/wk</span>
          </span>
          <span className="font-mono text-[10.5px] text-ff-muted">
            better {idea.weeksBetter} of {idea.weeks} wks
          </span>
        </p>
        <p className="mt-1 text-pretty text-ff-text2">
          <span aria-hidden className={cx('mr-1 font-mono font-semibold', pick.why.sign === '+' ? 'text-ff-pos' : pick.why.sign === '−' ? 'text-ff-neg' : 'text-ff-muted')}>
            {pick.why.sign}
          </span>
          <span className="sr-only">{pick.why.sign === '+' ? 'For it: ' : pick.why.sign === '−' ? 'Against it: ' : ''}</span>
          {pick.why.text}
        </p>
      </div>
      {outcome.kind === 'same' && <p className="border-t border-ff-line px-3 py-1.5 font-mono text-[10.5px] text-ff-muted">Already in the builder as Trade {outcome.trade.label}</p>}
      <footer className="flex items-center gap-2 border-t border-ff-line px-3 py-2">
        <AskGmButton
          label="Ask GM"
          prompt={offerPrompt({ idea, read: { ...read, faab } }, team, nm)}
          context={{ view: 'sheet/trade-for', label: `Offer: ${summary}`, focus: { kind: 'trade', deal, label: summary } }}
          className="max-md:flex-1"
        />
        <Button variant="soft" className="flex-1 max-md:h-11 md:ml-auto md:flex-none" onClick={() => onOpen(deal)} title={outcome.kind === 'same' ? `Brings up Trade ${outcome.trade.label}, where this offer is already open` : outcome.kind === 'replace' ? `Opens in the builder, in place of Trade ${outcome.trade.label} (you can undo)` : 'Opens in the trade builder, priced, at the review'}>
          <BuildIcon size={13} />
          {outcome.kind === 'same' ? `Go to Trade ${outcome.trade.label}` : 'Open in builder'}
        </Button>
      </footer>
    </article>
  )
}

/** While the engine prices his deals the first time: the cards' outline, so nothing jumps when they land. */
const Skeleton = () => (
  <div className="space-y-3" aria-hidden>
    {[0, 1, 2].map((i) => (
      <div key={i} className="border border-ff-line bg-ff-panel">
        <div className="flex items-center justify-between border-b border-ff-line px-3 py-2.5">
          <span className="ff-breathe block h-2.5 w-20 bg-ff-line" />
          <span className="ff-breathe block h-2.5 w-24 bg-ff-line" />
        </div>
        <div className="space-y-2.5 px-3 py-3">
          <span className="ff-breathe block h-[22px] w-3/4 bg-ff-sunken" />
          <span className="ff-breathe block h-[22px] w-2/3 bg-ff-sunken" />
        </div>
        <div className="border-t border-ff-line px-3 py-2.5">
          <span className="ff-breathe block h-2.5 w-1/2 bg-ff-line" />
        </div>
        <div className="flex gap-2 border-t border-ff-line px-3 py-2">
          <span className="ff-breathe block h-11 flex-1 bg-ff-sunken md:h-8 md:max-w-[96px]" />
          <span className="ff-breathe block h-11 flex-1 bg-ff-sunken md:ml-auto md:h-8 md:max-w-[140px] md:flex-none md:basis-[140px]" />
        </div>
      </div>
    ))}
  </div>
)

/** A notice at the top of the sheet: the player moved, the deadline passed, the dock is full. */
const Note = ({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'warn' }) => (
  <p className={cx('border-b border-ff-line px-4 py-2 text-[12px] leading-snug text-pretty', tone === 'warn' ? 'bg-ff-warn/[0.07] text-ff-text' : 'bg-ff-sunken text-ff-text2')}>{children}</p>
)

/** Offers for a player on another roster. `owner` is the team that had him when the sheet opened. */
const TradeForSheet = ({ id, owner }: { id: string; owner: number }) => {
  const { data, analysis } = useFantasy()
  const { close, back } = useSheet()
  const dock = useTradeDock()
  const open = useOpenTrades()
  const readOf = useTradeRead()
  const me = analysis.myRosterId
  const p = data.players[id]
  // Where he is now: a reload since the sheet opened may have moved him.
  const now = analysis.rosteredBy[id] ?? null
  const status: 'ok' | 'moved' | 'mine' | 'gone' | 'spectator' = me == null || !dock ? 'spectator' : now == null ? 'gone' : now === me ? 'mine' : now !== owner ? 'moved' : 'ok'
  const partner = now != null && now !== me ? now : owner
  const team = analysis.teamById[partner]?.name ?? 'their team'
  const { ideas, failed, retry } = useTradeForIdeas(id, status === 'ok' || status === 'moved')
  const plan = useMemo(() => (ideas ? pickTradeFor(ideas.map((idea) => ({ idea, read: readOf(idea) }))) : null), [ideas, readOf])
  const need = analysis.needs[partner]?.worstPos
  const market = analysis.market[id]
  const perWeek = analysis.horizon.perWeek[id]
  const deadline = Number(data.league.settings?.trade_deadline ?? 0)
  const week = data.horizon[0]?.week ?? data.state.week
  const pastDeadline = !!deadline && week > deadline
  // Him in "you get", his team set: what is left is choosing what to send, on your roster's tab.
  const ownDeal = useMemo(() => (me != null ? dealFromIdea(me, partner, [], [id]) : null), [me, partner, id])
  if (!p) return null

  const picks = plan?.picks ?? []
  // At the limit of open trades, a new one replaces the least recently touched (with an undo in the builder). Read
  // per deal: an offer already open is brought up, not opened again, and replaces nothing.
  const outcomes = [...picks.map((k) => offerDeal(me ?? -1, k.idea, k.read.faab)), ...(ownDeal ? [ownDeal] : [])].map((d) => startOutcome(open, d))
  const replaced = outcomes.find((o) => o.kind === 'replace')?.trade ?? null
  const ownOutcome = ownDeal ? startOutcome(open, ownDeal) : null

  const openDeal = (deal: Deal) => {
    close()
    dock?.open(deal, 'review')
  }
  const buildOwn = () => {
    if (me == null || !ownDeal) return
    close()
    dock?.open(ownDeal, 'pick', me)
  }
  const ownTitle = `Opens the builder with ${p.name} coming to you from ${team}: pick what to send${ownOutcome?.kind === 'replace' ? `. Replaces Trade ${ownOutcome.trade.label} (you can undo)` : ownOutcome?.kind === 'same' ? `. Brings up Trade ${ownOutcome.trade.label}` : ''}`
  const nm = (x: string) => data.players[x]?.name ?? x
  const askPrompt = plan ? pickPrompt(p.name, team, plan, nm) : ''
  const gmContext: AsgmContext = { view: 'sheet/trade-for', label: `Trade for ${p.name}`, focus: { kind: 'player', id, label: p.name } }
  const empty = plan?.empty ?? null
  const live = status === 'ok' || status === 'moved'

  return (
    <SheetContent>
      <SheetHeader
        lead={<PlayerAvatar id={id} player={p} size={48} />}
        eyebrow={
          <>
            <span className="ff-label !text-ff-accent">Trade for</span>
            <PosTag pos={p.pos} />
            <span>{p.team ?? 'FA'}</span>
            {p.injury && <Badge tone={isOut(p.injury) ? 'neg' : 'warn'}>{p.injury}</Badge>}
          </>
        }
        title={p.name}
        sub={live ? <TeamName id={partner} size={14} /> : <span>{status === 'mine' ? 'On your roster' : status === 'gone' ? 'Free agent' : ''}</span>}
      />
      <SheetBody>
        {/* His numbers scroll with the offers: only the header stays, so a short screen (or 200% zoom) keeps room for them. */}
        {live && (
          <dl className="grid grid-cols-3 divide-x divide-ff-line border-y border-ff-line">
            <div className="min-w-0 px-4 py-2">
              <dt className="ff-label truncate">Proj / wk</dt>
              <dd className="num mt-0.5 text-[16px] font-medium text-ff-text">{fmt(perWeek)}</dd>
            </div>
            <div className="min-w-0 px-4 py-2">
              <dt className="ff-label truncate" title="Points a week over a waiver pickup">
                Value
              </dt>
              <dd className={cx('num mt-0.5 text-[16px] font-medium', market != null && market > 0 ? 'text-ff-pos' : 'text-ff-text')}>{market != null ? fmtSigned(market, 1) : '–'}</dd>
            </div>
            <div className="min-w-0 px-4 py-2">
              <dt className="ff-label truncate" title={`The position ${team} most needs`}>
                They need
              </dt>
              <dd className="num mt-0.5 text-[16px] font-medium text-ff-text">{need ?? '–'}</dd>
            </div>
          </dl>
        )}

        {status === 'moved' && (
          <Note tone="warn">
            He’s moved to <span className="font-medium">{team}</span> since this opened. These offers are to them.
          </Note>
        )}
        {live && pastDeadline && <Note tone="warn">The trade deadline (week {deadline}) has passed. These are for reference.</Note>}
        {live && replaced && (
          <Note>
            The builder holds {open.length} trades at most: opening a new one here replaces Trade {replaced.label} ({dealSummary(replaced.deal, me!, (t) => analysis.teamById[t]?.name ?? `#${t}`)}), with an undo.
          </Note>
        )}

        {status === 'mine' || status === 'gone' || status === 'spectator' ? (
          <div className="px-4 py-6">
            <p className="text-[14px] font-medium text-ff-text">{status === 'mine' ? 'He’s on your roster now.' : status === 'gone' ? 'He’s a free agent now.' : 'You don’t have a team in this league.'}</p>
            <p className="mt-1 text-[12.5px] leading-snug text-pretty text-ff-text2">
              {status === 'mine'
                ? 'He joined your team since this opened, so there’s no one to trade with.'
                : status === 'gone'
                  ? `${team} dropped him since this opened. No trade needed: he can be claimed.`
                  : 'Trades are built from your roster, and this league has none of yours.'}
            </p>
            {back && (
              <Button className="mt-4 max-md:h-11" onClick={back}>
                Back to {lastName(p.name)}
              </Button>
            )}
          </div>
        ) : (
          <section aria-labelledby="tf-offers" aria-busy={!plan && !failed} className="px-4 py-3">
            <div className="mb-2.5 flex items-baseline justify-between gap-3">
              <h3 id="tf-offers" className="ff-label">
                {picks.length ? `${picks.length === 3 ? 'Three' : picks.length === 2 ? 'Two' : 'One'} offer${picks.length === 1 ? '' : 's'} from your roster` : 'Offers from your roster'}
              </h3>
              {plan && plan.priced > 0 && <span className="shrink-0 font-mono text-[10.5px] text-ff-muted">{plan.priced} priced</span>}
            </div>
            {/* "Likeliest" is only relative: when even the best chance is slim, say so before the cards. */}
            {plan && !empty && Math.max(...picks.map((k) => k.read.index)) < 35 && (
              <p className="mb-3 text-[12px] leading-snug text-pretty text-ff-text2">
                All long shots: the best chance is {Math.max(...picks.map((k) => k.read.index))} in 100. {team} would need talking into any of these.
              </p>
            )}
            {/* Always there, so what it says next is announced: pricing, then what came of it. */}
            <p className="sr-only" role="status">
              {failed ? 'Unable to price offers.' : !plan ? `Pricing offers for ${p.name}…` : empty ? 'No offer to suggest.' : `${picks.length} offer${picks.length === 1 ? '' : 's'} ready.`}
            </p>
            {failed ? (
              <div className="border border-ff-line bg-ff-sunken/50 px-3 py-3">
                <p className="text-[13.5px] font-medium text-ff-text">Unable to price offers for him</p>
                <p className="mt-1 text-[12.5px] leading-snug text-pretty text-ff-text2">Something in the pricing failed. Try again, or build an offer yourself.</p>
                <Button className="mt-3 max-md:h-11 max-md:w-full" onClick={retry}>
                  Try again
                </Button>
              </div>
            ) : !plan ? (
              <Skeleton />
            ) : empty ? (
              <div className="border border-ff-line bg-ff-sunken/50 px-3 py-3">
                <p className="text-[13.5px] font-medium text-ff-text">No offer to suggest</p>
                <p className="mt-1 text-[12.5px] leading-snug text-pretty text-ff-text2">{EMPTY_TEXT[empty].you(team)}</p>
                <p className="mt-1 text-[12.5px] leading-snug text-pretty text-ff-text2">Build one yourself to see how it reads, or ask Assistant GM what it would take.</p>
                <AskGmButton label="Ask GM" prompt={askPrompt} context={gmContext} className="mt-3 max-md:w-full" />
              </div>
            ) : (
              <ol className="space-y-3">
                {picks.map((k) => (
                  <li key={`${k.idea.give.join(',')}>${k.idea.get.join(',')}`}>
                    <OfferCard pick={k} target={id} onOpen={openDeal} open={open} />
                  </li>
                ))}
              </ol>
            )}
            {plan && !empty && picks.length < 3 && (
              <p className="mt-3 text-[12px] leading-snug text-pretty text-ff-muted">{fewerNote(picks.length, plan.priced, team)}</p>
            )}
          </section>
        )}
      </SheetBody>

      {live && (
        <SheetFooter>
          <GmNote />
          <div className="flex items-center gap-2 md:justify-end">
            {plan && !empty && picks.length > 1 && <AskGmButton label="Ask GM to pick" prompt={askPrompt} context={gmContext} className="flex-1 md:flex-none" />}
            {/* With nothing to suggest, building one is what the sheet is for: the one Aqua action. */}
            {empty || failed ? (
              <button type="button" onClick={buildOwn} className="ff-aqua ff-aqua-fab flex-1 md:!h-9 md:flex-none md:!text-[13px]" title={ownTitle}>
                <BuildIcon size={13} />
                Build your own
              </button>
            ) : (
              <Button className="flex-1 max-md:h-11 md:flex-none" onClick={buildOwn} title={ownTitle}>
                Build your own
              </Button>
            )}
          </div>
        </SheetFooter>
      )}
    </SheetContent>
  )
}

/** The cost of asking, or why the GM can't be asked, over the footer's buttons. */
const GmNote = () => {
  const gm = useGmReach()
  if (!gm.note) return null
  // On a short screen (a phone on its side, 200% zoom) the cost line gives its room to the offers; a reason the GM
  // can't be asked stays.
  return <p className={cx('mb-2 text-[11px] leading-snug', gm.ok ? 'text-ff-muted [@media(max-height:520px)]:hidden' : 'text-ff-warn')}>{gm.note}</p>
}

export default TradeForSheet
