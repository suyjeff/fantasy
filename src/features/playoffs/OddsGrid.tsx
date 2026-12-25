import { Footnote, N, Panel, cx, fmt, odds, probShade, simOdds } from '@/shared/ds'
import { StickyScroll } from '@/shared/shell/StickyScroll'
import { useFantasy } from '@/shared/store/fantasy'
import PlayoffOddsLink from '@/shared/ui/PlayoffOddsLink'
import TeamName from '@/shared/ui/TeamName'

/** Seed probabilities from the season simulation, one row per team, plus the odds that matter. */
export const OddsGrid = () => {
  const { models, analysis, data } = useFantasy('models', 'analysis', 'data')
  const f = models.forecast!
  const n = analysis.teams.length
  const cut = Number(data.league.settings?.playoff_teams ?? 0)
  const rows = [...analysis.teams]
    .map((t) => ({ id: t.rosterId, mean: f.sim[t.rosterId].seeds.reduce((a, p, i) => a + p * i, 0) }))
    .sort((a, b) => a.mean - b.mean)
  return (
    <Panel title="Where each team finishes" pad={false} actions={<span>darker is likelier</span>}>
      <StickyScroll fade={false}>
        <table className="w-full border-separate border-spacing-0 text-12">
          <thead>
            <tr>
              <th className="ff-label ff-stick sticky inset-s-0 z-10 h-8 border-b border-ff-line bg-ff-panel px-3 text-start font-normal">
                <span className="ff-stick-name">team</span>
              </th>
              {Array.from({ length: n }, (_, i) => (
                <th key={i} data-col={`seed${i + 1}`} className={cx('ff-label h-8 w-11 border-b border-ff-line text-center font-normal', i + 1 === cut && 'border-e border-e-ff-line2')}>
                  {i + 1}
                </th>
              ))}
              {['wins', 'playoffs', 'bye', 'final', 'title'].map((k) => (
                <th key={k} data-col={k} className="ff-label h-8 border-b border-ff-line px-2 text-end font-normal">
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id }) => {
              const s = f.sim[id]
              return (
                <tr key={id}>
                  <td className="ff-stick sticky inset-s-0 z-1 h-8 border-b border-ff-line/60 bg-ff-panel px-3">
                    <span className="ff-stick-name">
                      <span className="flex max-w-[180px]">
                        <TeamName id={id} avatar={false} />
                      </span>
                    </span>
                  </td>
                  {Array.from({ length: n }, (_, i) => {
                    const p = s.seeds[i + 1] ?? 0
                    return (
                      <td
                        key={i}
                        title={`${analysis.teamById[id].name}: ${odds(p)} to finish ${i + 1}`}
                        className={cx('num h-8 border-b border-ff-line/60 text-center text-10.5', p >= 0.25 ? 'text-ff-panel' : p >= 0.02 ? 'text-ff-text2' : 'text-ff-muted/50', i + 1 === cut && 'border-e border-e-ff-line2')}
                        style={{ background: probShade(p) }}
                      >
                        {p >= 0.005 ? odds(p).replace('%', '') : '·'}
                      </td>
                    )
                  })}
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text2">{fmt(s.wins)}</td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text"><PlayoffOddsLink rosterId={s.rosterId}>{simOdds(s, 'playoffs')}</PlayoffOddsLink></td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text2">{simOdds(s, 'bye')}</td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text2">{simOdds(s, 'final')}</td>
                  <td className="num h-8 border-b border-ff-line/60 px-2 text-end text-ff-text">{simOdds(s, 'title')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </StickyScroll>
      <Footnote inset label="How to read the odds">
        <N>100%</N> and <N>0%</N> only once clinched. The rule after seed <N>{cut}</N> is the playoff line.
      </Footnote>
    </Panel>
  )
}
