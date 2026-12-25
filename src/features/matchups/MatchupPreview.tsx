import { lastName } from '@/shared/lib/names'
import type { MatchupRead } from '@/engine/matchupRead'
import { thinSides, weakSpots, peersAt, kickoffDays } from '@/engine/matchupPreview'
import { useFantasy } from '@/shared/store/fantasy'
import { dayOf } from '@/shared/ui/slateBits'
import { cx } from '@/shared/ds'

// A playoff matchup's preview, for its sheet: what round it is, where each side is thin this week, and when each
// side's starters play. The lineups and the odds are the sheet's own (src/features/matchups/MatchupSheet).

export const MatchupPreview = ({ m, me }: { m: MatchupRead; me: number | null }) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const surname = (id: string) => (data.players[id] ? lastName(data.players[id].name) : id)
  const sides = thinSides(m, me)
  const weak = sides.map((s) => ({ s, rid: s === 'a' ? m.a.rosterId : m.b.rosterId, xs: weakSpots(m, s, data, peersAt(data, analysis, m.week)) })).filter((w) => w.xs.length)
  const days = kickoffDays(m, data)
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
