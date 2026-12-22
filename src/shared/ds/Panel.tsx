import type { ReactNode } from 'react'
import { Label } from './Text'
import { cx } from './cx'

/** The unit of every page: a hairline box, its title a mono label, with what acts on it at the right. */
export const Panel = ({
  title,
  actions,
  children,
  className,
  bodyClassName,
  pad = true,
  id,
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  pad?: boolean
  id?: string
}) => (
  <section id={id} className={cx('min-w-0 border border-ff-line bg-ff-panel', className)}>
    {(title || actions) && (
      // 32px for a title alone; one that holds a control grows to keep 6px of air above and below it.
      <header className="flex min-h-8 items-center justify-between gap-3 border-b border-ff-line px-3 has-[.h-ctl-sm]:py-1.5 max-md:flex-wrap max-md:gap-y-1 max-md:py-1 max-md:has-[.h-ctl-sm]:py-1.5">
        <span className="flex min-w-0 items-baseline gap-2">{title ? <Label className="truncate text-ff-text2">{title}</Label> : null}</span>
        {actions && <div className="ff-panel-actions flex min-w-0 shrink-0 items-center gap-2 font-mono text-10.5 text-ff-muted">{actions}</div>}
      </header>
    )}
    <div className={cx(pad && 'p-3', bodyClassName)}>{children}</div>
  </section>
)

/**
 * Fills the last row of a hairline grid (cells on a `gap-px` line-coloured background, two columns
 * from `sm`, three from `wide`), so the rules never end in a block of line colour.
 */
export const GridFill = ({ n, wide }: { n: number; wide: 'xl' | '2xl' }) => (
  <>
    {n % 2 === 1 && <div aria-hidden className={cx('hidden bg-ff-panel sm:block', wide === 'xl' ? 'xl:hidden' : '2xl:hidden')} />}
    {n % 3 !== 0 && (
      <div aria-hidden className={cx('hidden bg-ff-panel', wide === 'xl' ? 'xl:block' : '2xl:block', n % 3 === 1 && (wide === 'xl' ? 'xl:col-span-2' : '2xl:col-span-2'))} />
    )}
  </>
)

export const Empty = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <div className="border border-dashed border-ff-line2 px-4 py-10 text-center">
    <div className="text-sm text-ff-text">{title}</div>
    {children && <div className="mx-auto mt-1 max-w-md text-13 text-ff-muted">{children}</div>}
  </div>
)
