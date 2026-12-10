import React from 'react'
import type { TrimmedPlayer } from '../lib/types'
import { useFantasyMaybe } from './FantasyContext'
import { PlayerAvatar, PosTag, cx, isOut, signedPct } from './ui'

const injuryTone = (injury: string | null) => (!injury ? null : isOut(injury) ? 'text-ff-neg' : 'text-ff-warn')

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
  const ctx = useFantasyMaybe()
  const adj = ctx?.adjust.all[id]
  if (!player) return <span className="text-ff-muted">{id}</span>
  const tone = injuryTone(player.injury)
  return (
    <span className={cx('ff-pn flex min-w-0 items-center gap-2', reverse && 'flex-row-reverse text-right', className)}>
      {avatar && ctx ? (
        // The portrait opens him too, for the pointer; the name is the one keyboard stop.
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={(e) => {
            e.stopPropagation()
            ctx.openPlayer(id)
          }}
          className="ff-pn-hit ff-pn-av relative z-[1] shrink-0"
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
          {ctx ? (
            <button
              type="button"
              onClick={(e) => {
                // A name inside a clickable row opens the player, not the row.
                e.stopPropagation()
                ctx.openPlayer(id)
              }}
              // Rows act on Enter and Space too; the key belongs to the name.
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()}
              // Above a row's own select button; padding takes the target to 24px tall (WCAG 2.5.8) and a matching negative margin keeps the line where it was.
              className={cx(
                'ff-pn-hit ff-pn-name relative z-[1] -my-1 truncate py-1 text-[13px] tracking-tight text-ff-text underline-offset-[3px] focus-visible:underline focus-visible:outline-none',
                reverse ? 'text-right' : 'text-left',
              )}
              title={`${player.name}: details and your read`}
            >
              {player.name}
            </button>
          ) : (
            <span className="truncate text-[13px] tracking-tight text-ff-text">{player.name}</span>
          )}
          {player.injury && <span className={cx('shrink-0 font-mono text-[9.5px] font-semibold uppercase', tone)}>{player.injury.slice(0, 3)}</span>}
          {adj && (
            <span
              className={cx('num relative z-[1] shrink-0 px-1 text-[10.5px] font-semibold leading-[15px]', adj.pct >= 0 ? 'bg-ff-pos/12 text-ff-pos' : 'bg-ff-neg/10 text-ff-neg')}
              title={`Your read: ${signedPct(adj.pct)} on his projection, ${adj.scope === 'week' ? `week ${adj.week} only` : 'every week ahead'}`}
            >
              {signedPct(adj.pct)}
              <span className="sr-only"> your read</span>
            </span>
          )}
        </span>
        <span className={cx('flex items-baseline gap-1.5 text-[11px] text-ff-muted', reverse && 'justify-end')}>
          {avatar && <span className="font-mono text-[10px] font-semibold text-ff-text2">{player.pos}</span>}
          <span className="font-mono text-[10px]">{player.team ?? 'FA'}</span>
          {/* Pulled in by the space that follows the dot, so the dot sits evenly between team and game. The dot stays
              whole and the rest truncates on its own, so a team name in it (itself truncating) ends in one clean
              ellipsis rather than being cut mid-letter under another. */}
          {sub ? (
            <span className="ff-pn-sub -ml-0.5 flex min-w-0 items-baseline gap-[0.3em]">
              <span className="shrink-0">·</span>
              <span className="min-w-0 truncate">{sub}</span>
            </span>
          ) : null}
        </span>
      </span>
    </span>
  )
}

export default PlayerName
