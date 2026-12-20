import React, { Children, isValidElement, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { haptic } from '@/shared/lib/haptics'
import { HapticSwitch } from './HapticSwitch'
import { ChevronIcon } from './icons'
import { CTL_H, type ControlSize } from './control'
import { cx } from './cx'
import { useIsoLayoutEffect } from './hooks'

export type DropdownOption = { value: string; label: ReactNode; sub?: ReactNode; disabled?: boolean; /** A heading shown above the first option of each group. */ group?: string; /** Plain text for type-ahead when the label is not a string. */ text?: string; /** A shorter face for the closed button. */ face?: ReactNode }

/**
 * A listbox in the app's own skin: square, hairline, mono caret, a check on
 * the current choice. Keyboard as a native select: arrows move, Enter or Space
 * picks, Escape and Tab close, a letter jumps. Opens upward when there is no
 * room below.
 */
export const Dropdown = ({
  value,
  options,
  onChange,
  label,
  className,
  buttonClassName,
  renderButton,
  menuClassName,
  size = 'md',
}: {
  value: string
  options: DropdownOption[]
  onChange: (v: string) => void
  label: string
  className?: string
  buttonClassName?: string
  /** The trigger's step on the control-height scale (the default face; a custom face sets its own). */
  size?: ControlSize
  /** Custom face for the trigger; gets the current option and whether the list is open. */
  renderButton?: (current: DropdownOption | undefined, open: boolean) => ReactNode
  menuClassName?: string
}) => {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const [active, setActive] = useState(0)
  // Whether the active row was last moved by the keyboard. Then it is always lit; a pointer-set one is lit only where hover exists.
  const [kbd, setKbd] = useState(false)
  // Opened from the keyboard, the menu appears at once; by pointer it grows out of the trigger.
  const [instant, setInstant] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const current = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open])
  // The menu grows from its trigger: the trigger's centre, at the edge the menu hangs from. Set before the first paint,
  // so the entrance starts there (a menu wider than its button, or aligned to its right edge, still points back at it).
  useIsoLayoutEffect(() => {
    const menu = list.current
    const r = root.current?.getBoundingClientRect()
    if (!open || !menu || !r) return
    const m = menu.getBoundingClientRect()
    const x = Math.max(0, Math.min(m.width, r.left + r.width / 2 - m.left))
    menu.style.transformOrigin = `${Math.round(x)}px ${up ? '100%' : '0'}`
  }, [open, up])
  // Keep the highlighted option in view as the arrows move it.
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const show = (byKey = false) => {
    setKbd(byKey)
    setInstant(byKey)
    const r = root.current?.getBoundingClientRect()
    if (r) setUp(window.innerHeight - r.bottom < 260 && r.top > window.innerHeight - r.bottom)
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const pick = (i: number) => {
    const o = options[i]
    if (!o || o.disabled) return
    setOpen(false)
    // A tap on an option would otherwise leave focus on a node that is about to unmount (and so on the page).
    trigger.current?.focus({ preventScroll: true })
    if (o.value !== value) {
      onChange(o.value)
      haptic.tick()
    }
  }
  const step = (d: number) => {
    let i = active
    for (let n = 0; n < options.length; n++) {
      i = (i + d + options.length) % options.length
      if (!options[i].disabled) break
    }
    setKbd(true)
    setActive(i)
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        show(true)
      }
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      step(e.key === 'ArrowDown' ? 1 : -1)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      setKbd(true)
      setActive(e.key === 'Home' ? 0 : options.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pick(active)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Tab') setOpen(false)
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase()
      const text = (o: DropdownOption) => (o.text ?? (typeof o.label === 'string' ? o.label : o.value)).toLowerCase()
      const from = options.findIndex((o, i) => i > active && text(o).startsWith(k))
      const i = from >= 0 ? from : options.findIndex((o) => text(o).startsWith(k))
      if (i >= 0) {
        setKbd(true)
        setActive(i)
      }
    }
  }

  return (
    <div ref={root} className={cx('relative min-w-0', className)}>
      <button
        ref={trigger}
        type="button"
        // A select-only combobox (APG): focus stays here while the arrows move through the list.
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={label}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        className={cx(
          'w-full text-start outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ff-accent/40',
          // A caller's own type size (buttonClassName) wins over the default rather than racing it on order.
          renderButton ? null : cx('flex items-center border border-ff-line bg-ff-panel text-ff-text hover:border-ff-line2', CTL_H[size], !/(^|\s)text-\d/.test(buttonClassName ?? '') && 'text-12.5'),
          buttonClassName,
        )}
      >
        {renderButton ? (
          renderButton(current, open)
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate ps-2.5 pe-2">{current?.face ?? current?.label ?? '—'}</span>
            <span aria-hidden className="flex h-full w-7 shrink-0 items-center justify-center border-s border-ff-line text-ff-muted">
              <ChevronIcon open={open} />
            </span>
          </>
        )}
      </button>
      {open && (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          data-instant={instant || undefined}
          className={cx(
            'ff-pop ff-scroll absolute inset-s-0 z-50 max-h-[260px] min-w-full overflow-y-auto overscroll-contain border border-ff-line2 bg-ff-panel py-1 shadow-[0_10px_28px_rgba(0,0,0,0.22)]',
            up ? 'ff-pop-up bottom-full mb-1' : 'top-full mt-1',
            menuClassName,
          )}
        >
          {options.map((o, i) => {
            const selected = o.value === value
            const heading = o.group && o.group !== options[i - 1]?.group ? o.group : null
            return (
              <React.Fragment key={o.value}>
              {heading && (
                <div role="presentation" className="ff-label px-3 pb-1 pt-2 first:pt-1">
                  {heading}
                </div>
              )}
              <div
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={selected}
                aria-disabled={o.disabled || undefined}
                // Touch has no hover: a finger resting on a row would light it up, and the tick already marks the current page.
                onPointerEnter={() => {
                  setKbd(false)
                  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) setActive(i)
                }}
                onClick={() => pick(i)}
                className={cx(
                  'flex min-h-8 cursor-pointer items-center gap-2 py-1 ps-2 pe-3 text-12.5',
                  i === active && (kbd ? 'bg-ff-raised' : '[@media(hover:hover)_and_(pointer:fine)]:bg-ff-raised'),
                  o.disabled ? 'cursor-default text-ff-muted' : selected ? 'text-ff-text' : 'text-ff-text2',
                )}
              >
                <span aria-hidden className={cx('w-3 shrink-0 font-mono text-11 text-ff-accent', !selected && 'invisible')}>
                  ✓
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className={cx('block whitespace-nowrap', selected && 'font-medium')}>{o.label}</span>
                  {o.sub && <span className="block whitespace-nowrap font-mono text-10.5 text-ff-muted">{o.sub}</span>}
                </span>
                <HapticSwitch disabled={o.disabled} when={!selected} />
              </div>
              </React.Fragment>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The app's dropdown, fed with <option> children like a native select. */
export const Select = ({
  value,
  onChange,
  children,
  className,
  label,
  size,
}: {
  value: string | number
  onChange: (v: string) => void
  children: ReactNode
  className?: string
  label: string
  size?: ControlSize
}) => {
  const options: DropdownOption[] = Children.toArray(children)
    .filter(isValidElement)
    .map((el) => {
      const p = el.props as { value?: string | number; children?: ReactNode; disabled?: boolean }
      return { value: String(p.value ?? ''), label: p.children, disabled: p.disabled }
    })
  return <Dropdown value={String(value)} options={options} onChange={onChange} label={label} size={size} className={cx('inline-block', className)} />
}
