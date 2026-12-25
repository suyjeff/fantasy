import { PROP_LABEL } from '@/data/lines'
import { useFantasy } from '@/shared/store/fantasy'
import { fmt, pct } from '@/shared/ds'

/** A player's prop lines for the coming week, each read as an expected stat, beside what they add up to. */
const LinesBlock = ({ id }: { id: string }) => {
  const { data } = useFantasy('data')
  const m = data.market!.byId[id]
  return (
    <div>
      <div className="ff-label mb-1 flex justify-between gap-2">
        <span>
          betting lines<span className="ff-wide-only">, wk {data.market!.week}</span>
        </span>
        <span className="num whitespace-nowrap normal-case tracking-normal" title={`Fantasy points the lines imply for wk ${data.market!.week}, against his projection`}>
          <span className="text-ff-text">{fmt(m.pts)}</span> vs {fmt(data.projectionsByWeek[data.market!.week]?.[id] ?? m.sleeper)} proj
        </span>
      </div>
      <div className="border-t border-ff-line/60">
        {m.props.map((p) => (
          <div key={p.stat} className="flex items-center gap-1.5 border-b border-ff-line/60 py-0.5 font-mono text-10.5 last:border-0">
            <span className="flex-1 truncate text-ff-text2">{PROP_LABEL[p.stat] ?? p.stat}</span>
            <span className="w-10 text-end text-ff-text">{p.stat === 'anytime_touchdowns' ? '' : p.line}</span>
            <span className="w-8 text-end text-ff-muted" title="Chance he goes over">
              {p.stat === 'anytime_touchdowns' ? '' : 'o'}
              {pct(p.pOver)}
            </span>
            <span className="w-12 shrink-0 whitespace-nowrap text-end text-ff-text2" title="What the line implies he gets">
              {p.stat === 'anytime_touchdowns' ? `${p.mean.toFixed(2)} td` : `≈${p.mean.toFixed(p.mean < 10 ? 1 : 0)}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}


export default LinesBlock
