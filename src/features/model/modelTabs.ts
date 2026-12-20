// The M.O.N.K.E. and Tuning tabs, apart from ModelView so the page's routing can read them without loading the view.
export type Sub = 'overview' | 'system' | 'value' | 'availability' | 'engine' | 'forecast' | 'backtest' | 'behavior' | 'power' | 'data'
/** M.O.N.K.E.: what the engine is saying and how well it has done. Tuning: what you can change, and the method behind it. */
export const READOUT: Sub[] = ['overview', 'system', 'forecast', 'backtest', 'behavior', 'data']
export const TUNING: Sub[] = ['value', 'power', 'availability', 'engine']
