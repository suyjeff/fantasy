import React, { type ReactNode } from 'react'
import { cx } from './cx'
import type { ControlSize } from './control'

const SIZE: Record<ControlSize, string> = { sm: 'size-ctl-sm', md: 'size-ctl-md', lg: 'size-ctl-lg' }
const TONE = {
  muted: 'text-ff-muted',
  ink: 'text-ff-text2',
  /** Chrome that should recede until it is wanted (the sidebar toggle). */
  faint: 'text-ff-muted/60',
} as const

/**
 * A square button holding one icon: close, minimize, remove. A step on the control-height scale, so it lines up with
 * a Button of the same size. `label` names it for a screen reader; `title` is the tooltip, the label by default.
 * `intent="danger"` turns the icon red on hover, for one that removes or discards. Focus takes the app's own ring.
 */
export const IconButton = ({
  children,
  label,
  title = label,
  onClick,
  size = 'md',
  tone = 'muted',
  intent = 'neutral',
  className,
  ...rest
}: {
  children: ReactNode
  label: string
  title?: string
  onClick: () => void
  size?: ControlSize
  tone?: keyof typeof TONE
  intent?: 'neutral' | 'danger'
  className?: string
} & React.AriaAttributes) => (
  <button
    {...rest}
    type="button"
    onClick={onClick}
    aria-label={label}
    title={title}
    className={cx(
      'flex shrink-0 items-center justify-center transition-colors hover:bg-ff-raised',
      SIZE[size],
      TONE[tone],
      intent === 'danger' ? 'hover:text-ff-neg' : tone === 'faint' ? 'hover:text-ff-text2' : 'hover:text-ff-text',
      className,
    )}
  >
    {children}
  </button>
)
