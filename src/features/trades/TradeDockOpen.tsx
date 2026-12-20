import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { dealActive, dealSummary } from '@/engine/deal'
import * as dock from './lib/dock'
import { MAX_TRADES, type DockStep, type DockTrade } from './lib/dock'
import { feedback } from '@/shared/lib/feedback'
import { HapticSwitch, useModal, CLOSE, Glyph, byKeyboard, cx, motionMs, useMedia } from '@/shared/ds'
import { useFantasy } from '@/shared/store/fantasy'
import { belowViewport } from '@/shared/ds/deviceFit'
import SwipeSheet, { type SwipeSheetHandle } from '@/shared/ds/SwipeSheet'
import TradeBuilder, { BuilderHeader } from './TradeBuilder'
import { useDealPricing, type DealUpdate } from '@/shared/hooks/dealRead'
import { CompareToggle } from './useCompare'
import { ShareTradeButton } from '@/features/share/TradeShareButton'
import { useAsgmContext } from '@/features/assistant/AsgmProvider'
import type { HostProps } from './TradeDock'

// The trade open in the dock (src/features/trades/TradeDock): the builder in a sheet from the bottom on a phone, a large dialog
// on a wide screen. Apart from the dock, so the builder loads when a trade is opened (or in idle time before), not
// with the page.

type OpenProps = HostProps & { trade: DockTrade }

/** The trade showing, in the builder. Keyed by trade: switching trades starts its pricing and pickers afresh. */
const Body = ({ state, set, api, trade, layout, titleId, onMinimize, onClose }: OpenProps & { layout: 'steps' | 'split'; titleId: string; onMinimize: () => void; onClose: () => void }) => {
  const { analysis } = useFantasy('analysis')
  const me = analysis.myRosterId!
  const name = (t: number) => analysis.teamById[t]?.name ?? `#${t}`
  const id = trade.id
  const update: DealUpdate = useCallback((fn) => set((s) => dock.editTrade(s, id, fn)), [set, id])
  const setStep = useCallback((step: DockStep) => set((s) => dock.setTradeStep(s, id, step)), [set, id])
  const setView = useCallback((view: number) => set((s) => dock.setTradeView(s, id, view)), [set, id])
  const clear = useCallback(() => set((s) => dock.clearTrade(s, id)), [set, id])
  const undo = () => set(dock.undoDock)
  const dismiss = () => set(dock.dismissUndo)
  const pricing = useDealPricing(trade.deal, true)
  // The trade on screen is what Assistant GM is asked about, while it has anything in it.
  const line = dealSummary(trade.deal, me, name)
  useAsgmContext(dealActive(trade.deal) ? { view: 'trades/builder', label: `Trade builder: ${line}`, focus: { kind: 'trade', deal: trade.deal, label: line } } : { view: 'trades/builder', label: 'Trade builder' })
  const u = state.undo
  // In the builder: undo the replace or the clear this trade just had, or (opened empty) bring back the trade last
  // discarded.
  const notice = !u ? null : u.kind === 'replaced' && u.by === id ? (
    <UndoNotice text={`${MAX_TRADES} trades at most: replaced`} detail={dealSummary(u.trade.deal, me, name)} action="Undo" onAction={undo} onDismiss={dismiss} />
  ) : u.kind === 'cleared' && u.trade.id === id ? (
    <UndoNotice text="Players cleared" detail={null} action="Undo" onAction={undo} onDismiss={dismiss} />
  ) : u.kind === 'discarded' && !dealActive(trade.deal) ? (
    <UndoNotice text="Discarded trade" detail={dealSummary(u.trade.deal, me, name)} action="Restore" onAction={undo} onDismiss={dismiss} />
  ) : null
  // Every open trade by its number, for the header's switcher.
  const tabs = useMemo(
    () => (state.trades.length > 1 ? [...state.trades].sort((a, b) => a.label - b.label).map((t) => ({ id: t.id, label: t.label, line: dealSummary(t.deal, me, name), current: t.id === id })) : null),
    [state.trades, id, me], // eslint-disable-line react-hooks/exhaustive-deps
  )
  // The lineup figure has places of its own (the tray, the verdict, the minimized card), so the header's line
  // leaves it out rather than have it cut off.
  return (
    <TradeBuilder
      deal={trade.deal}
      update={update}
      pricing={pricing}
      step={trade.step}
      setStep={setStep}
      view={trade.view}
      setView={setView}
      layout={layout}
      onClear={clear}
      reviewAction={<CompareToggle deal={trade.deal} tradeId={id} size="lg" className="md:hidden" />}
      onAsk={onMinimize}
      header={
        <>
          <BuilderHeader
            titleId={titleId}
            summary={dealSummary(trade.deal, me, name)}
            tabs={tabs}
            onSwitch={api.openTrade}
            actions={
              <>
                <ShareTradeButton deal={trade.deal} variant="icon" />
                <CompareToggle deal={trade.deal} tradeId={id} className="max-md:hidden" />
              </>
            }
            onNew={() => api.open()}
            onMinimize={onMinimize}
            onClose={onClose}
          />
          <NoticeSlot>{notice}</NoticeSlot>
        </>
      }
    />
  )
}

/**
 * Where the undo strip sits: it opens by its height and folds away the same way (ff-reveal-y, 160ms), so the builder
 * under it moves instead of jumping 44px. While it folds it keeps showing the notice it had, and leaves the tab order.
 */
const NoticeSlot = ({ children }: { children: ReactNode }) => {
  const last = useRef<ReactNode>(null)
  if (children) last.current = children
  return (
    <div className={cx('ff-reveal-y shrink-0', !!children && 'is-open')}>
      <div inert={!children}>{children ?? last.current}</div>
    </div>
  )
}

/** A strip under the builder's header: what just happened, the way back, and × to let it be. */
const UndoNotice = ({ text, detail, action, onAction, onDismiss }: { text: string; detail: string | null; action: string; onAction: () => void; onDismiss: () => void }) => (
  <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-ff-line bg-ff-sunken ps-3 md:ps-4">
    <p className="min-w-0 flex-1 truncate text-12.5 text-ff-text2">
      <span className="text-ff-text">{text}</span>
      {detail && <span className="font-mono text-11 text-ff-muted"> · {detail}</span>}
    </p>
    <button type="button" onClick={() => (feedback.undo(), onAction())} className="transition-colors h-ctl-lg shrink-0 px-3 text-13 font-medium text-ff-accent hover:bg-ff-raised">
      {action}
      <HapticSwitch />
    </button>
    <button type="button" onClick={onDismiss} aria-label="Dismiss" title="Dismiss" className="transition-colors flex h-ctl-lg w-ctl-lg shrink-0 items-center justify-center border-s border-ff-line text-ff-muted hover:bg-ff-raised hover:text-ff-text">
      <Glyph d={CLOSE} size={12} />
    </button>
  </div>
)

/** Phones: a tall sheet from the bottom. Swiping it down (or tapping above it) minimizes; × closes. */
const PhoneSheet = (props: OpenProps) => {
  const { api, trade } = props
  const swipe = useRef<SwipeSheetHandle>(null)
  const panel = useRef<HTMLDivElement>(null)
  // What the slide away is for: a swipe or a tap outside minimizes, × closes.
  const intent = useRef<'min' | 'close'>('min')
  const leave = (why: 'min' | 'close') => {
    intent.current = why
    if (swipe.current) swipe.current.dismiss()
    else if (why === 'close') api.close()
    else api.minimize()
  }
  // × pressed, then the sheet caught and pulled back up: once it rests fully open again, the next slide away is a
  // swipe again, so it minimizes rather than carrying out the close the pull cancelled.
  useEffect(() => {
    const el = panel.current
    if (!el) return
    // Under Safari's toolbar the sheet runs below the viewport: that strip counts as on screen.
    const io = new IntersectionObserver(([e]) => e.intersectionRatio >= 0.99 && (intent.current = 'min'), { threshold: 0.99, rootMargin: `0px 0px ${belowViewport()}px 0px` })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useModal(panel, () => leave('min'))
  const titleId = useId()
  return (
    <SwipeSheet
      ref={swipe}
      side="bottom"
      fit="square"
      className="z-45"
      onDismissed={() => (intent.current === 'close' ? api.close() : api.minimize())}
      backdropClassName="bg-black/45"
      panelRef={panel}
      panelProps={{ role: 'dialog', 'aria-modal': true, 'aria-labelledby': titleId, tabIndex: -1 }}
      panelClassName="ff-sq-foot flex h-[calc(var(--ff-rd-h)-40px)] w-full flex-col border-t border-ff-line2 bg-ff-panel shadow-[0_-8px_40px_rgba(0,0,0,0.35)] outline-hidden"
    >
      <div className="flex h-3 shrink-0 items-end justify-center" aria-hidden>
        <span className="h-1 w-10 bg-ff-line2" />
      </div>
      <Body key={trade.id} {...props} layout="steps" titleId={titleId} onMinimize={() => leave('min')} onClose={() => leave('close')} />
    </SwipeSheet>
  )
}

/** Wide screens: a large dialog over the page. Minimizing shrinks it toward the corner cards it joins. */
const DesktopDialog = (props: OpenProps) => {
  const { api, trade } = props
  // Wide enough for Pick and Review side by side.
  const wide = useMedia('(min-width: 1024px)')
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  // In like the other panels: a transition from the hidden state the first paint commits, at once from the keyboard.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const instant = byKeyboard()
    if (instant) el.setAttribute('data-instant', '')
    void el.offsetWidth
    el.setAttribute('data-open', '')
    if (!instant) return
    void el.offsetWidth
    el.removeAttribute('data-instant')
  }, [])
  const leave = (why: 'min' | 'close') => {
    const el = root.current
    if (!el || byKeyboard()) return why === 'min' ? api.minimize() : api.close()
    if (el.dataset.leaving) return
    el.removeAttribute('data-open')
    el.dataset.leaving = why
    timer.current = window.setTimeout(() => (why === 'min' ? api.minimize() : api.close()), motionMs('reveal'))
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useModal(panel, () => leave('min'))
  const titleId = useId()
  return (
    <div ref={root} className="tb-dialog-root fixed inset-0 z-45 flex items-center justify-center p-4 lg:p-6" role="presentation">
      <div className="tb-scrim absolute inset-0 bg-black/45" onClick={() => leave('min')} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          'tb-dialog relative flex max-h-[900px] size-full flex-col border border-ff-line2 bg-ff-panel shadow-[0_24px_80px_-12px_rgba(0,0,0,0.5)] outline-hidden',
          wide ? 'max-w-[1240px]' : 'max-w-[680px]',
        )}
      >
        <Body key={trade.id} {...props} layout={wide ? 'split' : 'steps'} titleId={titleId} onMinimize={() => leave('min')} onClose={() => leave('close')} />
      </div>
    </div>
  )
}


/** Whichever fits: the phone's sheet or the wide screen's dialog. */
const TradeDockOpen = ({ phone, ...props }: OpenProps & { phone: boolean }) => {
  // Heard as the builder opens and as it closes or minimizes; a discard's own cue (src/shared/lib/feedback, warn) covers its close.
  useEffect(() => {
    feedback.open()
    return () => void feedback.close()
  }, [])
  return phone ? <PhoneSheet {...props} /> : <DesktopDialog {...props} />
}

export default TradeDockOpen
