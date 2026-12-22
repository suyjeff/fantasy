import { useState } from 'react'
import { cx } from './cx'
import { fmtSigned } from './format'
import { useWidth } from './hooks'

/**
 * Weekly sparkline with a hover readout, an optional baseline, and an optional
 * faded projection line underneath (same weeks, null where there was none), so
 * a week read against what was expected is one glance.
 */
export const Sparkline = ({
  points,
  projected,
  baseline,
  width: fixed = 96,
  fluid,
  height = 24,
  labels,
}: {
  points: number[]
  projected?: (number | null | undefined)[]
  baseline?: number
  width?: number
  /** Fill the container's width instead of `width`. */
  fluid?: boolean
  height?: number
  labels?: string[]
}) => {
  const [hover, setHover] = useState<number | null>(null)
  const [ref, measured] = useWidth<HTMLSpanElement>(fixed)
  const width = fluid ? measured : fixed
  if (!points.length) return <span className="text-ff-muted">–</span>
  const proj = projected?.some((v) => v != null) ? projected : undefined
  const all = [...points, ...(baseline !== undefined ? [baseline] : []), ...(proj ?? []).filter((v): v is number => v != null)]
  const min = Math.min(...all, 0)
  const max = Math.max(...all, 1)
  const x = (i: number) => (points.length === 1 ? width / 2 : (i / (points.length - 1)) * (width - 6) + 3)
  const y = (v: number) => height - 3 - ((v - min) / (max - min || 1)) * (height - 6)
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const pd = proj ? linePath(proj, x, y) : ''
  const ph = hover !== null ? proj?.[hover] : null
  return (
    <span ref={fluid ? ref : undefined} className={cx('relative align-middle', fluid ? 'block' : 'inline-block')} onMouseLeave={() => setHover(null)}>
      <svg
        width={width}
        height={height}
        className="block text-ff-accent"
        role="img"
        aria-label={`Weekly points: ${points.map((p, i) => p.toFixed(1) + (proj?.[i] != null ? ` (proj ${proj[i]!.toFixed(1)})` : '')).join(', ')}`}
      >
        {baseline !== undefined && <line x1={0} x2={width} y1={y(baseline)} y2={y(baseline)} className="stroke-ff-line2" strokeWidth={1} />}
        {pd && <path d={pd} fill="none" className="stroke-ff-muted" strokeOpacity={0.55} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />}
        <path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(points.length - 1)} cy={y(points[points.length - 1])} r={2.5} fill="currentColor" />
        {points.map((_, i) => (
          <rect key={i} x={x(i) - width / points.length / 2} y={0} width={width / points.length} height={height} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
        {hover !== null && ph != null && <circle cx={x(hover)} cy={y(ph)} r={2.5} className="fill-ff-muted" />}
        {hover !== null && <circle cx={x(hover)} cy={y(points[hover])} r={4} fill="currentColor" className="stroke-ff-panel" strokeWidth={2} />}
      </svg>
      {hover !== null && (
        <span className="pointer-events-none absolute -top-6 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-xs bg-ff-text px-1.5 py-0.5 font-mono text-10.5 text-ff-panel">
          {/* No axis to read the week off, so it leads. */}
          <span className="me-1.5 opacity-70">{labels?.[hover] ?? `Wk ${hover + 1}`}</span>
          <ScoredVs scored={points[hover]} projected={ph} />
        </span>
      )}
    </span>
  )
}

/** A week's readout: what was scored against what was projected, once, "9.6 vs 20.4 proj"; the projection alone before the game. */
export const ScoredVs = ({ scored, projected }: { scored?: number | null; projected?: number | null }) => (
  <>
    {scored != null && <span className="font-medium">{scored.toFixed(1)}</span>}
    {projected != null && (
      <span className="opacity-70">
        {scored != null && ' vs '}
        {projected.toFixed(1)} proj
      </span>
    )}
  </>
)

/** SVG path through the non-null points, breaking the line at each gap. */
export const linePath = (vals: (number | null | undefined)[], x: (i: number) => number, y: (v: number) => number) => {
  let d = ''
  let pen = false
  vals.forEach((v, i) => {
    if (v == null) return void (pen = false)
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    pen = true
  })
  return d
}

/**
 * Per-week change as diverging columns from a zero line: up in the gain color,
 * down in the loss color, a 2px gap between weeks, and a readout on hover.
 */
export const WeekBars = ({
  weeks,
  height = 34,
  barWidth = 9,
  highlight,
}: {
  weeks: { week: number; value: number }[]
  height?: number
  barWidth?: number
  /** Weeks to mark beneath the axis — the fantasy playoffs, say. */
  highlight?: number[]
}) => {
  const [hover, setHover] = useState<number | null>(null)
  if (!weeks.length) return null
  const maxAbs = Math.max(0.5, ...weeks.map((w) => Math.abs(w.value)))
  const step = barWidth + 2
  const width = weeks.length * step
  const mid = height / 2
  const scale = (mid - 2) / maxAbs
  return (
    <span className="relative inline-block align-middle" onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height + 4} role="img" aria-label={weeks.map((w) => `week ${w.week} ${w.value.toFixed(1)}`).join(', ')} className="block">
        <line x1={0} x2={width} y1={mid} y2={mid} className="stroke-ff-line2" strokeWidth={1} />
        {weeks.map((w, i) => {
          const h = Math.max(1, Math.abs(w.value) * scale)
          const up = w.value >= 0
          return (
            <g key={w.week} onMouseEnter={() => setHover(i)}>
              <rect x={i * step} y={0} width={step} height={height + 4} fill="transparent" />
              <rect
                x={i * step + 1}
                y={up ? mid - h : mid}
                width={barWidth}
                height={h}
                rx={1.5}
                className={Math.abs(w.value) < 0.05 ? 'fill-ff-line2' : up ? 'fill-ff-pos' : 'fill-ff-neg'}
                opacity={hover === null || hover === i ? 1 : 0.45}
              />
              {highlight?.includes(w.week) && <rect x={i * step + 1} y={height + 2} width={barWidth} height={2} rx={1} className="fill-ff-accent" />}
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <span
          className="pointer-events-none absolute -top-6 z-30 whitespace-nowrap rounded-xs bg-ff-text px-1.5 py-0.5 font-mono text-10.5 text-ff-panel"
          style={{ left: Math.min(hover * step, width - 70) }}
        >
          Wk {weeks[hover].week} · {fmtSigned(weeks[hover].value, 1)}
        </span>
      )}
    </span>
  )
}
