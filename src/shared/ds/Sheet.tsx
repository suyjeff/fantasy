import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import SwipeSheet, { type SwipeSheetHandle } from './SwipeSheet'
import { lockScroll } from './scrollLock'
import { cx } from './cx'
import { byKeyboard, motionMs, usePhone } from './hooks'
import { ChevronIcon } from './icons'

/**
 * A modal panel's manners, shared by the sheets and the trade builder: focus moves into it, Tab stays inside, Escape
 * asks it to go (out of a field first, and an open menu closes itself first), nothing behind it scrolls, and focus
 * goes back where it was when it closes. A modal opened over it (another sheet, the command palette) keeps its own
 * keys. Set up once, on mount; `panel` is read at each key press, so a panel that swaps element still works.
 */
export const useModal = (panel: React.RefObject<HTMLElement | null>, onEscape: () => void) => {
  const esc = useRef(onEscape)
  esc.current = onEscape
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const own = panel.current
    // No scroll on focus: on phones it would cut short the sheet's entrance, which is itself a scroll.
    own?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      const el = panel.current
      if (!el) return
      const t = e.target as HTMLElement | null
      if (t && !el.contains(t) && t.closest?.('[aria-modal="true"]')) return
      if (e.key === 'Escape') {
        if (e.defaultPrevented || t?.closest?.('[role="combobox"][aria-expanded="true"]')) return
        // In a field, Escape leaves the field; a second press closes.
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
          t.blur()
          el.focus({ preventScroll: true })
        } else esc.current()
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (e.key !== 'Tab') return
      // <summary> too: a disclosure ("How it is priced") is a stop of its own.
      const focusable = [...el.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter(
        (x) => !x.hasAttribute('disabled') && x.offsetParent !== null && x.tabIndex >= 0,
      )
      if (!focusable.length) return e.preventDefault()
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === el)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && at === last) {
        e.preventDefault()
        first.focus()
      } else if (!el.contains(at)) {
        e.preventDefault()
        first.focus()
      }
    }
    // Captured first, so Escape here never also closes a menu or drawer behind.
    window.addEventListener('keydown', onKey, true)
    const unlock = lockScroll()
    return () => {
      window.removeEventListener('keydown', onKey, true)
      unlock()
      // Back to where it was, unless focus has since gone somewhere else on purpose (the command palette, opened
      // while this one was sliding away).
      const at = document.activeElement
      if ((!at || at === document.body || own?.contains(at)) && back?.isConnected) back.focus({ preventScroll: true })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * How a panel arrives on a wide screen: a transition from the hidden state the first paint commits to `data-open` on
 * `root`, so closing before it has arrived turns it around from where it is. From the keyboard it appears at once.
 */
export const useEnter = (root: React.RefObject<HTMLElement | null>, phone = false) =>
  useLayoutEffect(() => {
    const el = root.current
    if (phone || !el) return
    const instant = byKeyboard()
    if (instant) el.setAttribute('data-instant', '')
    void el.offsetWidth
    el.setAttribute('data-open', '')
    if (!instant) return
    // Commit the open state with no transition, then let later changes (a close by pointer) animate again.
    void el.offsetWidth
    el.removeAttribute('data-instant')
  }, [phone]) // eslint-disable-line react-hooks/exhaustive-deps

/**
 * How a panel arrives (useEnter) and leaves, shared by the sheets and the settings dialog. Wide screens: `close`
 * swaps `data-open` for `data-closing`, waits out the exit (the `exit` duration token, which the CSS uses too), then
 * reports back; the panel stops taking clicks as it goes.
 * Phones: the swipe sheet slides away, then reports back. `stay` cancels a close in progress (something opened while
 * it was leaving: stay, turn around, and show that). Closed from the keyboard, it goes at once.
 */
export const useLeave = (root: React.RefObject<HTMLElement | null>, onClose: () => void, exit: 'reveal' | 'panel', phone: boolean, swipe: React.RefObject<SwipeSheetHandle | null>) => {
  const leaving = useRef<number | null>(null)
  const done = useRef(onClose)
  done.current = onClose
  useEnter(root, phone)
  useEffect(() => () => window.clearTimeout(leaving.current ?? undefined), [])
  const close = () => {
    if (phone) return swipe.current ? swipe.current.dismiss() : onClose()
    const el = root.current
    if (leaving.current != null) return
    if (!el || byKeyboard()) return onClose()
    el.removeAttribute('data-open')
    el.setAttribute('data-closing', '')
    leaving.current = window.setTimeout(() => done.current(), motionMs(exit))
  }
  const stay = () => {
    const el = root.current
    if (leaving.current == null || !el) return
    window.clearTimeout(leaving.current)
    leaving.current = null
    el.removeAttribute('data-closing')
    el.setAttribute('data-open', '')
  }
  return { close, stay }
}

/**
 * A detail sheet over the page: from the right on wide screens, from the bottom (swipe down to close) on phones.
 * Escape closes it, Tab stays inside, the page behind holds still, and focus returns to where it was. Another
 * sheet opened from inside it stacks on top and keeps its own keys.
 */
const Sheet = ({
  label,
  onClose,
  width = 460,
  contentKey,
  children,
}: {
  label: string
  onClose: () => void
  width?: number
  /** What the sheet is showing. A new key swaps the content in place and takes focus to it. */
  contentKey?: string
  children: (api: { close: () => void; phone: boolean }) => ReactNode
}) => {
  const panel = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const phone = usePhone()
  const swipe = useRef<SwipeSheetHandle>(null)
  // Wide screens slide out the way they came in, then report back; phones slide the sheet away first.
  const { close: leave, stay } = useLeave(root, onClose, 'panel', phone, swipe)
  const close = useRef(leave)
  close.current = leave

  useModal(panel, () => close.current())

  // One sheet at a time: opening another from inside swaps the content in the same panel.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    stay()
    panel.current?.focus({ preventScroll: true })
    panel.current?.querySelector('.ff-scroll')?.scrollTo({ top: 0 })
  }, [contentKey])

  // data-sheet marks both panels (side and bottom), so content can take the sheet's inset in either.
  const dialog = { role: 'dialog', 'aria-modal': true, 'aria-label': label, tabIndex: -1, 'data-sheet': '' } as const
  const body = children({ close: () => close.current(), phone })

  if (phone)
    return (
      <SwipeSheet
        ref={swipe}
        side="bottom"
        fit="device"
        className="z-50"
        onDismissed={onClose}
        backdropClassName="bg-black/45"
        panelRef={panel}
        panelProps={dialog}
        panelClassName="ff-rd-foot flex max-h-[calc(var(--ff-rd-h)-12dvh)] w-full flex-col bg-ff-panel outline-hidden"
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 bg-ff-line2" aria-hidden />
        {body}
      </SwipeSheet>
    )

  return (
    <div ref={root} className="ff-sheet-root fixed inset-0 z-50" role="presentation">
      <div className="ff-scrim absolute inset-0 bg-black/45" onClick={() => close.current()} />
      <div
        ref={panel}
        {...dialog}
        style={{ width }}
        className="ff-sheet absolute inset-y-0 inset-e-0 flex max-w-full flex-col border-s border-ff-line bg-ff-panel pr-[env(safe-area-inset-right)] shadow-[-12px_0_40px_rgba(0,0,0,0.3)] outline-hidden"
      >
        {body}
      </div>
    </div>
  )
}

/** The scrolling body under a sheet's header. On phones it chains its scroll to the sheet, so a swipe down from the top dismisses. */
export const SheetBody = ({ children }: { children: ReactNode }) => {
  const { phone } = useSheet()
  return (
    <div className={cx('ff-scroll min-h-0 flex-1 overflow-y-auto scrollbar-gutter-stable', phone ? 'overscroll-auto' : 'overscroll-contain')}>
      {children}
      <div className="h-4" />
    </div>
  )
}

/**
 * A sheet's action bar, pinned under its scrolling body where a thumb reaches it on a phone. The phone's sheet already
 * clears the home indicator (its own safe-area padding), so the bar needs no inset of its own.
 */
export const SheetFooter = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('shrink-0 border-t border-ff-line bg-ff-panel px-4 py-2.5', className)}>{children}</div>
)

/**
 * A titled block inside a sheet. Everything in a sheet sits on one inset (px-4), so left edges line up down the
 * page. `flush` lets a table run edge to edge for its rules; its first and last cells then take that inset
 * themselves (`pl-4!`, `pr-4!`), so the first column still lines up with the title.
 */
export const SheetSection = ({ title, children, aside, flush }: { title: string; children: ReactNode; aside?: ReactNode; flush?: boolean }) => (
  <section className="border-t border-ff-line px-4 py-3">
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h3 className="ff-label">{title}</h3>
      {aside && <span className="font-mono text-10.5 text-ff-muted">{aside}</span>}
    </div>
    {flush ? <div className="-mx-4">{children}</div> : children}
  </section>
)

/**
 * What a sheet's content needs from the host: close it, step back to what it showed before, whether it is a phone,
 * and how it got here (first opened, a step deeper, or a step back), which sets the way new content moves in.
 */
/** `dismiss` takes the sheet away at once, with no exit: for an action that puts another panel in its place (the trade
 *  builder), so the two never overlap and focus goes back to the sheet's opener before the new panel takes it. */
export type SheetNav = { close: () => void; dismiss?: () => void; back?: () => void; backLabel?: string; phone: boolean; step?: 'open' | 'push' | 'back' }
export const SheetNavContext = createContext<SheetNav>({ close: () => {}, phone: false })
export const useSheet = () => useContext(SheetNavContext)

/**
 * Back (when there is somewhere to go back to) and close, at a sheet header's trailing edge. Phones show no close
 * button: the sheet swipes down or taps away. The button stays for keyboard and screen-reader users, hidden until it
 * takes focus, and it takes no room in the header while hidden.
 */
export const SheetClose = () => {
  const { close, back, backLabel, phone } = useSheet()
  const closeButton = (
    <button
      onClick={close}
      className={cx('h-ctl-md px-2 font-mono text-11 text-ff-muted hover:bg-ff-raised hover:text-ff-text', phone && 'sr-only focus-visible:not-sr-only focus-visible:h-ctl-md focus-visible:px-2')}
      // The name carries the visible key, so voice control can say what it sees.
      aria-label={phone ? 'Close' : 'Esc, close'}
    >
      {phone ? 'Close' : 'ESC'}
    </button>
  )
  // Alone on a phone, the hidden button leaves the title the header's full width.
  if (phone && !back) return closeButton
  return (
    <span className="-me-1 -mt-1 flex shrink-0 items-center">
      {back && (
        <button onClick={back} className="inline-flex h-ctl-md max-w-[120px] items-center gap-1 px-2 font-mono text-11 text-ff-muted hover:bg-ff-raised hover:text-ff-text" title={backLabel ? `Back to ${backLabel}` : 'Back'}>
          <ChevronIcon dir="left" size={10} className="shrink-0" />
          <span className="truncate">{backLabel ?? 'Back'}</span>
        </button>
      )}
      {closeButton}
    </span>
  )
}

/** A sheet header's rows of tags and facts: every item one height, so a chip and a word sit level. */
const TAG_ROW = 'flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 leading-5 text-ff-muted *:h-5 *:py-0'

/** The mono line of facts over a sheet's title. */
export const SheetEyebrow = ({ children }: { children: ReactNode }) => <div className={cx(TAG_ROW, 'font-mono text-11')}>{children}</div>

/**
 * The top of every sheet: a square picture, then the facts, the title (wrapping, never cut) and a line of tags, with back
 * and close at the trailing edge. The square's side is 29% of the header's width, 64 to 96px; the text is at least as tall.
 */
export const SheetHeader = ({ lead, eyebrow, title, sub }: { lead?: ReactNode; eyebrow?: ReactNode; title: ReactNode; sub?: ReactNode }) => (
  <header className="flex items-start gap-3 px-4 py-3 [--lead:64px] @container sm:gap-4 sm:py-4 sm:[--lead:clamp(64px,22cqi,88px)]">
    {lead != null && <span className="flex aspect-square w-(--lead) shrink-0 items-center justify-center">{lead}</span>}
    <div className={cx('flex min-w-0 flex-1 items-start gap-2', lead != null && 'min-h-(--lead)')}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 self-center sm:gap-2">
        {eyebrow && <SheetEyebrow>{eyebrow}</SheetEyebrow>}
        <h2 className="text-pretty text-18 font-medium leading-[1.2] sm:text-20 tracking-[-0.015em] text-ff-text hyphens-auto wrap-anywhere">{title}</h2>
        {sub && <div className={cx(TAG_ROW, 'text-12')}>{sub}</div>}
      </div>
      <SheetClose />
    </div>
  </header>
)

/** Two teams' pictures in one square, corner to corner: the lead of a matchup's sheet. Give each a filling picture. */
export const PairLead = ({ a, b }: { a: ReactNode; b: ReactNode }) => (
  <span aria-hidden className="relative block size-full">
    <span className="absolute inset-s-0 top-0 size-[62%]">{a}</span>
    <span className="absolute bottom-0 inset-e-0 size-[62%] bg-ff-panel p-0.5">{b}</span>
  </span>
)

/**
 * A sheet's content, swapped in place. A step deeper comes in from the right and a step back from the left, like a
 * navigation stack; a first open just fades in under the sheet's own entrance.
 */
export const SheetContent = ({ children }: { children: ReactNode }) => {
  const { step } = useSheet()
  return <div className={cx(step === 'push' ? 'ff-step-push' : step === 'back' ? 'ff-step-back' : 'ff-fade-in', 'flex min-h-0 flex-1 flex-col')}>{children}</div>
}

export default Sheet
