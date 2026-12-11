/** How much each suggested trade shows on the Trades page: one row, the players, or everything. */
export type TradeView = 'summary' | 'players' | 'breakdown'

export const DEFAULT_TRADE_VIEW: TradeView = 'players'

/** A saved trade view, or the default for anything else. */
export const readTradeView = (v: unknown): TradeView => (v === 'summary' || v === 'players' || v === 'breakdown' ? v : DEFAULT_TRADE_VIEW)
