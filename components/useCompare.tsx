import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as cmp from '../lib/compare'
import { MAX_COMPARE, type CompareItem, type CompareSet } from '../lib/compare'
import { dealActive, type Deal } from '../lib/deal'
import { writeStored } from '../lib/storage'
import { useFantasy } from './FantasyContext'
import { AddIcon } from './icons'
import { CTL_H, CTL_SQ, cx, type ControlSize } from './ui'
import { feedback } from '../lib/feedback'
import { HapticSwitch } from './HapticSwitch'

// The comparison set (lib/compare), for the whole app: the Trades page's Compare tab shows it; the builder, the
// trade cards and the minimized trades add to it. Kept per league in localStorage, as deals, so it survives a
// reload and prices afresh on new data.

export type CompareApi = {
  items: CompareSet
  full: boolean
  /** Add a deal; the item it went in as (or already was), or null when it could not go in. */
  add: (deal: Deal) => CompareItem | null
  remove: (id: string) => void
  move: (id: string, by: -1 | 1) => void
  replace: (id: string, deal: Deal) => void
  find: (deal: Deal) => CompareItem | null
  /**
   * The comparison item a builder trade came from or went to (by the dock's trade id), so a trade changed after it
   * was added can update its column rather than only add another.
   */
  link: (tradeId: string, itemId: string) => void
  linkOf: (tradeId: string) => CompareItem | null
}

const Ctx = createContext<CompareApi | null>(null)
/** The comparison, or null outside a league view. */
export const useCompare = () => useContext(Ctx)

const read = (key: string): CompareSet => {
  try {
    return cmp.parseCompare(window.localStorage.getItem(key))
  } catch {
    return []
  }
}

export const CompareProvider = ({ children }: { children: ReactNode }) => {
  const { data } = useFantasy()
  const key = cmp.compareKey(data.league.league_id)
  // Read after mounting (the page is prerendered without storage), then kept in step with it.
  const [state, setState] = useState<{ key: string; items: CompareSet } | null>(null)
  // The latest set, ahead of the render that shows it: a change builds on the one before it in the same tick (or on
  // another tab's, not yet rendered), and says what it did rather than what the last render expected.
  const latest = useRef(state)
  const commit = useCallback((next: { key: string; items: CompareSet }) => {
    latest.current = next
    setState(next)
  }, [])
  const links = useRef(new Map<string, string>())
  useEffect(() => {
    // The dock's trade ids start again in another league; its links mean nothing there.
    links.current.clear()
    commit({ key, items: read(key) })
  }, [key, commit])
  // Another tab changed it: take its version.
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === key && commit({ key, items: cmp.parseCompare(e.newValue) })
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [key, commit])
  const items = state && state.key === key ? state.items : NONE
  const [said, setSaid] = useState('')

  /**
   * Change this league's set, and say what it was before and after. Never from the empty stand-in shown before this
   * league's set is read (on mounting, or just after a league switch), which would overwrite the one saved: it is read
   * first.
   */
  const change = useCallback(
    (fn: (s: CompareSet) => CompareSet) => {
      const cur = latest.current
      const before = cur && cur.key === key ? cur.items : read(key)
      const after = fn(before)
      if (after !== before) {
        writeStored(key, cmp.serializeCompare(after))
        commit({ key, items: after })
      } else if (cur?.key !== key) commit({ key, items: before })
      return { before, after }
    },
    [key, commit],
  )

  const api = useMemo<CompareApi>(() => {
    const find = (deal: Deal) => cmp.findDeal(items, deal)
    const letter = (it: CompareItem) => cmp.slotLetter(it.slot)
    return {
      items,
      full: items.length >= MAX_COMPARE,
      find,
      add: (deal) => {
        const { before, after } = change((s) => cmp.addCompare(s, deal).set)
        const item = cmp.findDeal(after, deal)
        if (item && after !== before) setSaid(`Added to compare as trade ${letter(item)}.`)
        else if (!item && dealActive(deal) && before.length >= MAX_COMPARE) setSaid(`Compare holds ${MAX_COMPARE} trades at most. Remove one to add this.`)
        return item
      },
      remove: (id) => {
        const { before, after } = change((s) => cmp.removeCompare(s, id))
        const it = before.find((i) => i.id === id)
        if (it && after !== before) setSaid(`Trade ${letter(it)} removed from compare.`)
      },
      move: (id, by) => void change((s) => cmp.moveCompare(s, id, by)),
      replace: (id, deal) => {
        const { before, after } = change((s) => cmp.replaceCompare(s, id, deal))
        const was = before.find((i) => i.id === id)
        if (!was || after === before) return
        const now = after.find((i) => i.id === id)
        const same = now ? null : cmp.findDeal(after, deal)
        setSaid(now ? `Trade ${letter(now)} updated in compare.` : same ? `Trade ${letter(was)} is now the same as trade ${letter(same)}, so it was taken out of compare.` : '')
      },
      link: (tradeId, itemId) => void links.current.set(tradeId, itemId),
      linkOf: (tradeId) => {
        const id = links.current.get(tradeId)
        return (id && items.find((i) => i.id === id)) || null
      },
    }
  }, [items, change])

  return (
    <Ctx.Provider value={api}>
      {children}
      <p role="status" className="sr-only">
        {said}
      </p>
    </Ctx.Provider>
  )
}

const NONE: CompareSet = []

const CHECK = 'M3.5 7.2l2.4 2.4 4.6-5'
const CROSS_IN = 'M5 5l4 4M9 5l-4 4'
/** The add mark's box (`AddIcon`, 12px), holding a tick or a cross; filled, it marks the deal as in the comparison. */
const Boxed = ({ d, fill, className }: { d: string; fill?: string; className?: string }) => (
  <svg aria-hidden width={12} height={12} viewBox="0 0 14 14" fill="none" strokeLinecap="square" shapeRendering="crispEdges" className={cx('block shrink-0', className)}>
    <rect x="1.5" y="1.5" width="11" height="11" fill={fill ?? 'none'} stroke={fill ?? 'currentColor'} strokeWidth="1" />
    <path d={d} stroke={fill ? 'rgb(var(--ff-panel))' : 'currentColor'} strokeWidth={fill ? 1.5 : 1} shapeRendering="geometricPrecision" />
  </svg>
)

/** The colour of a comparison slot, as a small square: the same colour its column and line carry. */
export const SlotKey = ({ slot, className }: { slot: number; className?: string }) => (
  <span aria-hidden className={cx('inline-block h-2 w-2 shrink-0', className)} style={{ background: `rgb(var(--ff-k${slot + 1}))` }} />
)

/**
 * Add a deal to the comparison, or see that it is in (and take it out). Where the deal came from the comparison and
 * has changed since (`tradeId` links it), it offers to update that column, or add the change as a column of its own.
 */
export const CompareToggle = ({ deal, tradeId, className, size = 'md' }: { deal: Deal; tradeId?: string; className?: string; /** Its step on the control-height scale, to match the row it sits in. */ size?: ControlSize }) => {
  const c = useCompare()
  const item = c?.find(deal) ?? null
  useEffect(() => {
    if (c && item && tradeId) c.link(tradeId, item.id)
  }, [c, item, tradeId])
  if (!c) return null
  const ready = dealActive(deal) && deal.teams.length > 1
  // An empty trade has nothing to put in a column's place.
  const linked = !item && tradeId && ready ? c.linkOf(tradeId) : null
  const base = cx('transition-colors inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap border px-3 text-[12.5px]', CTL_H[size], 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ff-accent/40', className)
  if (item)
    return (
      <button
        type="button"
        aria-pressed
        aria-label={`Comparing as trade ${cmp.slotLetter(item.slot)}`}
        onClick={() => (feedback.toggle(), c.remove(item.id))}
        title={`In compare as trade ${cmp.slotLetter(item.slot)}. Press to take it out.`}
        className={cx(base, 'group border-ff-pos/40 bg-ff-pos/[0.08] text-ff-text hover:border-ff-neg/40 hover:bg-ff-neg/[0.06]')}
      >
        {/* The same word as the button that put it in, and its box in the same place: filled in the colour of its
            column and ticked, so toggling moves nothing. Under the pointer it is an empty box with a cross, to take
            it out. */}
        <Boxed d={CHECK} fill={`rgb(var(--ff-k${item.slot + 1}))`} className="group-hover:hidden" />
        <Boxed d={CROSS_IN} className="hidden text-ff-neg group-hover:block" />
        Compare
        {/* Keyed: the button that takes it out is the one that put it in, so its switch stays put through the tap. */}
        <HapticSwitch key="haptic" />
      </button>
    )
  if (linked)
    return (
      <span className={cx('inline-flex shrink-0', className)}>
        <button
          type="button"
          onClick={() => (feedback.toggle(), c.replace(linked.id, deal))}
          title={`Put this version in place of trade ${cmp.slotLetter(linked.slot)} in compare`}
          className={cx(base, '!ml-0 border-ff-accent/40 bg-ff-accent/[0.08] text-ff-text hover:bg-ff-accent/[0.14]')}
        >
          <SlotKey slot={linked.slot} />
          Update compare
          <HapticSwitch />
        </button>
        {!c.full && (
          <button
            type="button"
            onClick={() => (feedback.toggle(), c.add(deal))}
            aria-label="Add this version to compare as a trade of its own"
            title="Add this version as a trade of its own"
            className={cx(base, CTL_SQ[size], '-ml-px !px-0 border-ff-line2 text-ff-text2 hover:bg-ff-raised hover:text-ff-text')}
          >
            <AddIcon size={12} />
            <HapticSwitch />
          </button>
        )}
      </span>
    )
  if (c.full)
    return (
      <button type="button" disabled title={`Compare holds ${MAX_COMPARE} trades. Remove one there to add this.`} className={cx(base, 'border-ff-line text-ff-muted')}>
        Compare full
      </button>
    )
  return (
    <button
      type="button"
      disabled={!ready}
      onClick={() => (feedback.toggle(), c.add(deal))}
      aria-label="Add to compare"
      title={ready ? 'Add to the comparison on the Trades page' : 'Put players in the trade to compare it'}
      className={cx(base, 'border-ff-line2 bg-ff-panel text-ff-text hover:bg-ff-raised disabled:text-ff-muted disabled:hover:bg-ff-panel')}
    >
      <AddIcon size={12} />
      Compare
      <HapticSwitch key="haptic" disabled={!ready} />
    </button>
  )
}
