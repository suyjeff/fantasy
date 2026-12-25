import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { POS_FILTERS, matchesPos, matchesQuery, type PosFilter } from '@/engine/availability'
import { bestLineup } from '@/engine/lineup'
import { useAvailability } from '@/shared/hooks/useAvailability'
import { useFantasy } from '@/shared/store/fantasy'
import { PlayerAvatar, RowCover, isOut, usePhone, Segmented, Sheet, SheetBody, SheetClose, SheetNavContext, cx, fmt } from '@/shared/ds'
import { InjuryTag } from '@/shared/ui/AvailabilityChip'
import { readFactor } from '@/yours/reads'
import { ReadMark } from './ReadMark'

// Who to add: your roster first, by this week's points; then anyone else, free agents and other teams' players,
// by name. One sheet on every screen (a phone's quick-look sheet, a wide screen's side sheet), the field first.

type Pool = 'mine' | 'free' | 'all'
const SKILL = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF'])
const LIMIT = 60

export const Picker = ({
  title,
  pos: startPos = 'ALL',
  taken,
  week,
  onPick,
  onClose,
}: {
  title: string
  /** The position to open on: the one being compared. */
  pos?: PosFilter
  /** Already in the comparison: shown, but not picked again. */
  taken: string[]
  week: number
  onPick: (id: string) => void
  onClose: () => void
}) => {
  const { data, analysis, adjust } = useFantasy('data', 'analysis', 'adjust')
  const { status } = useAvailability(data, analysis)
  const me = analysis.myRosterId
  const [q, setQ] = useState('')
  const [pool, setPool] = useState<Pool>(me != null ? 'mine' : 'all')
  const [pos, setPos] = useState<PosFilter>(startPos)
  const flex = useMemo(() => analysis.slots.find((s) => s.name === 'FLEX')?.eligible ?? ['RB', 'WR', 'TE'], [analysis.slots])
  const listId = useId()
  // A wide screen types at once; on a phone the list leads and the keyboard waits for a tap on the field. After the
  // sheet has taken focus itself (its first frame), so the field keeps it.
  const field = useRef<HTMLInputElement>(null)
  const phone = usePhone()
  useEffect(() => {
    if (phone) return
    const t = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(t)
  }, [phone])
  const pts = useMemo(() => {
    // With your own reads on, as the comparison they are picked for counts them.
    const h = data.horizon.find((x) => x.week === week) ?? data.horizon[0]
    return (id: string) => (h?.pts[id] ?? 0) * (h ? readFactor(adjust.all, id, h.week) : 1)
  }, [data.horizon, week, adjust.all])
  // Your lineup's slots this week, so your players read as the lineup does: QB, RB, FLEX, bench.
  const slotOf = useMemo(() => {
    const best = bestLineup(analysis.slots, me != null ? (analysis.teamById[me]?.players ?? []) : [], data.players, pts)
    const out: Record<string, string> = {}
    best.assignments.forEach((a, i) => a && (out[a.id] = analysis.slots[i].name))
    return out
  }, [me, analysis.teamById, analysis.slots, data.players, pts])

  const rows = useMemo(() => {
    const query = q.trim()
    // A name typed searches everyone, whichever pool is showing: the pool is a way to browse, the field a way to find.
    const base = Object.values(data.players).filter((p) => SKILL.has(p.pos) && (p.team || analysis.rosteredBy[p.id] != null))
    const inPool = (
      query ? base.filter((p) => matchesQuery(p, query)) : base.filter((p) => (pool === 'mine' ? analysis.rosteredBy[p.id] === me : pool === 'free' ? analysis.rosteredBy[p.id] == null : true))
    ).filter((p) => query || matchesPos(p, pos, flex))
    // Yours first when searching; anyone ruled out last, whatever his projection says.
    const weight = (id: string) => pts(id) + (analysis.rosteredBy[id] === me ? 1000 : 0) * (query ? 1 : 0) - (isOut(data.players[id]?.injury) ? 2000 : 0)
    return inPool
      .filter((p) => pool === 'mine' && !query ? true : pts(p.id) > 0 || analysis.rosteredBy[p.id] != null)
      .sort((a, b) => weight(b.id) - weight(a.id) || a.name.localeCompare(b.name))
      .slice(0, LIMIT)
  }, [q, pool, pos, flex, data.players, analysis.rosteredBy, me, pts])

  return (
    <Sheet label={title} onClose={onClose} width={420}>
      {({ close }) => (
        <SheetNavContext.Provider value={{ close, phone }}>
          <header className="flex items-start justify-between gap-3 px-4 pb-2 pt-3">
            <h2 className="min-w-0 text-16 font-medium text-ff-text">{title}</h2>
            <SheetClose />
          </header>
          <div className="flex flex-col gap-2 border-b border-ff-line px-4 pb-3">
            <input
              ref={field}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search any player or team"
              aria-label="Search players"
              aria-controls={listId}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              className="h-ctl-lg w-full border border-ff-line2 bg-ff-panel px-2.5 text-16 text-ff-text placeholder:text-ff-muted focus:border-ff-accent/70 focus:outline-hidden md:text-13 [&::-webkit-search-cancel-button]:hidden"
            />
            {!q.trim() && (
              <Segmented<Pool>
                block
                size="sm"
                label="Players to show"
                value={pool}
                onChange={setPool}
                options={[...(me != null ? [{ key: 'mine' as const, label: 'Your team' }] : []), { key: 'free', label: 'Free agents' }, { key: 'all', label: 'Everyone' }]}
              />
            )}
            {!q.trim() && (
              <Segmented<PosFilter> block size="sm" label="Position" value={pos} onChange={setPos} options={POS_FILTERS.map((k) => ({ key: k, label: k === 'ALL' ? 'All' : k === 'FLEX' ? 'Flex' : k }))} />
            )}
          </div>
          <SheetBody>
            <ul id={listId} aria-label="Players" className="rule-y rule-ff-line">
              {rows.map((p) => {
                const own = status(p.id)
                const off = taken.includes(p.id)
                const slot = own.kind === 'mine' ? (slotOf[p.id] ?? 'BN') : null
                return (
                  <li key={p.id} className={cx('relative flex min-h-12 w-full items-center gap-3 px-4 py-2 transition-colors', off ? 'opacity-50' : 'hover:bg-ff-raised active:bg-ff-raised')}>
                    {!off && (
                      <RowCover
                        label={`${p.name}, ${p.pos} ${p.team ?? 'FA'}, ${own.kind === 'mine' ? `yours${slot && slot !== 'BN' ? `, starting at ${slot}` : ', bench'}` : own.kind === 'team' ? (analysis.teamById[own.rosterId]?.name ?? 'another team') : own.kind === 'waivers' ? 'on waivers' : 'free agent'}, ${pts(p.id) > 0 ? `${fmt(pts(p.id))} points` : 'no projection'}`}
                        onClick={() => {
                          onPick(p.id)
                          close()
                        }}
                      />
                    )}
                      <PlayerAvatar id={p.id} player={p} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-13 font-medium text-ff-text">{p.name}</span>
                          {p.injury && <InjuryTag status={p.injury} />}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 font-mono text-10.5 text-ff-muted">
                          <span className="shrink-0">
                            {p.pos} · {p.team ?? 'FA'}
                          </span>
                          {own.kind !== 'mine' && <span className="min-w-0 truncate font-sans">{own.kind === 'fa' ? 'FA' : own.kind === 'waivers' ? 'waivers' : (analysis.teamById[own.rosterId]?.name ?? '')}</span>}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        <span className="flex items-baseline gap-1.5">
                          {pts(p.id) > 0 && <ReadMark read={readFactor(adjust.all, p.id, week)} />}
                          <span className="num text-13 text-ff-text">{pts(p.id) > 0 ? fmt(pts(p.id)) : '–'}</span>
                        </span>
                        <span className={cx('font-mono text-10 leading-none', slot && slot !== 'BN' ? 'text-ff-accent' : 'text-ff-muted')}>{off ? 'added' : (slot ?? 'pts')}</span>
                      </span>
                  </li>
                )
              })}
            </ul>
            {!rows.length && <p className="px-4 py-8 text-center text-13 text-ff-muted">No player matches “{q.trim()}”.</p>}
          </SheetBody>
        </SheetNavContext.Provider>
      )}
    </Sheet>
  )
}
