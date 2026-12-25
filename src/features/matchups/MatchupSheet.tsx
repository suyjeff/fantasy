import React from 'react'
import { not } from '@/engine/slate'
import { lastName } from '@/shared/lib/names'
import { useFantasy } from '@/shared/store/fantasy'
import { Benches, Deciders, LineupDuel, decidedBy, useMatchups } from '@/shared/ui/matchup'
import { PairLead, SheetBody, SheetContent, SheetHeader, SheetSection, useSheet, Avatar, Chip, ScoreState, odds, ChevronIcon } from '@/shared/ds'
import { CLOSE_GAME } from '@/shared/lib/labels'
import { AskGm } from '@/features/assistant/AsgmButtons'
import { MatchupPreview, playoffRoundOf } from './MatchupPreview'
import { OneGameNote } from './OneGameNote'
import { useOneGame } from '@/shared/hooks/useOneGame'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import { gameStakes } from '@/shared/ui/playoffs/Status'

/**
 * One fantasy matchup over the page: the score as it stands and where it is heading, what it is worth to each side,
 * the players still to decide it, and every slot against its opposite. Managers and players open their own sheets.
 */
const MatchupSheet = ({ week, a, b }: { week: number; a: number; b: number }) => {
  const { data, analysis, go } = useFantasy('data', 'analysis', 'go')
  const { close } = useSheet()
  const { read, slate } = useMatchups()
  const m = read(a, b)
  // A playoff game: its round leads, and the sheet previews it (thin spots, when each side plays, your lean).
  const round = playoffRoundOf(data, a, b, week)
  const one = useOneGame()
  const po = usePlayoffs()
  const A = analysis.teamById[a]
  const B = analysis.teamById[b]
  const surname = (id: string) => (data.players[id] ? lastName(data.players[id].name) : id)
  const header = (
    <SheetHeader
      lead={<PairLead a={<Avatar src={A?.avatar ?? null} name={A?.name ?? '?'} fill />} b={<Avatar src={B?.avatar ?? null} name={B?.name ?? '?'} fill />} />}
      eyebrow={
        <>
          {round && <span className="text-ff-accent">{round}</span>}
          <span>wk {week}</span>
          {m?.close && <Chip tone="warn">{CLOSE_GAME}</Chip>}
          {/* Final and live in the tag every game and bracket sheet uses; before and between, in words. */}
          {m &&
            (m.kindA === 'final' && m.kindB === 'final' ? (
              <ScoreState kind="final" />
            ) : m.kindA === 'live' || m.kindB === 'live' ? (
              <ScoreState kind="live" />
            ) : m.started ? (
              <span className="text-ff-text2">under way</span>
            ) : (
              <span>projected</span>
            ))}
        </>
      }
      title={
        <>
          {A?.name} <span className="text-ff-muted">vs</span> {B?.name}
        </>
      }
    />
  )

  if (!m)
    return (
      <SheetContent>
        {header}
        <p className="border-t border-ff-line px-4 py-4 text-12.5 text-ff-muted">This matchup isn&apos;t on this week&apos;s schedule.</p>
      </SheetContent>
    )

  const nameOf = (t: number) => analysis.teamById[t]?.name ?? '?'
  const sA = po.set ? gameStakes(po, a, nameOf) : null
  const sB = po.set ? gameStakes(po, b, nameOf) : null
  const stA = slate.managers[a]?.stakes
  const stB = slate.managers[b]?.stakes
  const worth = (s: typeof stA) => (s ? Math.round((s.win.playoffs - s.loss.playoffs) * 100) : null)
  const deciding = decidedBy(m, surname)
  return (
    <SheetContent>
      {header}
      <SheetBody>
        <div className="border-t border-ff-line">
          <LineupDuel m={m} variant="sheet" />
        </div>
        {(() => {
          // Your own matchup, still to be decided and not a sure thing: what can you still do to win it?
          const me = analysis.myRosterId
          const mine = me === a || me === b
          const done = m.kindA === 'final' && m.kindB === 'final'
          const p = me === a ? m.p : not(m.p)
          if (!mine || done || p == null || p > 0.85 || p < 0.1) return null
          const opp = me === a ? B : A
          const label = `${A?.name ?? '?'} vs ${B?.name ?? '?'}, wk ${week}`
          return (
            <div className="flex items-center justify-between gap-3 border-b border-ff-line px-4 py-2">
              <span className="min-w-0 truncate text-12 text-ff-text2">
                You&apos;re {odds(p)} to win{round && one?.lean && one.week === week ? <>: lean on <span className="font-medium text-ff-text">{one.lean}</span></> : null}
              </span>
              <AskGm
                prompt={
                  round
                    ? `How do I beat ${opp?.name ?? 'them'} in the ${round.toLowerCase()}? I'm ${odds(p)} to win${deciding ? `, and it comes down to ${deciding}` : ''}.`
                    : `How do I beat ${opp?.name ?? 'them'} in week ${week}? I'm ${odds(p)} to win${deciding ? `, and it comes down to ${deciding}` : ''}.`
                }
                leave={close}
                context={{ view: 'sheet/matchup', label, focus: { kind: 'matchup', week, rosterIds: [a, b], label } }}
              />
            </div>
          )
        })()}
        {round && one?.lean && (one.opponent === a || one.opponent === b) && one.week === week && (
          <OneGameNote one={one} name={(id) => data.players[id]?.name ?? id} compact />
        )}
        {round && <MatchupPreview m={m} me={analysis.myRosterId} />}
        {po.set && (sA || sB) && (
          // What the game is for on each side: the title odds a win carries, a place, or the toilet bowl's last place.
          <SheetSection title="At stake">
            <dl className="grid gap-1 text-12.5">
              {([
                [A, sA],
                [B, sB],
              ] as const).map(([t, x]) =>
                x ? (
                  <div key={t?.rosterId} className="flex min-w-0 items-baseline justify-between gap-3 border-t border-ff-line/60 pt-1.5 first:border-t-0 first:pt-0">
                    <dt className="min-w-0 truncate text-ff-text">{t?.name}</dt>
                    <dd className="shrink-0 text-ff-text2">
                      {x.label === 'Title with a win' ? (
                        <>
                          <span className="num font-medium text-ff-text">{x.value}</span> title with a win
                        </>
                      ) : x.label === 'Last place' ? (
                        <>
                          <span className="num font-medium text-ff-text">{x.value}</span> to finish last
                        </>
                      ) : (
                        <>{x.value}</>
                      )}
                    </dd>
                  </div>
                ) : null,
              )}
            </dl>
          </SheetSection>
        )}
        {/* Playoff odds are settled once the playoffs start: a game now decides who goes on, which the odds above say. */}
        {!round && (stA || stB) && (
          // What this game does to each side's playoff odds: a small table, win against loss.
          <SheetSection title="Playoff odds">
            <table className="w-full text-12.5">
              <thead>
                <tr className="ff-label text-start">
                  <th className="pb-1 font-normal">
                    <span className="sr-only">Team</span>
                  </th>
                  <th className="w-16 pb-1 text-end font-normal">win</th>
                  <th className="w-16 pb-1 text-end font-normal">loss</th>
                  <th className="w-16 pb-1 text-end font-normal">at stake</th>
                </tr>
              </thead>
              <tbody>
                {([
                  [A, stA],
                  [B, stB],
                ] as const).map(([t, st]) =>
                  st ? (
                    <tr key={t?.rosterId} className="border-t border-ff-line/60">
                      <td className="max-w-0 truncate py-1.5 text-ff-text">{t?.name}</td>
                      <td className="num py-1.5 text-end text-ff-text">{odds(st.win.playoffs, st.win.clinch)}</td>
                      <td className="num py-1.5 text-end text-ff-text2">{odds(st.loss.playoffs, st.loss.clinch)}</td>
                      <td className="num py-1.5 text-end font-medium text-ff-text">{worth(st)}%</td>
                    </tr>
                  ) : null,
                )}
              </tbody>
            </table>
          </SheetSection>
        )}
        <SheetSection title="Key players" aside="± win odds">
          {deciding && m.deciders.length > 0 && <p className="mb-2 text-12.5 text-ff-text2">Hinges on {deciding}.</p>}
          <div className="-mx-4">
            <Deciders m={m} limit={5} inset="sheet" />
          </div>
        </SheetSection>
        <SheetSection title="Benches">
          <div className="-mx-4">
            <Benches m={m} a={a} b={b} inset />
          </div>
        </SheetSection>
      </SheetBody>
      <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-ff-line px-4 py-2.5">
        <button
          type="button"
          onClick={() => {
            close()
            go('slate', 'matchups')
          }}
          className="inline-flex shrink-0 items-center gap-1 font-mono text-11 text-ff-text2 hover:text-ff-text"
        >
          All matchups
          <ChevronIcon dir="right" size={10} />
        </button>
      </footer>
    </SheetContent>
  )
}

export default MatchupSheet
