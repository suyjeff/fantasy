import React from 'react'
import type { TrimmedPlayer } from '@/data/types'
import { useFantasyMaybe } from '@/shared/store/fantasy'
import { PlayerAvatar, PosTag, cx, signedPct } from '@/shared/ds'
import { InjuryTag } from './AvailabilityChip'

/** Name cell: portrait, position, name with injury tag, and a muted second line. */
const PlayerName = ({
  player,
  id,
  sub,
  avatar = true,
  size = 26,
  reverse,
  className,
}: {
  player?: TrimmedPlayer
  id: string
  sub?: React.ReactNode
  avatar?: boolean
  size?: number
  /** Anchored to the trailing edge, for the right-hand player of a pairing: portrait last, both lines flush right. */
  reverse?: boolean
  className?: string
}) => {
  // Only your read on this player and the steady opener: a new one re-renders his names, not every name.
  const adj = useFantasyMaybe((c) => c.adjust.all[id])
  const open = useFantasyMaybe((c) => c.openPlayer)
  if (!player) return <span className="text-ff-muted">{id}</span>
  return (
    <span className={cx('ff-pn flex min-w-0 items-center gap-2', reverse && 'flex-row-reverse text-end', className)}>
      {avatar && open ? (
        // The portrait opens him too, for the pointer; the name is the one keyboard stop.
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={(e) => {
            e.stopPropagation()
            open(id)
          }}
          className="ff-pn-hit ff-pn-av relative z-1 shrink-0"
        >
          <PlayerAvatar id={id} player={player} size={size} />
        </button>
      ) : avatar ? (
        <PlayerAvatar id={id} player={player} size={size} />
      ) : (
        <PosTag pos={player.pos} />
      )}
      <span className="min-w-0 leading-tight">
        {/* Reversed, the tags sit on the inner side so the name keeps the outer edge. */}
        <span className={cx('flex items-center gap-1.5', reverse && 'flex-row-reverse')}>
          {open ? (
            <button
              type="button"
              onClick={(e) => {
                // A name inside a clickable row opens the player, not the row.
                e.stopPropagation()
                open(id)
              }}
              // Rows act on Enter and Space too; the key belongs to the name.
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()}
              // Above a row's own select button; padding takes the target to 24px tall (WCAG 2.5.8) and a matching negative margin keeps the line where it was.
              className={cx(
                'ff-pn-hit ff-pn-name relative z-1 -my-1 truncate py-1 text-13 tracking-tight text-ff-text underline-offset-[3px] focus-visible:underline focus-visible:outline-hidden',
                reverse ? 'text-end' : 'text-start',
              )}
              title={`${player.name}: details and your read`}
            >
              {player.name}
            </button>
          ) : (
            <span className="truncate text-13 tracking-tight text-ff-text">{player.name}</span>
          )}
          {player.injury && <InjuryTag status={player.injury} />}
          {adj && (
            <span
              className={cx('num relative z-1 shrink-0 px-1 text-10.5 font-semibold leading-15', adj.pct >= 0 ? 'text-ff-pos' : 'bg-ff-neg/10 text-ff-neg')}
              title={`Your read: ${signedPct(adj.pct)} on his projection, ${adj.scope === 'week' ? `week ${adj.week} only` : 'every week ahead'}. Counts in Start or sit and your side of trades`}
            >
              {signedPct(adj.pct)}
              <span className="sr-only"> your read</span>
            </span>
          )}
        </span>
        <span className={cx('flex items-baseline gap-1.5 text-11 text-ff-muted', reverse && 'justify-end')}>
          {avatar && <span className="font-mono text-10 font-semibold text-ff-text2">{player.pos}</span>}
          <span className="font-mono text-10">{player.team ?? 'FA'}</span>
          {/* Pulled in by the space that follows the dot, so the dot sits evenly between team and game. The dot stays
              whole and the rest truncates on its own, so a team name in it (itself truncating) ends in one clean
              ellipsis rather than being cut mid-letter under another. */}
          {sub ? (
            <span className="ff-pn-sub -ms-0.5 flex min-w-0 items-baseline gap-[0.3em]">
              <span className="shrink-0">·</span>
              <span className="min-w-0 truncate">{sub}</span>
            </span>
          ) : null}
        </span>
      </span>
    </span>
  )
}

export default React.memo(PlayerName)
