import React, { useState } from 'react'
import { DRAWS, histogram } from '../../lib/startSit'
import type { Summary } from '../../lib/startSit'
import { cx, fmt, pct } from '../ds'

// Every option's simulated week on one axis: the shape of its weeks (a histogram, as a wash in its colour), the middle
// half as a bar, the 10th to 90th as a whisker, the median as a tick. One row each, named at the start, so identity
// never rests on colour; the head-to-head table under it is the table view.

export type OutcomeRow = { key: string; label: React.ReactNode; name: string; slot: string; sum: Summary; draws: Float64Array; top: number }

const BINS = 28
const fill = (slot: string, a = 1) => `rgb(var(--ff-${slot}) / ${a})`

const niceMax = (x: number) => {
  const step = x > 60 ? 20 : x > 30 ? 10 : 5
  return Math.max(step * 2, Math.ceil(x / step) * step)
}

export const Outcomes = ({ rows }: { rows: OutcomeRow[] }) => {
  const [hover, setHover] = useState<string | null>(null)
  const max = niceMax(Math.max(10, ...rows.map((r) => r.sum.p90 * 1.15)))
  const step = max > 60 ? 20 : max > 30 ? 10 : 5
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step)
  const x = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-[minmax(0,5rem)_minmax(0,1fr)_minmax(0,2.5rem)] items-stretch gap-x-2 sm:gap-x-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_minmax(0,3.5rem)]">
        <span />
        <span className="relative h-4">
          {ticks.map((t) => (
            <span key={t} className="num absolute top-0 -translate-x-1/2 font-mono text-9.5 text-ff-muted" style={{ left: x(t) }}>
              {t}
            </span>
          ))}
        </span>
        <span className="text-end font-mono text-9.5 leading-4 text-ff-muted" title="Share of simulated weeks with the top score of the group">
          Top
        </span>
        {rows.map((r) => {
          const h = histogram(r.draws, max, BINS)
          const peak = Math.max(...h, 0.0001)
          const on = hover === r.key
          return (
            <React.Fragment key={r.key}>
              <span className="flex min-w-0 items-center border-t border-ff-line/60 py-2">{r.label}</span>
              <span
                className="ff-canvas relative min-h-11 border-t border-ff-line/60"
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(r.key)}
                onPointerLeave={() => setHover(null)}
                role="img"
                aria-label={`${r.name}: floor ${fmt(r.sum.p10, 0)}, median ${fmt(r.sum.p50, 0)}, ceiling ${fmt(r.sum.p90, 0)}, expected ${fmt(r.sum.mean)}`}
              >
                {ticks.map((t) => (
                  <span key={t} aria-hidden className="absolute inset-y-0 w-px bg-ff-line/70" style={{ left: x(t) }} />
                ))}
                {/* The shape of his weeks: a zero spike for a game he may miss, the long tail of a big one. */}
                <span aria-hidden className="absolute inset-x-0 bottom-1 top-1 flex items-end gap-px">
                  {h.map((v, i) => (
                    <span key={i} className="min-w-0 flex-1" style={{ height: `${(v / peak) * 100}%`, background: fill(r.slot, 0.16) }} />
                  ))}
                </span>
                <span aria-hidden className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{ left: x(r.sum.p10), width: `calc(${x(r.sum.p90)} - ${x(r.sum.p10)})`, background: fill(r.slot) }} />
                <span aria-hidden className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-1" style={{ left: x(r.sum.p25), width: `calc(${x(r.sum.p75)} - ${x(r.sum.p25)})`, background: fill(r.slot) }} />
                <span aria-hidden className="absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-ff-panel" style={{ left: x(r.sum.p50) }} />
                {on && (
                  <span className="pointer-events-none absolute bottom-full z-30 mb-1 -translate-x-1/2 whitespace-nowrap bg-ff-text px-1.5 py-0.5 font-mono text-10.5 text-ff-panel" style={{ left: x(r.sum.p50) }}>
                    {fmt(r.sum.p10, 0)} · {fmt(r.sum.p50, 0)} · {fmt(r.sum.p90, 0)}
                  </span>
                )}
              </span>
              <span className={cx('num flex items-center justify-end border-t border-ff-line/60 text-12.5', r.top >= Math.max(...rows.map((x) => x.top)) ? 'font-medium text-ff-text' : 'text-ff-text2')}>{pct(r.top)}</span>
            </React.Fragment>
          )
        })}
      </div>
      <p className="mt-2 font-mono text-10 leading-normal text-ff-muted">
        {DRAWS.toLocaleString('en-US')} simulated weeks. Bar: middle half · line: 10th–90th · tick: median.
      </p>
    </div>
  )
}
