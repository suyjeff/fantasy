import React from 'react'
import type { Availability } from '@/engine/availability'
import { YOU, YOUR_TEAM, availabilityText, injuryLabel, injuryShort } from '@/shared/lib/labels'
import TeamName from './TeamName'
import { Chip, cx, isOut } from '@/shared/ds'

/** "Your team" (or "You", `short`), one look wherever a team or player is yours. */
export const MineTag = ({ short, className }: { short?: boolean; className?: string }) => (
  <Chip tone="accent" className={className}>
    {short ? YOU : YOUR_TEAM}
  </Chip>
)

/**
 * Where a player stands in this league, as one chip: free to add, a waiver claim (with when he clears), yours, or
 * another team's. That team shows as TeamName (badge, opens its sheet), or as plain text when `teamName` names it.
 */
export const AvailabilityChip = ({ a, teamName, className, short }: { a: Availability; teamName?: (rosterId: number) => string | undefined; className?: string; short?: boolean }) => {
  if (a.kind === 'mine') return <MineTag className={className} />
  if (a.kind === 'team') {
    if (!teamName)
      return (
        <Chip className={className}>
          <TeamName id={a.rosterId} size={14} />
        </Chip>
      )
    const name = availabilityText(a, teamName)
    return (
      <Chip className={cx('max-w-40', className)} title={name}>
        {name}
      </Chip>
    )
  }
  return (
    <Chip
      tone={a.kind === 'fa' ? 'pos' : 'warn'}
      className={className}
      title={a.kind === 'waivers' ? `Recently dropped; on waivers until ${new Date(a.clears).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}` : undefined}
    >
      {availabilityText(a, teamName, short)}
    </Chip>
  )
}

/** His injury designation as a chip, spelled out ("Questionable", "Injured reserve"): for sheets and cards with room. */
export const InjuryChip = ({ status, className }: { status: string; className?: string }) => (
  <Chip tone={isOut(status) ? 'neg' : 'warn'} className={className}>
    {injuryLabel(status)}
  </Chip>
)

/** His injury designation in a name cell or table, as its short code ("Q", "OUT", "IR"); the full word is the tooltip and what a screen reader says. */
export const InjuryTag = ({ status, className }: { status: string; className?: string }) => (
  <span title={injuryLabel(status)} className={cx('shrink-0 font-mono text-9.5 font-semibold uppercase', isOut(status) ? 'text-ff-neg' : 'text-ff-warn', className)}>
    <span aria-hidden>{injuryShort(status)}</span>
    <span className="sr-only">{injuryLabel(status)}</span>
  </span>
)
