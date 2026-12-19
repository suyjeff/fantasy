import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useFantasy } from '@/shared/store/fantasy'
import { useModal, byKeyboard, motionMs, motionToken, reducedMotion, useMedia, usePhone } from '@/shared/ds'
import SwipeSheet, { type SwipeSheetHandle } from '@/shared/ds/SwipeSheet'
import { useTradeDock } from '@/features/trades/TradeDock'
import type { AsgmChat as AsgmChatType } from './AsgmChat'
import { useAsgm, useAsgmContext, useAsgmControl } from './AsgmProvider'
import { sectionContext } from './contexts'
import { dynamic, fallback, retryOnce } from '@/shared/shell/lazyLoad'

// Where the conversation shows when it is not on its own page. Wide screens: a window floating in the bottom-right
// corner (above the trade dock's minimized cards when there are some), or, from 1440px, docked as a panel down the
// right side that the page moves over for (styles/fantasy.css, html[data-asgm-dock]); it is never laid over the page.
// Phones: a sheet from the bottom, nearly the screen's height, swiped down or tapped above to close, as the trade
// builder's is.

/** The conversation's code: its own chunk, fetched in idle time once the league is up (preloadAsgmChat) or when the GM
 *  first opens. The window, the dock and the sheet are drawn at once around it, so nothing moves when it lands. */
const loadChat = retryOnce(() => import('./AsgmChat').then((m) => m.AsgmChat))
export const preloadAsgmChat = () => loadChat().catch(() => {})
const AsgmChat = dynamic(loadChat, { loading: fallback() }) as typeof AsgmChatType

/** Give focus back where it came from when the GM goes, unless the reader has since put it somewhere on purpose. */
const useGiveBack = (panel: React.RefObject<HTMLElement | null>) => {
  const s = useAsgm()
  const opener = s.opener
  useEffect(
    () => () => {
      const at = document.activeElement
      if (at && at !== document.body && !panel.current?.contains(at)) return
      // The control that opened it, or else the GM's own button (whichever one is on screen).
      const back = opener.current?.isConnected && opener.current.offsetParent !== null ? opener.current : [...document.querySelectorAll<HTMLElement>('[data-asgm-trigger]')].find((x) => x.offsetParent !== null)
      back?.focus({ preventScroll: true })
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
}

/** Opened from the keyboard (G, the command palette, Enter on a button), the window and the dock appear at once, as
 *  every panel in the app does ([data-instant], styles/fantasy.css "Motion"); by pointer they arrive on the panel timing. */
const useInstant = () => useState(() => byKeyboard())[0] || undefined

/** Escape closes, from anywhere inside, unless something inside (a menu) takes it first. */
const useEscape = (panel: React.RefObject<HTMLElement | null>, close: () => void) => {
  const fn = useRef(close)
  fn.current = close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (!t || !panel.current?.contains(t) || t.closest('[role="combobox"][aria-expanded="true"], [aria-expanded="true"][aria-haspopup]')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]:not([data-asgm])')) return
      e.preventDefault()
      fn.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel])
}

const Float = ({ close, onDock, onExpand }: { close: () => void; onDock?: () => void; onExpand: () => void }) => {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const dock = useTradeDock()
  // Above the dock's minimized trade cards, which sit in this same corner.
  const lifted = dock && dock.mode !== 'open' && (dock.count > 0 || dock.toast)
  const roomy = useMedia('(min-width: 1024px)')
  const instant = useInstant()
  useGiveBack(panel)
  useEscape(panel, close)
  return (
    <div
      ref={panel}
      data-asgm=""
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      data-instant={instant}
      // Elevation by layered shadows and a ring, not a frame (styles/fantasy.css, .asgm-float).
      className="asgm-float fixed inset-e-4 z-33 flex w-[360px] max-w-[calc(100vw-32px)] flex-col bg-ff-panel lg:w-[400px]"
      // Never up into the page's 44px title row, where the GM's own button lives.
      // Under 1024px (a tablet, a narrow window) it is narrower and at most about two thirds of the height, so the
      // page it is talking about stays in view above and beside it; a full sheet there would hide the page entirely.
      style={{ bottom: lifted ? 88 : 16, height: `min(${roomy ? '660px' : '68dvh'}, calc(100dvh - ${(lifted ? 88 : 16) + 56}px))` }}
    >
      <AsgmChat variant="float" titleId={titleId} onClose={close} onDock={onDock} onExpand={onExpand} />
    </div>
  )
}

/** Makes or gives back the dock's room (`change`), laid out once, then slides the page from where it was drawn to its
 *  new place on the dock's own timing. Only a page narrower than its column moves sideways (a centred one, on a very
 *  wide screen); a page that fills it just takes its new width. */
const shiftPage = (change: () => void, ms: number, instant: boolean) => {
  const page = document.querySelector<HTMLElement>('[data-page]')
  const was = page?.getBoundingClientRect().left
  change()
  if (!page || was == null || instant || reducedMotion()) return
  const dx = was - page.getBoundingClientRect().left
  if (Math.abs(dx) < 1) return
  page.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: ms, easing: motionToken('ease-drawer') })
}

const Dock = ({
  close,
  leaving,
  onLeave,
  onDock,
  onExpand,
}: {
  close: () => void
  /** Closed by pointer and on its way out; the host keeps it for the exit, and an open meanwhile turns it around. */
  leaving: boolean
  /** Close by pointer: the host closes the conversation at once and keeps the dock while it leaves. */
  onLeave: () => void
  onDock: () => void
  onExpand: () => void
}) => {
  const panel = useRef<HTMLElement>(null)
  const titleId = useId()
  const instant = useInstant()
  useGiveBack(panel)
  // The page makes room: everything in it moves over by the panel's width, laid out once (not every frame). The dock
  // is a transition from the off-screen state its first paint commits to [data-open], like every panel
  // (styles/fantasy.css, .asgm-dock), so a close mid-arrival turns it around from where it is.
  useLayoutEffect(() => {
    const root = document.documentElement
    shiftPage(() => (root.dataset.asgmDock = ''), motionMs('travel'), !!instant)
    const el = panel.current
    if (el) {
      void el.offsetWidth
      el.setAttribute('data-open', '')
      // Opened from the keyboard it is there at once; a later close by pointer still slides.
      if (instant) {
        void el.offsetWidth
        el.removeAttribute('data-instant')
      }
    }
    return () => {
      delete root.dataset.asgmDock
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Closed by pointer, it leaves by the edge it came in from, a step quicker than it arrived, and the page takes its
  // room back as it goes. The conversation is closed from the start, so anything that opens it again in that moment
  // (a click on Ask, the header's button) brings the dock back from where it is. From the keyboard (Escape) it goes
  // at once.
  const leave = () => {
    if (!panel.current || byKeyboard()) return close()
    onLeave()
  }
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const el = panel.current
    if (!el) return
    const root = document.documentElement
    if (leaving) {
      // Its width comes from the page's dock attribute, which goes now: hold the width it has for the way out.
      el.style.width = `${el.offsetWidth}px`
      el.removeAttribute('data-open')
      el.setAttribute('data-leaving', '')
      shiftPage(() => delete root.dataset.asgmDock, motionMs('panel'), false)
    } else {
      el.removeAttribute('data-leaving')
      shiftPage(() => (root.dataset.asgmDock = ''), motionMs('travel'), false)
      el.style.width = ''
      el.setAttribute('data-open', '')
    }
  }, [leaving])
  useEscape(panel, leave)
  return (
    <aside ref={panel} data-asgm="" aria-labelledby={titleId} data-instant={instant} className="asgm-dock fixed bottom-0 inset-e-0 top-0 z-32 flex flex-col bg-ff-panel pr-[env(safe-area-inset-right)]">
      <AsgmChat variant="dock" titleId={titleId} onClose={leave} onDock={onDock} onExpand={onExpand} />
    </aside>
  )
}

const PhoneSheet = ({ close, onExpand }: { close: () => void; onExpand: () => void }) => {
  const swipe = useRef<SwipeSheetHandle>(null)
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const s = useAsgm()
  const leave = () => (swipe.current ? swipe.current.dismiss() : close())
  // The sheet hears Escape before anything in it: in the settings or the list it goes back to the conversation first.
  useModal(panel, () => (s.pane !== 'chat' ? s.setPane('chat') : leave()))
  return (
    <SwipeSheet
      ref={swipe}
      side="bottom"
      fit="square"
      className="z-44"
      onDismissed={close}
      backdropClassName="bg-black/45"
      panelRef={panel}
      panelProps={{ role: 'dialog', 'aria-modal': true, 'aria-labelledby': titleId, tabIndex: -1, ...({ 'data-asgm': '' } as object) }}
      panelClassName="asgm-sheet flex h-[calc(var(--ff-rd-h)-40px)] w-full flex-col bg-ff-panel outline-hidden"
    >
      <div className="flex h-3 shrink-0 items-end justify-center" aria-hidden>
        <span className="h-1 w-10 bg-ff-line2" />
      </div>
      <AsgmChat variant="sheet" titleId={titleId} onClose={leave} onExpand={onExpand} onGoto={leave} />
    </SwipeSheet>
  )
}

/** Shows the conversation in the window, the dock or the phone's sheet, whichever fits. Rendered once, above the page. */
export const AsgmHost = () => {
  const s = useAsgm()
  const control = useAsgmControl()
  const phone = usePhone()
  // Docking takes 400px from the page, and the pages' own layouts go by the window's width, not their own: from
  // 1440px the page keeps at least 820px beside the sidebar, enough for every layout it switches to there.
  const wide = useMedia('(min-width: 1440px)')
  // The dock stays a moment after the conversation closes, for its way out (Dock, leaving).
  const [linger, setLinger] = useState(false)
  const lingerTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(lingerTimer.current), [])
  if (!control || !s.ready || s.onPage || (!s.open && !linger)) return null
  const close = control.close
  const expand = () => {
    control.close()
    s.goPage()
  }
  const dockOut = () => {
    setLinger(true)
    window.clearTimeout(lingerTimer.current)
    lingerTimer.current = window.setTimeout(() => setLinger(false), motionMs('panel'))
    close()
  }
  const toggleDock = () => s.setDocked(!s.docked)
  if (s.docked && wide && !phone) return <Dock close={close} leaving={!s.open} onLeave={dockOut} onDock={toggleDock} onExpand={expand} />
  if (!s.open) return null
  if (phone) return <PhoneSheet close={close} onExpand={expand} />
  return <Float close={close} onDock={wide ? toggleDock : undefined} onExpand={expand} />
}

/** Publishes the page the reader is on as the GM's context. Rendered once, inside the league's providers. */
export const AsgmRoute = ({ section, sub }: { section: string; sub: string | null }) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  useAsgmContext(sectionContext(section, sub, analysis, data.projectionWeek ?? data.horizon[0]?.week ?? null))
  return null
}
