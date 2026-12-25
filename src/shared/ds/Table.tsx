import React, { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronIcon } from './icons'
import { ShowMore } from './ShowMore'
import { cx } from './cx'
import { usePhone } from './hooks'

export type Column<T> = {
  key: string
  label: ReactNode
  align?: 'left' | 'right' | 'center'
  sort?: (row: T) => number | string
  render: (row: T) => ReactNode
  title?: string
  className?: string
  /** Keep this column pinned while the table scrolls sideways (first column on phones). */
  sticky?: boolean
  /** Hide below this breakpoint. */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl'
}

const HIDE: Record<string, string> = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' }

/** Which column a table is sorted on, and which way. */
export type TableSort = { key?: string; desc: boolean }

/** How many rows of a long table show, and how to ask for more. Made by `useRowCap`; `Table` reads it. */
export type RowCap = { limit: number; step: number; more: () => void }

/**
 * The top of a long table, and more on request. `resetKey` is whatever decides which list this is (a filter, a
 * position): when it changes the list starts over at the first batch. Pass the cap to `Table`, which sorts all the
 * rows before it cuts, so a header sort still finds the true top.
 */
export const useRowCap = (step: number, resetKey?: string): RowCap => {
  const [extra, setExtra] = useState(0)
  const [key, setKey] = useState(resetKey)
  // Adjusting state during render (not in an effect) so the new list never paints at the old length.
  if (key !== resetKey) {
    setKey(resetKey)
    setExtra(0)
  }
  return { limit: step + extra, step, more: () => setExtra((e) => e + step) }
}

/** The same on a phone; wider screens get every row. */
export const usePhoneCap = (step: number, resetKey?: string): RowCap => {
  const cap = useRowCap(step, resetKey)
  return usePhone() ? cap : { ...cap, limit: Infinity }
}

export function Table<T>({
  rows,
  columns,
  rowKey,
  defaultSort,
  defaultDesc = true,
  sort: heldSort,
  onSort,
  rowClass,
  onRowClick,
  empty = 'Nothing here yet.',
  maxHeight,
  dense = false,
  expand,
  canExpand,
  defaultOpen,
  cap,
}: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string | number
  /** Show only the first `cap.limit` rows after sorting, with a "Show more" button under the table. */
  cap?: RowCap
  /**
   * The case behind a row, shown beneath it on demand: a toggle opens a full-width band under the
   * row instead of truncating the reasons into a cell. Return null for rows with nothing to add.
   */
  expand?: (row: T) => ReactNode | null
  /**
   * Whether a row has details, answered cheaply. With it, `expand` runs only for open rows; without
   * it, every row's details are built up front to find the ones that are empty.
   */
  canExpand?: (row: T) => boolean
  /** Rows to show open from the start (a prominent note). Each row is opened once; closing it sticks. */
  defaultOpen?: (row: T) => boolean
  defaultSort?: string
  defaultDesc?: boolean
  /**
   * The sort, held by the page instead: for a table whose sort is also set elsewhere (a Sort menu), so a header
   * click and the menu are one choice. With it, `onSort` hears every header click and the defaults are ignored.
   */
  sort?: TableSort
  onSort?: (s: TableSort) => void
  rowClass?: (row: T) => string
  onRowClick?: (row: T) => void
  empty?: ReactNode
  maxHeight?: number
  dense?: boolean
}) {
  const [ownSort, setOwnSort] = useState<TableSort>({ key: defaultSort, desc: defaultDesc })
  const { key: sortKey, desc } = heldSort ?? ownSort
  const setSort = (s: TableSort) => (onSort ? onSort(s) : setOwnSort(s))
  // While columns hide past the right edge, a fade says so; it clears once scrolled to the end.
  const scroller = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const [open, setOpen] = useState<Set<string | number>>(() => new Set())
  const offered = useRef(new Set<string | number>())
  // Rows already on screen at the last paint: one whose note turns prominent after that opens only if it is below the
  // fold, so a note arriving late never pushes the rows being read (or about to be tapped) down the page.
  const painted = useRef(new Set<string | number>())
  // Before paint, so a row that arrives open is drawn open.
  useLayoutEffect(() => {
    if (!defaultOpen || !expand) return
    const add: (string | number)[] = []
    for (const r of rows) {
      const k = rowKey(r)
      // Marked once it has been opened for you (or left shut because it was in view), so each row gets one turn.
      if (offered.current.has(k) || !defaultOpen(r) || (canExpand && !canExpand(r))) continue
      offered.current.add(k)
      if (painted.current.has(k)) {
        // Found by the row itself (it has no toggle until its first note). A row with no box (a hidden tab, a folded
        // panel) is not on screen and opens; one on screen or scrolled past stays shut, as opening it would push down
        // what is being read.
        const box = scroller.current?.querySelector(`tr[data-row-key="${CSS.escape(String(k))}"]`)?.getBoundingClientRect()
        if (box && box.height > 0 && box.top < window.innerHeight) continue
      }
      add.push(k)
    }
    if (add.length) setOpen((o) => new Set([...o, ...add]))
  }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  // The band under an open row spans the visible width, not the table's, so it reads without scrolling sideways.
  const [viewW, setViewW] = useState<number | null>(null)
  // Where the first column's text starts, from the scroller's left edge. The open band's text lines up under it, so the
  // note reads as belonging to the name above it, not to the arrow or the rank.
  const [textX, setTextX] = useState<number | null>(null)
  // A table wider (or taller) than its box must scroll from the keyboard too, so it joins the tab order (2.1.1).
  const [scrolls, setScrolls] = useState(false)
  const id = useId()
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    // Sizes: on mount and whenever the scroller or the table resizes, never per scroll.
    const measure = () => {
      setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4)
      setViewW(el.clientWidth)
      // From the table's own left edge, so sideways scrolling moves both ends together and changes nothing.
      const table = el.firstElementChild
      const cell = !expand ? null : (el.querySelector('tbody td[data-pin]') ?? el.querySelector('tbody tr:not([id]) > td:nth-child(2)'))
      const anchor = cell?.querySelector('.ff-pn-name') ?? cell?.firstElementChild
      setTextX(anchor && table ? Math.round(anchor.getBoundingClientRect().left - table.getBoundingClientRect().left) : null)
      setScrolls(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
    }
    // Scrolling only moves the fade at the right edge; setting the same value again renders nothing.
    const onScroll = () => setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // The table can widen without the scroller resizing (new numbers, late fonts); watch it too.
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', onScroll)
    }
  }, [rows.length, columns.length])
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey)
    if (!col?.sort) return rows
    const s = col.sort
    return [...rows].sort((a, b) => {
      const va = s(a)
      const vb = s(b)
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))
      return desc ? -cmp : cmp
    })
  }, [rows, columns, sortKey, desc])
  const toggle = (c: Column<T>) => {
    if (!c.sort) return
    setSort(sortKey === c.key ? { key: c.key, desc: !desc } : { key: c.key, desc: true })
  }
  const align = (c: Column<T>) => (c.align === 'right' ? 'text-end' : c.align === 'center' ? 'text-center' : 'text-start')
  // Cut after sorting: sorting a header reorders the whole list, not just the rows that happen to be showing.
  const visible = cap && sorted.length > cap.limit ? sorted.slice(0, cap.limit) : sorted
  useEffect(() => {
    painted.current = new Set(visible.map(rowKey))
  })
  const left = sorted.length - visible.length
  const details = !!expand
  const expandable = expand ? visible.filter((r) => (canExpand ? canExpand(r) : expand(r) != null)).map(rowKey) : []
  const hasDetail = new Set(expandable)
  const allOpen = expandable.length > 0 && expandable.every((k) => open.has(k))
  const flip = (k: string | number) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })
  // With a toggle column first, pinned columns sit just right of it.
  // The expand column is 28px, widened to 40px on phones so the arrow is a thumb's target.
  const pin = details ? 'inset-s-7 max-md:inset-s-10' : 'inset-s-0'
  const span = columns.length + (details ? 1 : 0)
  return (
    <div className="relative">
      {more && <div aria-hidden className="pointer-events-none absolute inset-y-0 inset-e-0 z-30 w-8 bg-linear-to-l from-ff-panel to-transparent" />}
      <div
        ref={scroller}
        tabIndex={scrolls ? 0 : undefined}
        className={cx('ff-scroll focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent', maxHeight ? 'overflow-auto' : 'ff-scroll-x')}
        style={maxHeight ? { maxHeight } : undefined}
      >
        <table className="w-full border-collapse text-13">
          <thead className="sticky top-0 z-10">
            <tr>
              {details && (
                <th className="sticky inset-s-0 z-20 h-8 w-7 border-b max-md:w-10 border-ff-line bg-ff-panel p-0">
                  {expandable.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOpen(allOpen ? new Set() : new Set(expandable))}
                      aria-label={allOpen ? 'Collapse all rows' : 'Expand all rows'}
                      title={allOpen ? 'Collapse all' : 'Expand all'}
                      className="flex h-8 w-7 items-center justify-center font-mono text-ff-muted hover:text-ff-text max-md:w-10"
                    >
                      <ChevronIcon dir="right" size={10} open={allOpen} />
                    </button>
                  )}
                </th>
              )}
              {columns.map((c) => (
                <th
                  key={c.key}
                  title={c.title}
                  aria-sort={sortKey === c.key ? (desc ? 'descending' : 'ascending') : undefined}
                  className={cx(
                    'ff-label h-8 whitespace-nowrap border-b border-ff-line bg-ff-panel px-1.5 font-normal first:ps-2.5 last:pe-2.5 sm:px-2 sm:first:ps-3 sm:last:pe-3',
                    align(c),
                    c.sticky && cx('sticky z-20', pin),
                    c.hideBelow && HIDE[c.hideBelow],
                    c.className,
                  )}
                >
                  {/* A sortable header is a button, so the keyboard sorts too (2.1.1); the header cell keeps aria-sort. */}
                  {c.sort ? (
                    <button
                      type="button"
                      onClick={() => toggle(c)}
                      className="-mx-1 inline-flex h-8 select-none items-center whitespace-nowrap px-1 uppercase hover:text-ff-text focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
                    >
                      {c.label}
                      {sortKey === c.key && <span aria-hidden className="ms-0.5 text-ff-text"><ChevronIcon dir={desc ? 'down' : 'up'} size={10} className="align-[-1px]" /></span>}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={span} className="px-3 py-10 text-center text-13 text-ff-muted">
                  {empty}
                </td>
              </tr>
            )}
            {visible.map((row) => {
              const k = rowKey(row)
              const isOpen = hasDetail.has(k) && open.has(k)
              const detail = isOpen && expand ? expand(row) : null
              return (
              <React.Fragment key={k}>
              <tr
                data-row-key={String(k)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onRowClick(row)
                        }
                      }
                    : undefined
                }
                className={cx(
                  // The rule is an inset shadow on the cells, not a border on the row: a collapsed border disappears under pinned cells.
                  'group',
                  !isOpen && '[&>td]:shadow-[inset_0_-1px_0_rgb(var(--ff-line)/0.6)] [&:last-child>td]:shadow-none',
                  onRowClick && 'cursor-pointer focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent',
                  'hover:bg-ff-raised',
                  // An open row keeps the panel's surface and drops its rule, so the band beneath it reads as part of it.
                  rowClass?.(row),
                )}
              >
                {details && (
                  <td className="sticky inset-s-0 z-1 w-7 bg-ff-panel p-0 align-middle max-md:w-10 group-hover:bg-ff-raised">
                    {hasDetail.has(k) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          flip(k)
                        }}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()}
                        aria-expanded={isOpen}
                        aria-controls={`${id}-${k}`}
                        aria-label={isOpen ? 'Hide details' : 'Show details'}
                        className="flex h-[38px] w-7 items-center justify-center text-ff-muted hover:text-ff-text max-md:h-11 max-md:w-10"
                      >
                        <ChevronIcon dir="right" size={12} open={isOpen} className={cx(isOpen && 'text-ff-accent')} />
                      </button>
                    )}
                  </td>
                )}
                {columns.map((c) => (
                  <td
                    key={c.key}
                    data-pin={c.sticky ? '' : undefined}
                    className={cx(
                      // 33 and 39 keep the row pitch the 1px border used to add.
                      dense ? 'h-[33px]' : 'h-[39px]',
                      // Padding only shows when a cell wraps (stacked badges), so it never touches the rules.
                      'whitespace-nowrap px-1.5 py-1 align-middle first:ps-2.5 last:pe-2.5 sm:px-2 sm:first:ps-3 sm:last:pe-3',
                      align(c),
                      c.align === 'right' && 'num',
                      c.sticky && cx('sticky z-1 max-w-[170px] overflow-hidden bg-ff-panel group-hover:bg-ff-raised sm:max-w-[300px]', pin),
                        c.hideBelow && HIDE[c.hideBelow],
                      c.className,
                    )}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
              {isOpen && (
                // Same surface as the row above (rowClass carries the tint of rows like yours), set off from the next row by the usual rule. The rule is drawn here, not on the row: a pinned cell below would paint over a collapsed border.
                <tr id={`${id}-${k}`} className={rowClass?.(row)}>
                  <td colSpan={span} className="p-0">
                    {/* Pinned to the visible width so it wraps there instead of running under the right edge. The left
                        padding puts the 18px mark and its 12px gap just ahead of the name's text, and never closer than 12px to the edge. */}
                    <div
                      className="sticky left-0 min-w-0 max-w-[100vw] border-b border-ff-line/60 pb-1.5 wrap-anywhere [tr:last-child_&]:border-b-0"
                      style={{ width: viewW ?? undefined, ['--ff-reason-pl' as string]: textX != null ? `max(12px, ${textX - 30}px)` : undefined }}
                    >
                      {detail}
                    </div>
                  </td>
                </tr>
              )}
              </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      {cap && left > 0 && (
        <ShowMore className="border-t border-ff-line/60 p-2" step={cap.step} left={left} onMore={cap.more} rows="tbody > tr:not([id])" />
      )}
    </div>
  )
}
