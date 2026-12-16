import { useState } from 'react'
import type { TrimmedPlayer } from '../../lib/types'
import { cx } from './cx'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')

/**
 * A square picture that never shows the browser's broken-image mark: on a failed load, `fallback` (initials) on the
 * sunken square, or nothing at all when `bare` (a logo on the page itself). `fill` takes its parent's box instead of `size`.
 */
export const Img = ({ src, alt, size = 24, fill, bare, edge = true, className, fallback }: { src: string | null; alt: string; size?: number; fill?: boolean; bare?: boolean; /** A photo's own edge (off for transparent artwork, a team logo). */ edge?: boolean; className?: string; fallback?: string }) => {
  // Remember which src failed, so a slot reused for another image tries again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const failed = failedSrc === src
  // A photo takes a neutral edge inside its own box (styles/fantasy.css, .ff-img-edge), never the theme's tinted
  // hairline, which fringes a picture in the theme's hue; initials and logos keep the slot's hairline frame.
  const photo = !bare && edge && !!src && !failed
  return (
    <span
      className={cx('relative inline-flex shrink-0 items-center justify-center overflow-hidden', !bare && 'bg-ff-sunken text-ff-muted', !bare && !photo && 'ring-1 ring-ff-line', fill && 'size-full [container-type:size]', className)}
      style={fill ? undefined : { width: size, height: size }}
    >
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} className={cx('size-full', bare ? 'object-contain' : 'object-cover object-top', photo && 'ff-img-edge')} />
      ) : fallback ? (
        <span className="font-mono font-medium" style={{ fontSize: fill ? 'max(9px, 36cqi)' : Math.max(9, size * 0.36) }}>
          {fallback}
        </span>
      ) : null}
    </span>
  )
}

export const Avatar = ({ src, name, size = 24, fill }: { src: string | null; name: string; size?: number; fill?: boolean }) => (
  <Img src={src} alt="" size={size} fill={fill} className="rounded-2" fallback={initials(name).slice(0, 1)} />
)

export const playerImage = (id: string, player?: TrimmedPlayer) =>
  player?.pos === 'DEF' ? `https://sleepercdn.com/images/team_logos/nfl/${id.toLowerCase()}.png` : `https://sleepercdn.com/content/nfl/players/thumb/${id}.jpg`

/** Headshot, or the team logo for a defense. */
export const PlayerAvatar = ({ id, player, size = 28, fill, className }: { id: string; player?: TrimmedPlayer; size?: number; fill?: boolean; className?: string }) => (
  <Img src={playerImage(id, player)} alt="" size={size} fill={fill} edge={player?.pos !== 'DEF'} className={cx('rounded-2', player?.pos === 'DEF' && 'bg-transparent', className)} fallback={initials(player?.name ?? id)} />
)
