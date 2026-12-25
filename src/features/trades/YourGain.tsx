import type { Deal } from '@/engine/deal'
import { useYourReader } from '@/shared/hooks/dealRead'
import { cx, fmtSigned } from '@/shared/ds'

/** Your gain with your own reads counted, under the model's figure. Nothing where your reads do not move it. */
const YourGain = ({ deal, className }: { deal: Deal; className?: string }) => {
  const gain = useYourReader()(deal)
  if (gain == null) return null
  return (
    <div className={cx('flex items-baseline justify-between gap-3', className)} title="Your lineup’s gain with your own reads counted. The figure above, the odds and the suggestions leave them out">
      <span className="font-mono text-10.5 text-ff-accent">With your reads</span>
      <span className="num text-13 font-medium text-ff-text">
        {fmtSigned(gain, 1)}
        <span className="ms-0.5 font-mono text-10.5 font-normal text-ff-muted">/wk</span>
      </span>
    </div>
  )
}

export default YourGain
