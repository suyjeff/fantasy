import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sharingOn } from '../lib/sharedGrades'
import { MONKE } from './brand'
import { DIAGRAMS } from './TourDiagrams'
import { TOUR, type TourStep } from './tourSteps'
import { cx, shortcutLabel } from './ui'

export { TOUR, type TourStep }

/** A step's words with the palette's key filled in; on a phone, which has no keys, the menu's search that opens it. */
const fill = (s: string, phone: boolean) => (phone ? s.replace(/Press \{K\}( anywhere)? to/, 'Use the menu’s search to') : s.replace('{K}', shortcutLabel()))

/**
 * The first-visit tour. The page behind is shaded and blurred, except the sidebar, where the section being
 * explained is lit; a centered card says what it is and what you can do there, over a small
 * animated diagram. Esc, Skip, or the last step end it, and it never runs again unless asked for.
 */
const Tour = ({ step, setStep, onClose, phone, playoffs }: { step: number; setStep: (n: number) => void; onClose: () => void; phone: boolean; playoffs?: boolean }) => {
  const base = playoffs && TOUR[step].playoffs ? { ...TOUR[step], ...TOUR[step].playoffs } : TOUR[step]
  // With shared grades on, say whose grades the trade odds learn from.
  const s = base.shared && sharingOn() ? { ...base, can: base.can.map((c, i) => (i === base.shared!.at ? base.shared!.text : c)) } : base
  const Diagram = DIAGRAMS[s.key]
  const card = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const last = step === TOUR.length - 1
  const back = useRef<Element | null>(null)

  useEffect(() => {
    back.current = document.activeElement
    next.current?.focus({ preventScroll: true })
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = overflow
      ;(back.current as HTMLElement | null)?.focus?.({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Another modal opened over the tour (the command palette) keeps its own keys.
      const t = e.target as Element | null
      if (t && !card.current?.contains(t) && t.closest?.('[aria-modal="true"]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      } else if (e.key === 'ArrowRight' && !e.altKey) {
        e.preventDefault()
        last ? onClose() : setStep(step + 1)
      } else if (e.key === 'ArrowLeft' && step > 0) {
        e.preventDefault()
        setStep(step - 1)
      } else if (e.key === 'Tab' && card.current) {
        // Keyboard focus stays in the card while it is open.
        const f = [...card.current.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')]
        if (!f.length) return
        const i = f.indexOf(document.activeElement as HTMLElement)
        const to = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : i === f.length - 1 || i < 0 ? 0 : i + 1
        e.preventDefault()
        f[to].focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [step, last, onClose, setStep])

  // A hard-edged leader from the lit sidebar item to the card, redrawn per step.
  const [leader, setLeader] = useState<string | null>(null)
  useLayoutEffect(() => {
    if (phone) return setLeader(null)
    const draw = () => {
      const item = document.querySelector(`[data-tour-key="${s.key}"]`)
      const c = card.current
      if (!item || !c) return setLeader(null)
      const a = item.getBoundingClientRect()
      const b = c.getBoundingClientRect()
      const x1 = a.right
      const y1 = a.top + a.height / 2
      const x2 = b.left
      const y2 = Math.min(b.bottom - 28, Math.max(b.top + 28, y1))
      const xm = x1 + Math.max(16, (x2 - x1) / 2)
      setLeader(`M${x1} ${y1}H${xm}V${y2}H${x2}`)
    }
    draw()
    window.addEventListener('resize', draw)
    return () => window.removeEventListener('resize', draw)
  }, [s.key, phone])

  return (
    // The root lets pointer events through, so the lit sidebar stays clickable (a click there jumps the tour to it).
    <div className="pointer-events-none fixed inset-0 z-[60]" role="presentation">
      {/* The shade: everything but the sidebar on wide screens, everything on phones. */}
      <div aria-hidden onClick={onClose} className="pointer-events-auto absolute inset-0 bg-ff-bg/70 backdrop-blur-[3px] md:left-[220px]" />
      {leader && (
        <svg aria-hidden className="ff-dg pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          <path key={s.key} d={leader} pathLength={1} className="wire hot draw" />
        </svg>
      )}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-3 md:left-[220px] md:p-8">
        <div
          ref={card}
          role="dialog"
          aria-modal="true"
          aria-labelledby="ff-tour-title"
          aria-describedby="ff-tour-what"
          className="ff-modal-in pointer-events-auto flex max-h-full w-full max-w-[600px] flex-col border border-ff-line2 bg-ff-panel shadow-[0_24px_64px_-24px_rgb(0_0_0/0.5)]"
        >
          <header className="flex min-h-9 shrink-0 items-center justify-between gap-3 border-b border-ff-line px-3">
            <span className="text-[12px] text-ff-muted">
              Step <span className="num">{step + 1}</span> of <span className="num">{TOUR.length}</span>
            </span>
            <button type="button" onClick={onClose} className="-mr-1.5 h-ctl-sm px-2 text-[12px] text-ff-muted hover:bg-ff-raised hover:text-ff-text">
              Skip tour
            </button>
          </header>
          <div className="shrink-0 border-b border-ff-line bg-ff-sunken/60 px-2 py-1.5 sm:px-4 sm:py-2">
            <Diagram key={step} />
          </div>
          <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
            <div>
              <h2 id="ff-tour-title" className="text-[20px] font-medium leading-tight tracking-[-0.01em] text-ff-text">
                {s.title}
              </h2>
              <p id="ff-tour-what" className="mt-1 text-[13.5px] leading-[1.5] text-ff-text2">
                {fill(s.what, phone)}
              </p>
            </div>
            <ul aria-label="What you can do" className="space-y-1 text-[13px] leading-[1.45] text-ff-text">
              {s.can.map((c) => (
                <li key={c} className="flex gap-2">
                  <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 bg-ff-accent" />
                  {fill(c, phone)}
                </li>
              ))}
            </ul>
          </div>
          <footer className="flex shrink-0 items-center justify-end gap-3 sm:justify-between border-t border-ff-line px-3 py-2.5 sm:px-4">
            {/* The run of steps, drawn: the header says which, in words. */}
            <span className="flex gap-1 max-sm:hidden" aria-hidden>
              {TOUR.map((_, i) => (
                <span key={i} className={cx('h-1.5 w-3', i === step ? 'bg-ff-accent' : i < step ? 'bg-ff-text2/50' : 'bg-ff-line2')} />
              ))}
            </span>
            <span className="flex gap-2">
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => setStep(step - 1)}
                  className="h-ctl-md border border-ff-line px-3 text-[12.5px] text-ff-text2 hover:bg-ff-raised hover:text-ff-text"
                >
                  Back
                </button>
              )}
              <button
                ref={next}
                type="button"
                onClick={() => (last ? onClose() : setStep(step + 1))}
                className="h-ctl-md bg-ff-text px-4 text-[12.5px] font-medium text-ff-panel hover:bg-ff-text/85"
              >
                {last ? 'Done' : 'Next'}
              </button>
            </span>
          </footer>
        </div>
      </div>
    </div>
  )
}

export default Tour
