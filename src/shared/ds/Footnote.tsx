import React, { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ChevronIcon } from './icons'
import { cx } from './cx'
import { useIsoLayoutEffect } from './hooks'

// One ResizeObserver for every clamped block on the page, each with its own callback.
const clampCallbacks = new Map<Element, () => void>()
let clampObserver: ResizeObserver | null = null
const observeClamp = (el: Element, cb: () => void) => {
  clampObserver ??= new ResizeObserver((entries) => entries.forEach((e) => clampCallbacks.get(e.target)?.()))
  clampCallbacks.set(el, cb)
  clampObserver.observe(el)
  return () => {
    clampCallbacks.delete(el)
    clampObserver?.unobserve(el)
  }
}

/**
 * Text cut to `lines` lines that can open in place: `long` is whether it runs past them (always, at 0 lines), `open`
 * whether it is opened. The caller cuts it (line-clamp, a max-height); the full height is measured either way.
 */
export const useClamp = (ref: RefObject<HTMLElement | null>, lines: number) => {
  const [long, setLong] = useState(lines === 0)
  const [open, setOpen] = useState(false)
  useIsoLayoutEffect(() => {
    const el = ref.current
    if (!el || lines === 0) return
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 18
    const measure = () => setLong(el.scrollHeight > lh * lines + 2)
    measure()
    return observeClamp(el, measure)
  }, [ref, lines])
  return { long, open, setOpen }
}

/** The last visible line fades out at its end, so a cut note reads as cut, whatever it holds (text, a list, a legend). */
const CUT_MASK = 'linear-gradient(#000,#000) top / 100% calc(100% - 1lh) no-repeat, linear-gradient(to left, transparent, #000 6rem) bottom / 100% 1lh no-repeat'

/** The lines a closed note shows. */
const LINES = 2

/**
 * The small print under a screen, a table or a chart, cut to LINES lines with a chevron that opens the rest. `label`
 * names the chevron (and heads the note, `lead`); `inset` sits it at the foot of a Panel. A `lead` note is its heading
 * row plus the whole lines of body left from md up; on a phone it folds to the heading row alone, so the cut never
 * lands mid-line under a paragraph gap.
 */
export const Footnote = ({
  label,
  children,
  lead,
  inset,
  className,
}: {
  label: string
  children: ReactNode
  lead?: boolean
  inset?: boolean
  className?: string
}) => {
  const body = useRef<HTMLDivElement>(null)
  const bodyLines = lead ? LINES - 1 : LINES
  const { long, open, setOpen } = useClamp(body, bodyLines)
  const id = useId()
  const cut = long && !open
  // A tap on the cut text opens it too; the button is the way in for the keyboard and screen readers.
  const tapOpen = cut ? () => !window.getSelection()?.toString() && setOpen(true) : undefined
  const toggle = long && (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={id}
      aria-label={label}
      title={open ? 'Show less' : 'Show all'}
      onClick={() => setOpen((o) => !o)}
      // 20px to the eye, sitting on the first line; a 44px target on a phone.
      className="relative mt-px flex size-5 shrink-0 items-center justify-center border border-ff-line text-ff-text2 before:absolute before:-inset-3 hover:border-ff-line2 hover:text-ff-text focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ff-accent md:before:-inset-1.5"
    >
      <ChevronIcon open={open} size={10} />
    </button>
  )
  if (lead)
    return (
      <div data-footnote="" className={cx('min-w-0 text-11.5 leading-relaxed text-ff-muted', inset && 'border-t border-ff-line px-3 py-2')}>
        <div className="flex min-w-0 items-start gap-3">
          <div onClick={tapOpen} className={cx('min-w-0 flex-1 font-medium text-ff-text2', cut && 'cursor-pointer')}>
            {label}
          </div>
          {toggle}
        </div>
        <div
          ref={body}
          id={id}
          onClick={tapOpen}
          // Cut: whole lines from md up, faded at the end of the last; nothing under the heading on a phone.
          className={cx('min-w-0', cut && 'max-h-(--fn-h) cursor-pointer overflow-hidden max-md:max-h-0', className)}
          style={cut ? ({ '--fn-h': `${bodyLines}lh`, mask: CUT_MASK, WebkitMask: CUT_MASK } as React.CSSProperties) : undefined}
        >
          {children}
        </div>
      </div>
    )
  return (
    <div data-footnote="" className={cx('flex min-w-0 items-start gap-3 text-11.5 leading-relaxed text-ff-muted', inset && 'border-t border-ff-line px-3 py-2')}>
      <div
        ref={body}
        id={id}
        onClick={tapOpen}
        className={cx('min-w-0 flex-1', cut && 'cursor-pointer overflow-hidden', className)}
        style={cut ? { maxHeight: `${LINES}lh`, mask: CUT_MASK, WebkitMask: CUT_MASK } : undefined}
      >
        {children}
      </div>
      {toggle}
    </div>
  )
}
