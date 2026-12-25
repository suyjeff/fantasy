import type { ReactNode } from 'react'
import { cx } from './cx'

const TONE = {
  /** An action in the accent: "Details", "Show all 12". */
  accent: 'text-ff-accent',
  /** A name in a sentence that opens him: "Start Ja'Marr Chase instead". */
  ink: 'font-medium text-ff-text',
  /** A quiet way on from an empty state: "See the bracket". */
  quiet: 'text-ff-text2 underline-offset-2',
} as const

/**
 * A button that reads as a link: an action set in running text or at the end of a row, underlined on hover. It takes
 * its size and face from where it sits; `className` may set the type (font-mono, text-11) and place it.
 */
export const TextButton = ({ children, onClick, tone = 'accent', className }: { children: ReactNode; onClick: () => void; tone?: keyof typeof TONE; className?: string }) => (
  <button type="button" onClick={onClick} className={cx('hover:underline', TONE[tone], className)}>
    {children}
  </button>
)
