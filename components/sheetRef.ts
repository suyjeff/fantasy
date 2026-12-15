// What the one detail sheet (components/SheetHost, loaded on first use) can show, apart from the sheet itself so the
// page can keep its trail without loading it.

/** What a sheet can show. Every entity in the app opens one of these. */
export type SheetRef =
  | { kind: 'player'; id: string }
  | { kind: 'team'; id: number }
  | { kind: 'game'; key: string }
  | { kind: 'matchup'; week: number; a: number; b: number }
  /** Your paths into the playoffs. */
  | { kind: 'paths' }
  /** A playoff bracket game, and a playoff round's recap. */
  | { kind: 'bracket'; side: 'winners' | 'losers'; id: number }
  | { kind: 'recap'; round: number }

export const sheetKey = (r: SheetRef) =>
  r.kind === 'bracket'
    ? `b:${r.side}:${r.id}`
    : r.kind === 'recap'
    ? `r:${r.round}`
    : r.kind === 'paths'
    ? 'paths'
    : r.kind === 'player'
    ? `p:${r.id}`
    : r.kind === 'team'
        ? `t:${r.id}`
        : r.kind === 'game'
          ? `g:${r.key}`
          : `m:${r.week}:${Math.min(r.a, r.b)}:${Math.max(r.a, r.b)}`
