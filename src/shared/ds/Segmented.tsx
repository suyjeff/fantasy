import React, { type ReactNode } from 'react'
import { haptic } from '@/shared/lib/haptics'
import { HapticSwitch } from './HapticSwitch'
import { FadeStrip } from './FadeStrip'
import { CTL_H, type ControlSize } from './control'
import { cx } from './cx'

export type SegOption<K extends string> = {
  key: K
  label: ReactNode
  title?: string
  /** Replaces the default selected look (bg-ff-text text-ff-panel), for options that carry a tone. */
  activeClassName?: string
  /** Segmented: picking this option is felt whatever the Haptics setting says (true: the setting's own On) or never
   *  (false: its Off). */
  feel?: boolean
}

/** A RichSegmented option: a figure at the end of the label's line, and a detail line under it. */
export type RichSegOption<K extends string> = SegOption<K> & { aside?: ReactNode; detail?: ReactNode; /** Full text for a detail that may be cut off. */ detailTitle?: string }

/** Radio-group keys for a segmented control: arrows move the choice along (or only focus, `manual`) and take focus with it. */
const segKeys =
  <K extends string>(options: SegOption<K>[], value: K, onChange: (k: K) => void, manual: boolean | undefined, i: number) =>
  (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'Home' || e.key === 'End' ? 0 : null
    if (step === null) return
    e.preventDefault()
    // From the focused option (with nothing picked, the first or last for the direction).
    const at = manual ? i : options.findIndex((x) => x.key === value)
    const next = step === 0 ? (e.key === 'Home' ? 0 : options.length - 1) : at < 0 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length
    if (!manual) onChange(options[next].key)
    ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
  }

/** Segmented with two-line options (label and figure, then a detail), sharing hairlines; under 7.5rem each, they wrap to more rows. */
export const RichSegmented = <K extends string>({ options, value, onChange, label, manual, disabled }: { options: RichSegOption<NoInfer<K>>[]; value: K; onChange: (k: NoInfer<K>) => void; label?: string; manual?: boolean; disabled?: boolean }) => (
  <div
    role="radiogroup"
    aria-label={label}
    aria-disabled={disabled || undefined}
    className={cx('grid min-w-0 grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-px p-px', disabled && 'pointer-events-none opacity-50')}
  >
    {options.map((o, i) => {
      const active = o.key === value
      return (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={active}
          disabled={disabled}
          tabIndex={active || (i === 0 && !options.some((x) => x.key === value)) ? 0 : -1}
          title={o.title}
          onClick={() => {
            onChange(o.key)
            if (!active) haptic.tick()
          }}
          onKeyDown={segKeys(options, value, onChange, manual, i)}
          className={cx(
            // The ring draws each option's hairline into the 1px gap, so neighbours share one and a short last row leaves no stub.
            'grid min-h-10 min-w-0 grid-cols-[minmax(0,1fr)_auto] content-center items-baseline gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-start shadow-[0_0_0_1px_rgb(var(--ff-line))] transition-colors focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent max-md:min-h-11',
            active ? (o.activeClassName ?? 'bg-ff-text text-ff-panel') : 'bg-ff-panel text-ff-text2 hover:bg-ff-raised hover:text-ff-text',
          )}
        >
          <span className="truncate text-12 font-medium">{o.label}</span>
          {o.aside != null ? <span className={cx('num whitespace-nowrap font-mono text-10.5', !active && 'text-ff-text')}>{o.aside}</span> : <span />}
          {o.detail != null && (
            <span title={o.detailTitle} className={cx('col-span-2 min-w-0 truncate text-11', active ? 'text-ff-panel/75' : 'text-ff-muted')}>
              {o.detail}
            </span>
          )}
          <HapticSwitch disabled={disabled} when={!active} />
        </button>
      )
    })}
  </div>
)

/** Same data, a different cut of it. */
export const Segmented = <K extends string>({
  options,
  value,
  onChange,
  size = 'md',
  label,
  block,
  manual,
  disabled,
  feel = 'tick',
  again,
}: {
  options: SegOption<NoInfer<K>>[]
  value: K
  onChange: (k: NoInfer<K>) => void
  /** Its step on the control-height scale; the frame is inside it, so it lines up with a Button of the same size. */
  size?: ControlSize
  label?: string
  /** Fill the row, splitting it evenly between the options. */
  block?: boolean
  /** Arrows move focus only; Enter or Space picks. For choices that save something (a grade), not a view switch. */
  manual?: boolean
  /** Shown, with the option in effect still marked, but locked. */
  disabled?: boolean
  /** The haptic a new pick plays on a touch screen (src/shared/lib/haptics): a tick for a view switch, a tap for a choice that is
   *  saved (a grade); none where the caller plays its own. */
  feel?: 'tick' | 'tap' | null
  /** A tap on the option already picked plays a haptic too, the caller's own (a grade taken back). */
  again?: boolean
}) => (
  <FadeStrip role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={cx('no-scrollbar max-w-full shrink-0 overflow-x-auto border border-ff-line bg-ff-panel', CTL_H[size], block ? 'flex w-full' : 'inline-flex', disabled && 'pointer-events-none opacity-50')}>
    {options.map((o, i) => {
      const active = o.key === value
      return (
        <button
          key={o.key}
          role="radio"
          aria-checked={active}
          disabled={disabled}
          tabIndex={active || (i === 0 && !options.some((x) => x.key === value)) ? 0 : -1}
          title={o.title}
          onClick={() => {
            onChange(o.key)
            // After the change, so a choice that turns haptics on (Settings) is felt.
            if (!active && feel) haptic[feel]()
          }}
          onKeyDown={segKeys(options, value, onChange, manual, i)}
          className={cx(
            // The options fill the frame, so the whole control is one step tall, frame included.
            'h-full min-w-6 whitespace-nowrap border-e border-ff-line transition-colors last:border-e-0',
            // Fill the row in equal shares, or keep each option's own width.
            // Equal shares need no padding of their own; with it, a tight row pushes its labels off centre and into the next.
            block ? 'flex-1 px-0' : cx('shrink-0', size === 'sm' ? 'px-2' : size === 'md' ? 'px-2.5' : 'px-3'),
            disabled && 'cursor-default',
            size === 'sm' ? 'text-11' : size === 'md' ? 'text-12' : 'text-12.5',
            active ? (o.activeClassName ?? 'bg-ff-text text-ff-panel') : 'text-ff-text2 hover:bg-ff-raised hover:text-ff-text',
          )}
        >
          {o.label}
          <HapticSwitch disabled={disabled} when={(active ? !!again : !!feel) && o.feel !== false} always={o.feel} />
        </button>
      )
    })}
  </FadeStrip>
)
