// The M.O.N.K.E. and Method tabs, apart from ModelView so the page's routing can read them without loading the view.
export type Sub = 'overview' | 'system' | 'value' | 'availability' | 'forecast' | 'behavior' | 'power' | 'data'
/** M.O.N.K.E.: what the engine is saying and how well it has done. Method: the settings it runs on and how it works them in. */
export const READOUT: Sub[] = ['overview', 'system', 'forecast', 'behavior', 'data']
export const METHOD: Sub[] = ['value', 'power', 'availability']
