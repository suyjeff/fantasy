import { useId, type ReactNode } from 'react'
import { haptic } from '@/shared/lib/haptics'
import { HapticSwitch } from './HapticSwitch'
import { cx } from './cx'

export const Slider = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
  defaultValue,
}: {
  label: ReactNode
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  hint?: ReactNode
  defaultValue?: number
}) => {
  const id = useId()
  const changed = defaultValue !== undefined && Math.abs(value - defaultValue) > step / 2
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-13 text-ff-text">{label}</label>
        <span className="flex items-baseline gap-2">
          {changed && (
            <button
              onClick={() => {
                onChange(defaultValue!)
                haptic.tick()
              }}
              className="font-mono text-10.5 uppercase tracking-wider text-ff-muted hover:text-ff-accent"
              title={`Reset to ${format ? format(defaultValue!) : defaultValue}`}
            >
              reset
              <HapticSwitch />
            </button>
          )}
          <span className={cx('num text-13', changed ? 'text-ff-accent' : 'text-ff-text')}>{format ? format(value) : value}</span>
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format?.(value)}
        onChange={(e) => {
          onChange(Number(e.target.value))
          // One tick a step, as a stepped iOS slider does.
          haptic.tick()
        }}
        className="ff-range mt-1 w-full"
        style={{ ['--fill' as string]: `${((value - min) / (max - min || 1)) * 100}%` }}
      />
      {hint && <p className="mt-0.5 text-11.5 leading-snug text-ff-muted">{hint}</p>}
    </div>
  )
}
