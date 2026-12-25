import { BulbIcon, cx } from '@/shared/ds'

/** The insight note's bulb, small, beside the name or value the note is about. Mark only what a note names. */
export const InsightMark = ({ label, title, className }: { label?: string; title?: string; className?: string }) => (
  <span
    title={title ?? 'The insight on this page is about this'}
    className={cx('inline-flex shrink-0 items-center gap-1', label && 'font-mono text-10.5 text-ff-text2', className)}
  >
    {/* The hue is for the glyph (past the 3:1 a graphic needs on the page in both themes); words stay in the body ink. */}
    <BulbIcon size={12} className="text-[rgb(var(--ff-c4))]" />
    <span className={label ? undefined : 'sr-only'}>{label ?? 'Referenced by the insight'}</span>
  </span>
)
