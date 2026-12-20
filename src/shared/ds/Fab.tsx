import type { ReactNode } from 'react'
import { aquaSound } from '@/shared/lib/sound'
import { cx } from './cx'

/**
 * A floating action button for phones, clear of the screen's foot: the one action a page exists for, kept in
 * reach without taking a row of the page. `hidden` fades it out (when its target is already on screen).
 */
export const Fab = ({ children, onClick, hidden, label }: { children: ReactNode; onClick: () => void; hidden?: boolean; label?: string }) => (
  <div
    className={cx(
      'ff-frozen-out pointer-events-none fixed right-[max(12px,env(safe-area-inset-right))] z-30 md:hidden',
      'bottom-[calc(env(safe-area-inset-bottom)+14px)]',
      // In over a panel's 200ms, out over a quick 120ms: the state being entered sets the duration. Reduced motion
      // keeps the fade and drops the 8px travel.
      'transition-[opacity,translate] ease-ff-out',
      hidden ? 'opacity-0 duration-ff-quick motion-safe:translate-y-2' : 'opacity-100 duration-ff-panel',
    )}
  >
    <button type="button" onClick={onClick} aria-label={label} tabIndex={hidden ? -1 : undefined} aria-hidden={hidden || undefined} {...aquaSound} className={cx('ff-aqua ff-aqua-fab', !hidden && 'pointer-events-auto')}>
      {children}
    </button>
  </div>
)
