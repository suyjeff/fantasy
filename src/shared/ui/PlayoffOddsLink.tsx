// Your playoff odds as the way into your paths sheet; on any team but yours, the plain number.

import React, { useEffect, type ReactNode } from 'react'
import { bankFor } from '@/engine/playoffOdds'
import { useFantasyMaybe } from '@/shared/store/fantasy'
import { cx, simOdds } from '@/shared/ds'

export const PlayoffOddsLink = ({
  children,
  rosterId,
  onOpen,
  className,
}: {
  /** Defaults to your playoff odds. */
  children?: ReactNode
  rosterId?: number
  /** For a place outside the league's context (the sidebar). */
  onOpen?: () => void
  className?: string
}) => {
  const me = useFantasyMaybe((c) => c.analysis.myRosterId) ?? null
  const f = useFantasyMaybe((c) => c.models.forecast)
  const paths = useFantasyMaybe((c) => c.openPaths)
  const open = onOpen ?? paths
  const mine = rosterId == null || rosterId === me
  // Draw the seasons in idle time, so the sheet opens onto numbers.
  useEffect(() => {
    if (f && mine) bankFor(f)
  }, [f, mine])
  const shown = children ?? (f && me != null ? simOdds(f.sim[me], 'playoffs') : null)
  if (!mine || !open || shown == null) return <>{shown}</>
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      title="Your playoff paths"
      onClick={(e) => {
        // In a clickable row (a team's), the number opens the paths and not the row.
        e.stopPropagation()
        open()
      }}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()}
      className={cx(
        'ff-hit relative z-1 -mx-0.5 inline-block px-0.5 text-inherit underline decoration-ff-line2 decoration-dotted underline-offset-[3px] transition-colors hover:text-ff-accent hover:decoration-ff-accent focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ff-accent',
        className,
      )}
    >
      {shown}
      <span className="sr-only">: your playoff paths</span>
    </button>
  )
}

export default PlayoffOddsLink
