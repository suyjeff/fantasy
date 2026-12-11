import React, { useId, useMemo, useRef } from 'react'
import type { NewsItem } from '../lib/news'
import { useFantasy } from './FantasyContext'
import { useClamp } from './Footnote'
import { ChevronIcon } from './icons'
import { SheetSection } from './Sheet'
import { ago, cx } from './ui'
import { useNews } from './useNews'

/** One story: headline, `lines` of the write-up (0: none), and when and where it came from; "More" opens the rest in place. */
export const NewsBlurb = ({ item, className, lines = 2 }: { item: NewsItem; className?: string; lines?: 0 | 2 }) => {
  const body = useRef<HTMLParagraphElement>(null)
  const { long, open, setOpen } = useClamp(body, lines)
  const bodyId = useId()
  return (
    <div className={cx('min-w-0', className)}>
      <p className="text-[13px] font-medium leading-[1.35] text-ff-text">{item.headline}</p>
      {item.body && (
        <p ref={body} id={bodyId} className={cx('mt-1 text-[12.5px] leading-[1.5] text-ff-text2', open ? null : lines === 0 ? 'hidden' : 'line-clamp-2')}>
          {item.body}
        </p>
      )}
      <p className="mt-1.5 flex items-baseline gap-3 font-mono text-[11px] text-ff-muted">
        <span className="num">{ago(item.at)} ago</span>
        {item.url ? (
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-ff-accent hover:underline">
            {item.source} ↗<span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <span>{item.source}</span>
        )}
        {item.body && long && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((o) => !o)}
            className="-my-1 ml-auto inline-flex items-center gap-1 py-1 text-ff-text2 hover:text-ff-text"
          >
            {open ? 'Less' : 'More'}
            <ChevronIcon dir={open ? 'up' : 'down'} size={10} />
          </button>
        )}
      </p>
    </div>
  )
}

/** A player's latest headlines, newest first; nothing at all until ESPN has some, so a sheet shows no empty section. */
const PlayerNews = ({ id, max = 3, className, section }: { id: string; max?: number; className?: string; section?: boolean }) => {
  const { data } = useFantasy()
  const ids = useMemo(() => [id], [id])
  const items = useNews(ids, data.players)[id]?.slice(0, max)
  if (!items?.length) return null
  const list = (
    <div className={cx('divide-y divide-ff-line/60', className)}>
      {items.map((it, i) => (
        <NewsBlurb key={it.id} item={it} lines={i === 0 ? 2 : 0} className={cx(i > 0 && 'pt-2.5', i < items.length - 1 && 'pb-2.5')} />
      ))}
    </div>
  )
  return section ? <SheetSection title="News">{list}</SheetSection> : list
}

export default PlayerNews
