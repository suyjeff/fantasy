import React from 'react'
import { lastName } from '@/shared/lib/names'
import { roundName } from '@/engine/playoffSim'
import { myPlayoffs } from '@/engine/playoffMode'
import type { LeagueData } from '@/data/useLeagueData'
import { useFantasy } from '@/shared/store/fantasy'
import type { MatchupRead } from '@/shared/ui/matchup'
import { dayOf } from '@/shared/ui/slateBits'
import { cx, fmt } from '@/shared/ds'

// A playoff matchup's preview, for its sheet: what round it is, where each side is thin this week, and when each
// side's starters play. The lineups and the odds are the sheet's own (src/features/matchups/MatchupSheet).

/** "Semifinals" for a playoff game between these two this week; null outside the playoffs or for any other game. */
export const playoffRoundOf = (data: LeagueData, a: number, b: number, week: number): string | null => {
  const pm = myPlayoffs(data, a)
  if (!pm.on || pm.week !== week || pm.alive !== true || pm.opponent !== b) return null
  const rounds = data.playoffRounds.filter((r) => r.length)
  const i = rounds.findIndex((r) => r.includes(week))
  if (i < 0) return null
  const teams = Number(data.league.settings?.playoff_teams ?? 0)
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, teams)))
  return roundName(size / 2 ** i)
}

type Weak = { slot: string; id: string; text: string }

/**
 * Where a side is thin this week: slots that score nothing, starters who may not play, and starters near the bottom of
 * everyone starting at their position this week, league-wide. Weakest first, three at most.
 */
const weakSpots = (m: MatchupRead, side: 'a' | 'b', data: LeagueData, peersAt: (pos: string) => Record<string, number>): Weak[] => {
  const out: (Weak & { k: number })[] = []
  for (const r of m.rows) {
    const id = side === 'a' ? r.a : r.b
    const sc = side === 'a' ? r.sa : r.sb
    if (!id || !sc) {
      out.push({ slot: r.slot, id: '', text: 'empty slot', k: 0 })
      continue
    }
    // Only games still to come: a starter already playing is no longer a weakness to plan around.
    if (sc.kind !== 'proj') continue
    const p = data.players[id]
    const status = data.context[id]?.notes.find((n) => n.kind === 'status')
    if (!(sc.proj > 0)) {
      out.push({ slot: r.slot, id, text: 'not expected to play', k: 0 })
      continue
    }
    if (status?.kind === 'status' && status.play < 0.85) {
      out.push({ slot: r.slot, id, text: status.status.toLowerCase(), k: 1 })
      continue
    }
    // Him among them, at his projection here, whether or not his team's best lineup would start him.
    const peers = Object.values({ ...peersAt(p?.pos ?? ''), [id]: sc.proj })
    const rank = peers.filter((x) => x > sc.proj).length + 1
    if (peers.length >= 6 && rank > peers.length * 0.66)
      out.push({ slot: r.slot, id, text: `${fmt(sc.proj)}, ${ordinal(rank)} of the league's ${peers.length} starting ${p?.pos}s`, k: 2 + (peers.length - rank) / peers.length })
  }
  return out.sort((x, y) => x.k - y.k).slice(0, 3)
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

/** When each side's starters play: by kickoff day, then the ones with no game. */
const schedule = (m: MatchupRead, data: LeagueData) => {
  const days = new Map<string, { date: string | null; a: string[]; b: string[] }>()
  for (const r of m.rows)
    for (const side of ['a', 'b'] as const) {
      const id = r[side]
      if (!id) continue
      const team = data.players[id]?.team
      const g = team ? m.gameOf(team) : undefined
      const key = g ? (g.date ?? 'TBD') : 'bye'
      const e = days.get(key) ?? { date: g ? (g.date ?? null) : null, a: [], b: [] }
      e[side].push(id)
      days.set(key, e)
    }
  return [...days.entries()].sort(([x], [y]) => (x === 'bye' ? 1 : y === 'bye' ? -1 : x.localeCompare(y)))
}

export const MatchupPreview = ({ m, me }: { m: MatchupRead; me: number | null }) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  // Every team's starters at a position this week, by projection: what a starter is measured against.
  const peersAt = (pos: string) => {
    const pts = data.projectionsByWeek[m.week] ?? data.horizon.find((h) => h.week === m.week)?.pts ?? {}
    const out: Record<string, number> = {}
    for (const t of analysis.teams)
      for (const x of analysis.needs[t.rosterId]?.slots ?? []) if (x.starter && data.players[x.starter]?.pos === pos && (pts[x.starter] ?? 0) > 0) out[x.starter] = pts[x.starter]
    return out
  }
  const surname = (id: string) => (data.players[id] ? lastName(data.players[id].name) : id)
  // Your opponent's thin spots in your own game; in anyone else's, both sides'.
  const sides: ('a' | 'b')[] = me === m.a.rosterId ? ['b'] : me === m.b.rosterId ? ['a'] : ['a', 'b']
  const weak = sides.map((s) => ({ s, rid: s === 'a' ? m.a.rosterId : m.b.rosterId, xs: weakSpots(m, s, data, peersAt) })).filter((w) => w.xs.length)
  const days = schedule(m, data)
  return (
    <>
      {weak.length > 0 && (
        <section className="border-t border-ff-line px-4 py-3">
          <h3 className="ff-label mb-2">{sides.length === 1 ? 'Where they’re thin' : 'Thin spots'}</h3>
          <ul className="space-y-1.5 text-12.5">
            {weak.flatMap((w) =>
              w.xs.map((x) => (
                <li key={`${w.s}${x.slot}${x.id}`} className="grid grid-cols-[36px_minmax(0,1fr)] items-baseline gap-x-2">
                  <span className="font-mono text-10.5 text-ff-muted">{x.slot}</span>
                  <span className="min-w-0 text-ff-text2">
                    {x.id ? <span className="text-ff-text">{surname(x.id)}</span> : null}
                    {x.id ? ', ' : ''}
                    {x.text}
                  </span>
                </li>
              )),
            )}
          </ul>
        </section>
      )}
      {days.length > 0 && (
        <section className="border-t border-ff-line px-4 py-3">
          <h3 className="ff-label mb-2">When they play</h3>
          <table className="w-full table-fixed text-12">
            <tbody>
              {days.map(([key, d]) => (
                <tr key={key} className="border-t border-ff-line/60 first:border-0 align-baseline">
                  <th scope="row" className="w-[76px] py-1.5 pe-2 text-start font-mono text-10.5 font-normal text-ff-muted">
                    {key === 'bye' ? 'no game' : dayOf(d.date).replace(/,.*$/, '')}
                    {key !== 'bye' && <span className="block">{dayOf(d.date).replace(/^[^,]*,\s*/, '')}</span>}
                  </th>
                  <td className={cx('py-1.5 pe-2 text-ff-text', !d.a.length && 'text-ff-muted')}>
                    <span className="num me-1.5 text-ff-text2">{d.a.length}</span>
                    {d.a.map(surname).join(', ')}
                  </td>
                  <td className={cx('py-1.5 text-end text-ff-text', !d.b.length && 'text-ff-muted')}>
                    {d.b.map(surname).join(', ')}
                    <span className="num ms-1.5 text-ff-text2">{d.b.length}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
