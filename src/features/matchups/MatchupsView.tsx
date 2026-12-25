import React, { useEffect, useState } from 'react'
import { useFantasy } from '@/shared/store/fantasy'
import { providerName } from '@/data/useLeagueData'
import { OddsBar, decidedBy, useMatchups, winText, type MatchupRead } from '@/shared/ui/matchup'
import TeamName from '@/shared/ui/TeamName'
import { Badge, Empty, Panel, Pts, RowCover, Segmented, cx, Footnote } from '@/shared/ds'
import { CLOSE } from '@/shared/lib/labels'
import { lastName } from '@/shared/lib/names'

type View = 'list' | 'grid'

const Score = ({ m, side }: { m: MatchupRead; side: 'a' | 'b' }) => {
  const s = side === 'a' ? m.a : m.b
  return <Pts value={m.started ? s.banked : s.mu} kind={m.started ? (side === 'a' ? m.kindA : m.kindB) : 'proj'} />
}

/** One matchup as a list row: both managers, the scores, the odds between them, and who decides it. Phones stack the two sides. */
const Row = ({ m, mine, surname, open }: { m: MatchupRead; mine: boolean; surname: (id: string) => string; open: () => void }) => {
  const { analysis } = useFantasy('analysis')
  const by = decidedBy(m, surname)
  const label = `Open ${analysis.teamById[m.a.rosterId]?.name} vs ${analysis.teamById[m.b.rosterId]?.name}`
  const side = (k: 'a' | 'b') => {
    const s = k === 'a' ? m.a : m.b
    const p = k === 'a' ? m.p : 1 - m.p
    return (
      <span className="flex items-center gap-2">
        <span className="relative flex min-w-0 flex-1">
          <TeamName id={s.rosterId} size={20} className="text-13" />
        </span>
        <span className="num w-9 text-end text-10.5 text-ff-muted">{winText(m, p)}</span>
        <span className="w-12 text-end text-14 font-medium">
          <Score m={m} side={k} />
        </span>
      </span>
    )
  }
  return (
    // Yours takes the tint your rows have in every table (.ff-mine), so "yours first" can be seen.
    <li className={cx('relative px-3 py-2', mine ? 'bg-ff-accent/8 hover:bg-ff-accent/12' : 'hover:bg-ff-raised/50')}>
      {mine && <span className="sr-only">Your matchup</span>}
      <RowCover label={label} onClick={open} />
      {/* Phones: the two sides stacked, the odds between them. */}
      <div className="space-y-1.5 sm:hidden">
        {side('a')}
        <OddsBar p={m.p} height="h-1" />
        {side('b')}
        {(m.close || by) && (
          <div className="flex items-center gap-1.5 text-11 text-ff-muted">
            {m.close && <Badge tone="warn">{CLOSE}</Badge>}
            <span className="truncate">{by ? (m.deciders.length ? `Hinges on ${by}` : by) : ''}</span>
          </div>
        )}
      </div>
      <div className="hidden grid-cols-[minmax(0,1fr)_3.25rem_minmax(56px,7rem)_3.25rem_minmax(0,1fr)] items-center gap-2 sm:grid lg:grid-cols-[minmax(0,1fr)_3.5rem_8rem_3.5rem_minmax(0,1fr)_minmax(0,14rem)]">
        <span className="relative flex min-w-0">
          <TeamName id={m.a.rosterId} size={20} className="text-13" />
        </span>
        <span className="text-end text-13.5 font-medium">
          <Score m={m} side="a" />
        </span>
        <span className="flex items-center gap-1.5">
          <span className="num w-8 text-end text-10.5 text-ff-muted">{winText(m, m.p)}</span>
          <OddsBar p={m.p} />
          <span className="num w-8 text-10.5 text-ff-muted">{winText(m, 1 - m.p)}</span>
        </span>
        <span className="text-13.5 font-medium">
          <Score m={m} side="b" />
        </span>
        <span className="relative flex min-w-0 justify-end">
          <TeamName id={m.b.rosterId} size={20} reverse className="text-13" />
        </span>
        <span className="hidden min-w-0 items-center gap-1.5 truncate ps-2 text-11.5 text-ff-muted lg:flex">
          {m.close && <Badge tone="warn">{CLOSE}</Badge>}
          <span className="truncate">{by ? (m.deciders.length ? `Hinges on ${by}` : by) : ''}</span>
        </span>
      </div>
    </li>
  )
}

/** One matchup as a card: the two sides stacked, the odds, and what decides it. */
const Card = ({ m, mine, surname, open }: { m: MatchupRead; mine: boolean; surname: (id: string) => string; open: () => void }) => {
  const { analysis } = useFantasy('analysis')
  const by = decidedBy(m, surname)
  const line = (side: 'a' | 'b') => {
    const s = side === 'a' ? m.a : m.b
    const p = side === 'a' ? m.p : 1 - m.p
    return (
      <div className="flex items-center gap-2">
        <span className="relative flex min-w-0 flex-1">
          <TeamName id={s.rosterId} size={22} className="text-13" />
        </span>
        <span className="num w-9 text-end text-10.5 text-ff-muted">{winText(m, p)}</span>
        <span className={cx('w-14 text-end text-16 font-medium', p >= 0.5 ? 'text-ff-text' : 'text-ff-text2')}>
          <Score m={m} side={side} />
        </span>
      </div>
    )
  }
  return (
    <li className={cx('relative flex flex-col gap-2 border bg-ff-panel px-3 py-2.5 transition-colors hover:border-ff-line2', mine ? 'border-ff-accent/50' : 'border-ff-line')}>
      <RowCover label={`Open ${analysis.teamById[m.a.rosterId]?.name} vs ${analysis.teamById[m.b.rosterId]?.name}`} onClick={open} />
      {line('a')}
      <OddsBar p={m.p} height="h-1" />
      {line('b')}
      <div className="flex min-h-[18px] items-center gap-1.5 text-11 text-ff-muted">
        {m.close && <Badge tone="warn">{CLOSE}</Badge>}
        <span className="truncate">{by ? (m.deciders.length ? `Hinges on ${by}` : by) : ''}</span>
      </div>
    </li>
  )
}

/**
 * Every head-to-head this week, Gameday's Matchups tab: a list or a grid, yours first, then the closest, each opening a
 * sheet with the detail (both lineups, who decides it, the benches). Your week draws yours in full.
 */
const MatchupsView = () => {
  const { analysis, data, openMatchup } = useFantasy('analysis', 'data', 'openMatchup')
  const { slate, live, week, read } = useMatchups()
  const [view, setView] = useState<View>('list')
  useEffect(() => {
    try {
      if (window.localStorage.getItem('ff:matchups:view') === 'grid') setView('grid')
    } catch {
      // Storage blocked: the list it is.
    }
  }, [])
  const pickView = (v: View) => {
    setView(v)
    try {
      window.localStorage.setItem('ff:matchups:view', v)
    } catch {
      // Storage blocked: the choice lasts this visit.
    }
  }
  const me = analysis.myRosterId
  const surname = (id: string) => (data.players[id] ? lastName(data.players[id].name) : id)

  if (!live || !slate.matchups.length) return <Empty title="No matchups this week">They appear once {providerName(data.provider)} sets the week&apos;s pairings.</Empty>

  const all = slate.matchups
    .map((x) => {
      // Your side first on yours; otherwise the favorite first.
      const mineHere = x.a.rosterId === me || x.b.rosterId === me
      const first = mineHere ? me! : x.pA >= 0.5 ? x.a.rosterId : x.b.rosterId
      return read(first, first === x.a.rosterId ? x.b.rosterId : x.a.rosterId)
    })
    .filter((x): x is MatchupRead => !!x)
  const mine = all.find((m) => m.a.rosterId === me) ?? null
  // Closest first among the rest, so the games still in doubt lead.
  const rest = all.filter((m) => m !== mine).sort((x, y) => Math.abs(x.p - 0.5) - Math.abs(y.p - 0.5))
  const listed = mine ? [mine, ...rest] : rest
  const open = (m: MatchupRead) => openMatchup(week, m.a.rosterId, m.b.rosterId)
  const close = all.filter((m) => m.close).length

  return (
    <Panel
      title="Every matchup"
      pad={false}
      actions={
        <>
          {close > 0 && <span className="whitespace-nowrap">{close} close</span>}
          <Segmented<View>
          size="sm"
          label="Matchups view"
          value={view}
          onChange={pickView}
          options={[
            { key: 'list', label: 'List', title: 'One row per matchup' },
            { key: 'grid', label: 'Grid', title: 'A card per matchup' },
          ]}
        />
        </>
      }
    >
      {view === 'list' ? (
        <ul className="divide-y divide-ff-line/60">
          {listed.map((m) => (
            <Row key={`${m.a.rosterId}-${m.b.rosterId}`} m={m} mine={m === mine} surname={surname} open={() => open(m)} />
          ))}
        </ul>
      ) : (
        <ul className="ff-grid-gap grid grid-cols-1 p-(--ff-gl) sm:grid-cols-2 xl:grid-cols-3">
          {listed.map((m) => (
            <Card key={`${m.a.rosterId}-${m.b.rosterId}`} m={m} mine={m === mine} surname={surname} open={() => open(m)} />
          ))}
        </ul>
      )}
      <Footnote inset label="Order">{mine ? 'Yours first, then the closest games.' : 'Closest games first.'}</Footnote>
    </Panel>
  )
}

export default MatchupsView
