import React, { useState } from 'react'
import dynamic from 'next/dynamic'
import { dealActive, type Deal } from '../lib/deal'
import { Glyph } from './icons'
import { cx } from './ui'
import { fallback, retryOnce } from './lazyLoad'

// The Share button every trade carries. The sheet it opens (components/TradeShare, with the card renderer) is its own
// chunk, fetched in idle time once the league is up (preloadTradeShare) or when a pointer comes near the button.

const SHARE = 'M7 9V1.5M4 4.25 7 1.25l3 3M2.5 7v5.5h9V7'

const loadSheet = retryOnce(() => import('./TradeShare'))
export const preloadTradeShare = () => loadSheet().catch(() => {})
const TradeShareSheet = dynamic(loadSheet, { loading: fallback() })

/**
 * The Share control for a trade. `icon`: a square icon button (a header); `cell`: an icon filling its share of a row of
 * them (a Compare column); `compact`: icon only on a phone, icon and word from md up (a card's footer).
 */
export const ShareTradeButton = ({ deal, variant = 'compact', className, label = 'Share this trade' }: { deal: Deal; variant?: 'icon' | 'compact' | 'cell'; className?: string; label?: string }) => {
  const [open, setOpen] = useState(false)
  const ready = dealActive(deal) && deal.teams.length > 1
  const icon = variant === 'icon'
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        onPointerEnter={preloadTradeShare}
        onFocus={preloadTradeShare}
        disabled={!ready}
        aria-haspopup="dialog"
        aria-label={label}
        title={ready ? label : 'Add players to share the trade'}
        className={cx(
          'transition-colors inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-ff-text2 hover:bg-ff-raised hover:text-ff-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ff-accent/40 disabled:pointer-events-none disabled:opacity-40',
          icon ? 'size-ctl-md' : variant === 'cell' ? 'h-ctl-md min-w-0 flex-1 border border-ff-line text-[13px]' : 'h-ctl-md w-10 border border-ff-line md:w-auto md:px-3 md:text-[12.5px]',
          open && 'bg-ff-raised text-ff-text',
          className,
        )}
      >
        <Glyph d={SHARE} size={13} />
        {variant === 'compact' && <span className="max-md:hidden">Share</span>}
      </button>
      {open && <TradeShareSheet deal={deal} onClose={() => setOpen(false)} />}
    </>
  )
}

