// Lays the board out with no holes, whatever sizes its widgets ask for. CSS grid's own placement (row dense) only drops
// each widget where it fits, so any run that does not add up to the full width leaves a gap that nothing closes.
//
// Widgets are placed in the board's order, each at the lowest open stretch of the board (its leftmost, on a tie), and the
// sizes give instead of the board: a widget takes a column or two more or less than it asked for, or a few more rows,
// so every edge meets another. Of the ways to do that, a beam search keeps the one that changes sizes least.
//
// Why there is never a hole: the open stretch is always the lowest, so nothing has been placed below its top yet. It is
// either filled by the next widget, or closed: the widgets over it grow down to its lower neighbour, or, when one of
// them continues past its edge, the widget beside it (which then starts level with it) widens across it.

/** What a widget asks for, in columns and rows. */
export type Ask = {
  id: string
  w: number
  h: number
  /** Its height is its content's (a one-line notice): growing it only adds blank space, so it is the last to. */
  rigid?: boolean
  /** The one being sized by hand: the others make room for it. */
  held?: boolean
}
/** Where a widget goes, in columns and rows from 0. */
export type Slot = { x: number; y: number; w: number; h: number }

type State = { cost: number; /** Each column's depth so far, and the last widget in it. */ depth: number[]; last: number[]; slots: Slot[] }
/** A board one placement on from another, laid out only if it is among the cheapest (most are not). */
type Next = { cost: number; from: State; slot: Slot }

/** How many part-built boards are carried from one widget to the next. */
const BEAM = 64
/** Narrowest a widget is squeezed to, unless it asked for less. */
const NARROW = 3
/** Extra columns and rows a widget may take when it is placed (more only to close the board). */
const WIDER = 2
const TALLER = 2

const costOf = (a: Ask, w: number, h: number, cols: number) => {
  const dw = ((w - a.w) * 12) / cols
  const dh = h - a.h
  // Losing width cuts names short; gaining it, or a row, only adds room.
  const wide = (dw < 0 ? 3 : a.rigid ? 0.1 : 1) * dw * dw
  const tall = dh * dh * (a.rigid ? 12 : 1)
  return (wide + tall) * (a.held ? 25 : 1)
}

const resize = (s: State, asks: Ask[], i: number, to: Slot, cols: number): State => {
  const was = s.slots[i]
  const slots = s.slots.slice()
  const depth = s.depth.slice()
  const last = s.last.slice()
  slots[i] = to
  for (let c = to.x; c < to.x + to.w; c++) {
    // Columns it already had keep whatever is under it.
    if (last[c] !== i && c >= was.x && c < was.x + was.w) continue
    depth[c] = to.y + to.h
    last[c] = i
  }
  return { cost: s.cost - costOf(asks[i], was.w, was.h, cols) + costOf(asks[i], to.w, to.h, cols), depth, last, slots }
}

/** The lowest open stretch: the first run of columns at the least depth. */
const lowest = (depth: number[]) => {
  const y = Math.min(...depth)
  const x = depth.indexOf(y)
  let end = x
  while (end < depth.length && depth[end] === y) end++
  return { x, y, end }
}

/** The ways to close the lowest stretch without a new widget (none once the board's foot is level). */
const close = (s: State, asks: Ask[], cols: number): State[] => {
  const { x, y, end } = lowest(s.depth)
  if (x === 0 && end === cols) return []
  const out: State[] = []
  const above = [...new Set(s.last.slice(x, end))]
  if (above.every((i) => i >= 0 && s.slots[i].x >= x && s.slots[i].x + s.slots[i].w <= end)) {
    const to = Math.min(x > 0 ? s.depth[x - 1] : Infinity, end < cols ? s.depth[end] : Infinity)
    out.push(above.reduce((t, i) => resize(t, asks, i, { ...t.slots[i], h: to - t.slots[i].y }, cols), s))
  }
  const left = x > 0 ? s.last[x - 1] : -1
  if (left >= 0 && s.slots[left].y === y) out.push(resize(s, asks, left, { ...s.slots[left], w: end - s.slots[left].x }, cols))
  const right = end < cols ? s.last[end] : -1
  if (right >= 0 && s.slots[right].y === y) out.push(resize(s, asks, right, { ...s.slots[right], x, w: s.slots[right].x + s.slots[right].w - x }, cols))
  return out
}

const place = (s: State, asks: Ask[], i: number, cols: number): Next[] => {
  const { x, y, end } = lowest(s.depth)
  const room = end - x
  const a = asks[i]
  const least = cols === 12 ? Math.min(a.w, NARROW) : 1
  const out: Next[] = []
  for (let w = least; w <= room; w++) {
    // A single column left over fits nothing, and past a few extra columns only the whole stretch is worth trying.
    if (w !== room && ((room - w === 1 && cols === 12) || w > a.w + WIDER)) continue
    for (let h = a.h; h <= a.h + (a.rigid ? 0 : TALLER); h++) {
      out.push({ cost: s.cost + costOf(a, w, h, cols), from: s, slot: { x, y, w, h } })
    }
  }
  return out
}

const laid = (n: Next | State): State => {
  if (!('from' in n)) return n
  const { x, y, w, h } = n.slot
  const depth = n.from.depth.slice()
  const last = n.from.last.slice()
  depth.fill(y + h, x, x + w)
  last.fill(n.from.slots.length, x, x + w)
  return { cost: n.cost, depth, last, slots: [...n.from.slots, n.slot] }
}

const best = (states: (Next | State)[]) => {
  const seen = new Set<string>()
  const out: State[] = []
  // Cheapest first. Boards that differ only above their foot go on the same way, so the first of them stands for all.
  for (const n of states.sort((a, b) => a.cost - b.cost)) {
    const s = laid(n)
    const key = s.depth.map((d, c) => `${d}.${s.last[c]}.${s.slots[s.last[c]]?.x}.${s.slots[s.last[c]]?.y}`).join()
    if (seen.has(key)) continue
    seen.add(key)
    if (out.push(s) === BEAM) break
  }
  return out
}

/** A slot for each widget: together they tile the board exactly, `cols` across and level at the foot. */
export const pack = (asks: Ask[], cols: number): Map<string, Slot> => {
  const fits = asks.map((a) => ({ ...a, w: Math.max(1, Math.min(cols, a.w)), h: Math.max(1, a.h) }))
  let states: State[] = [{ cost: 0, depth: Array(cols).fill(0), last: Array(cols).fill(-1), slots: [] }]
  fits.forEach((_, i) => {
    const next: Next[] = []
    // Each board takes the widget in its lowest stretch, or closes that one first and tries the next up.
    for (let open = states; open.length; ) {
      next.push(...open.flatMap((s) => place(s, fits, i, cols)))
      open = best(open.flatMap((s) => close(s, fits, cols)))
    }
    states = best(next)
  })
  // Level the foot.
  let done: State | null = null
  for (let open = states; open.length; ) {
    for (const s of open) if (s.depth.every((d) => d === s.depth[0]) && (!done || s.cost < done.cost)) done = s
    open = best(open.flatMap((s) => close(s, fits, cols)))
  }
  return new Map(fits.map((a, i) => [a.id, done!.slots[i]]))
}
