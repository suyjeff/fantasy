import { type ReactNode } from 'react'
import { cx } from './cx'
import { ChevronIcon } from './icons'

/**
 * One closed-by-default disclosure for the working behind a page: the part you read once, not each visit. `inset` is
 * for use inside a Panel (a top rule, no frame). A note of small print under a table or chart is a Footnote, not this.
 */
export const Disclosure = ({ summary, children, inset, className }: { summary: ReactNode; children: ReactNode; inset?: boolean; className?: string }) => (
  // Opens and closes by its content box's height, where the browser can (styles/fantasy.css, ff-details).
  <details className={cx('ff-details group', inset ? 'border-t border-ff-line' : 'border border-ff-line bg-ff-panel')}>
    <summary className="ff-label flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 hover:text-ff-text [&::-webkit-details-marker]:hidden">
      <span className="min-w-0">{summary}</span>
      <ChevronIcon className="ff-turn group-open:rotate-180" />
    </summary>
    <div className={cx('border-t border-ff-line px-3 py-2.5', className)}>{children}</div>
  </details>
)
