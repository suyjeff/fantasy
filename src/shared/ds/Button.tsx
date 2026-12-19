import React, { type ReactNode } from 'react'
import { haptic, type PressHaptic } from '@/shared/lib/haptics'
import { aquaSound } from '@/shared/lib/sound'
import { HapticSwitch } from './HapticSwitch'
import { CTL_H, type ControlSize } from './control'
import { cx } from './cx'

export const Button = ({
  children,
  onClick,
  variant = 'outline',
  size = 'md',
  className,
  title,
  type = 'button',
  disabled,
  haptic: feel,
  hapticSwitch,
  ...rest
}: {
  children: ReactNode
  onClick?: () => void
  /** aqua: the one action a view exists for (build a trade); aqua-soft: its softer glass, for a second action beside
   *  it (ask Assistant GM); primary: a confirming action; soft: an accent action repeated down a list (Open in
   *  builder), tinted so the aqua one stays the loudest on the page. */
  variant?: 'outline' | 'ghost' | 'primary' | 'aqua' | 'aqua-soft' | 'soft'
  /** Its step on the control-height scale: a Button lines up with a Segmented, Dropdown or field of the same size. */
  size?: ControlSize
  className?: string
  title?: string
  type?: 'button' | 'submit'
  disabled?: boolean
  /** A haptic the press plays on a touch screen (src/shared/lib/haptics), for a button whose press commits something (an undo, a
   *  bulk pick). Off by default: most buttons open or move, and the screen's change says enough. */
  haptic?: PressHaptic
  /** The press plays a haptic of its own (its onClick calls src/shared/lib/haptics): carry the switch an iPhone needs for it. */
  hapticSwitch?: boolean
} & React.AriaAttributes & { [K in `data-${string}`]?: string | number | boolean | undefined }) => (
  <button
    {...rest}
    {...(variant === 'aqua' || variant === 'aqua-soft' ? aquaSound : {})}
    type={type}
    title={title}
    disabled={disabled}
    onClick={
      feel && onClick
        ? () => {
            onClick()
            haptic.play(feel)
          }
        : onClick
    }
    className={cx(
      'transition-colors inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ff-accent/40',
      // The shared height scale: dense on a wide screen, the touch target on a phone. Aqua's capsule sets its own height
      // in CSS, so it takes the step with weight.
      variant === 'aqua' || variant === 'aqua-soft' ? { sm: 'h-ctl-sm!', md: 'h-ctl-md!', lg: 'h-ctl-lg!' }[size] : CTL_H[size],
      // A caller that sets its own type size (a form's one big button) owns it; two sizes would race on order.
      !/(^|\s)text-\d/.test(className ?? '') && (size === 'sm' ? 'text-11.5' : size === 'md' ? 'text-12.5' : 'text-13'),
      size === 'sm' ? 'px-2' : size === 'md' ? 'px-3' : 'px-3.5',
      variant === 'primary' && 'bg-ff-text text-ff-panel hover:bg-ff-text/85',
      (variant === 'aqua' || variant === 'aqua-soft') && 'ff-aqua',
      variant === 'aqua-soft' && 'ff-aqua-soft',
      // The label is the accent taken a fifth of the way to the text colour: at least 5:1 on its tint, hover included,
      // in every theme (an editor theme's bright accent alone sits near the 4.5:1 floor there).
      variant === 'soft' && 'border border-ff-accent/40 bg-ff-accent/9 font-medium text-[color-mix(in_srgb,rgb(var(--ff-accent))_80%,rgb(var(--ff-text)))] hover:border-ff-accent/60 hover:bg-ff-accent/15',
      variant === 'outline' && 'border border-ff-line bg-ff-panel text-ff-text hover:border-ff-line2 hover:bg-ff-raised',
      variant === 'ghost' && 'text-ff-muted hover:bg-ff-raised hover:text-ff-text',
      className,
    )}
  >
    {children}
    <HapticSwitch disabled={disabled} when={(!!feel || !!hapticSwitch) && !!onClick} />
  </button>
)
