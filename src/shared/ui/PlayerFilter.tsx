import { useMemo } from 'react'
import type { Analysis } from '@/engine/analysis'
import { POS_FILTERS, type PosFilter } from '@/engine/availability'
import { Segmented, cx } from '@/shared/ds'

/** The positions this league starts, and the ones its flex takes. */
export const useStartable = (slots: Analysis['slots']) =>
  useMemo(
    () => ({ positions: [...new Set(slots.flatMap((s) => s.eligible))], flex: slots.find((s) => s.name === 'FLEX')?.eligible ?? ['RB', 'WR', 'TE'] }),
    [slots],
  )

export const PositionFilter = ({ value, onChange, positions, flex }: { value: PosFilter; onChange: (p: PosFilter) => void } & ReturnType<typeof useStartable>) => (
  <Segmented<PosFilter>
    label="Position"
    value={value}
    onChange={onChange}
    options={POS_FILTERS.filter((p) => p === 'ALL' || (p === 'FLEX' ? flex.length > 1 : positions.includes(p))).map((p) => ({ key: p, label: p === 'ALL' ? 'All' : p }))}
  />
)

export const PlayerSearch = ({ value, onChange, label, placeholder, className }: { value: string; onChange: (q: string) => void; label: string; placeholder: string; className?: string }) => (
  <input
    type="search"
    enterKeyHint="search"
    autoCapitalize="none"
    autoCorrect="off"
    spellCheck={false}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    aria-label={label}
    className={cx(
      'h-ctl-md border border-ff-line bg-ff-panel px-2.5 text-13 text-ff-text outline-hidden placeholder:text-ff-muted focus-visible:border-ff-accent focus-visible:ring-1 focus-visible:ring-ff-accent',
      className,
    )}
  />
)
