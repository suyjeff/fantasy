import { Fragment, useState, type ReactNode } from 'react'
import { useFantasy } from '@/shared/store/fantasy'
import GameSheet from '@/features/matchups/GameSheet'
import MatchupSheet from '@/features/matchups/MatchupSheet'
import PlayerSheet from '@/features/players/PlayerSheet'
import PlayoffPaths from '@/features/playoffs/PlayoffPaths'
import { BracketGameSheet, RoundRecapSheet } from '@/features/playoffs/BracketSheets'
import Sheet, { SheetNavContext } from '@/shared/ds/Sheet'
import TeamSheet from '@/features/teams/TeamSheet'
import { useAsgmContext } from '@/features/assistant/AsgmProvider'
import type { AsgmContext } from '@/features/assistant/lib/types'
import { lastName } from '@/shared/lib/names'
import { sheetKey, type SheetRef } from '@/shared/shell/sheetRef'

/** A sheet's short name (on a way back to it), its dialog's name, what Assistant GM is asked about over it, and its content. */
type Shown = { short: string; label: string; asgm?: AsgmContext; body: ReactNode }

/**
 * The one sheet: whatever is open shows here, always the same width, and opening something from inside it (a player
 * from a team, a manager from a matchup) swaps the content in place, with a way back, rather than stacking panels.
 */
const SheetHost = ({ stack, onBack, onClose }: { stack: SheetRef[]; onBack: () => void; onClose: () => void }) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const top = stack[stack.length - 1]
  // How the sheet got to what it shows now, decided once per change of content: a shorter trail is a step back.
  const [seen, setSeen] = useState<{ key: string; depth: number; step: 'open' | 'push' | 'back' } | null>(null)
  const key = top ? sheetKey(top) : null
  if (!key && seen) setSeen(null)
  else if (key && seen?.key !== key) setSeen({ key, depth: stack.length, step: !seen ? 'open' : stack.length < seen.depth ? 'back' : 'push' })
  /** Null for something no longer in the league (a switch mid-render, a stale link): it opens nothing. */
  const describe = (r: SheetRef): Shown | null => {
    switch (r.kind) {
      case 'player': {
        const name = data.players[r.id]?.name
        return name ? { short: lastName(name), label: `${name} details`, asgm: { view: 'sheet/player', label: name, focus: { kind: 'player', id: r.id, label: name } }, body: <PlayerSheet id={r.id} /> } : null
      }
      case 'team': {
        const name = analysis.teamById[r.id]?.name
        return name ? { short: name, label: `${name} summary`, asgm: { view: 'sheet/team', label: name, focus: { kind: 'team', rosterId: r.id, label: name } }, body: <TeamSheet rosterId={r.id} /> } : null
      }
      case 'matchup': {
        const pair = `${analysis.teamById[r.a]?.name ?? '?'} vs ${analysis.teamById[r.b]?.name ?? '?'}`
        const label = `${pair}, wk ${r.week}`
        return { short: 'matchup', label: pair, asgm: { view: 'sheet/matchup', label, focus: { kind: 'matchup', week: r.week, rosterIds: [r.a, r.b], label } }, body: <MatchupSheet week={r.week} a={r.a} b={r.b} /> }
      }
      case 'game': {
        const game = r.key.split(':')[1]?.replace('@', ' @ ') ?? 'game'
        return { short: game, label: `${game} game`, body: <GameSheet gameKey={r.key} /> }
      }
      case 'paths':
        return { short: 'Paths', label: 'Your playoff paths', body: <PlayoffPaths /> }
      case 'bracket':
        return { short: 'Game', label: 'Playoff game', body: <BracketGameSheet side={r.side} id={r.id} /> }
      case 'recap':
        return { short: 'Recap', label: 'Round recap', body: <RoundRecapSheet round={r.round} /> }
    }
  }
  const shown = top ? describe(top) : null
  // What the sheet shows is what Assistant GM is asked about while it is open.
  useAsgmContext(shown?.asgm ?? null)
  if (!shown) return null
  const prev = stack[stack.length - 2]
  return (
    <Sheet label={shown.label} onClose={onClose} contentKey={sheetKey(top)}>
      {({ close, phone }) => (
        <SheetNavContext.Provider value={{ close, dismiss: onClose, phone, back: prev ? onBack : undefined, backLabel: prev ? (describe(prev)?.short ?? prev.kind) : undefined, step: seen?.step }}>
          <Fragment key={sheetKey(top)}>{shown.body}</Fragment>
        </SheetNavContext.Provider>
      )}
    </Sheet>
  )
}

export default SheetHost
