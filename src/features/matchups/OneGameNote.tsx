import React from 'react'
import type { AsgmContext } from '@/features/assistant/lib'
import { shownCalls, winGain, type OneGame } from '@/engine/oneGame'
import { AskGm } from '@/features/assistant/AsgmButtons'
import { useFantasy } from '@/shared/store/fantasy'
import { cx, fmt, odds } from '@/shared/ds'

/** "4–19": a player's bad week to his good week. */
export const RangeText = ({ r }: { r: { low: number; high: number } }) => (
  <span className="num ms-1 text-11 text-ff-muted" title="A bad week to a good week">
    {fmt(r.low, 0)}–{fmt(r.high, 0)}
  </span>
)

/**
 * Playoff mode's start/sit: one game, so the lineup is set to win it. An underdog needs a big week and leans on
 * ceiling; a favourite needs an ordinary one and leans on floor. Each change says what it gives up in points and what
 * it adds to the odds.
 */
export const OneGameNote = ({
  one,
  name,
  context,
  compact,
}: {
  one: OneGame & { opponent: number; shown?: number }
  name: (id: string) => string
  context?: AsgmContext
  /** Only the changes, for a view that already says the odds and the lean. */
  compact?: boolean
}) => {
  const { analysis } = useFantasy('analysis')
  const teamName = (id: number) => analysis.teamById[id]?.name ?? 'them'
  const lean = one.lean === 'ceiling' ? 'ceiling' : 'floor'
  const calls = shownCalls(one.calls)
  if (compact && !calls.length) return null
  return (
    <div className={cx('border-b border-ff-line py-2 text-12.5 leading-snug', compact ? 'px-4' : 'px-3')}>
      {!compact && (
      <p className="text-ff-text2">
        <span className="num font-medium text-ff-text">{odds(one.shown ?? one.p)}</span> to win vs <span className="text-ff-text">{teamName(one.opponent)}</span>: lean on{' '}
        <span className="font-medium text-ff-text">{lean}</span>
        {calls.length ? '.' : '. Your lineup already does.'}
      </p>
      )}
      {calls.length > 0 && (
        <ul className={cx('space-y-1 text-ff-text', !compact && 'mt-1.5')}>
          {calls.slice(0, 3).map((c) => (
            <li key={c.slot} className="flex flex-wrap items-baseline gap-x-1.5">
              <span>
                Start {name(c.start)}
                <RangeText r={one.range(c.start)} /> over {name(c.sit)}
                <RangeText r={one.range(c.sit)} />
              </span>
              <span className="num text-ff-pos">{winGain(c.dWin)} to win</span>
              {context && calls[0] === c && (
                <AskGm
                  className="ms-auto self-center"
                  prompt={`Playoff game, I'm ${odds(one.shown ?? one.p)} to win. Start ${name(c.start)} over ${name(c.sit)} for the ${c.kind}? They project ${fmt(c.dProj, 1)} apart.`}
                  context={context}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
