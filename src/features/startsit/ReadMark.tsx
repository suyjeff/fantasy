import { cx, signedPct } from '@/shared/ds'

/** Your own read on him (src/yours/reads), where it counts in the figure beside it: 0.75 for −25%, nothing for 1. */
export const ReadMark = ({ read, className }: { read: number; className?: string }) =>
  read === 1 ? null : (
    <span className={cx('num shrink-0 font-mono text-10.5 text-ff-accent', className)} title="Your read on his projection, counted here">
      {signedPct(read - 1)}
      <span className="sr-only"> your read</span>
    </span>
  )
