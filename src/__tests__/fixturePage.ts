// The fixture league in the page's store, for tests that render a page or a sheet.
import { vi } from 'vitest'
import type { LeagueData } from '@/data/useLeagueData'
import type { Analysis } from '@/engine/analysis'
import { sharePlayoffs } from '@/shared/hooks/usePlayoffs'
import { appStore } from '@/shared/store/appStore'
import type { FantasyCtx } from '@/shared/store/fantasy'
import { fixtureLeague } from './assistantFixture'

class Observer { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', Observer)
vi.stubGlobal('IntersectionObserver', Observer)
vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }))

/** The fixture, with any changes, as every league view reads it. */
export const showFixture = (change: (lg: { data: LeagueData; analysis: Analysis }) => { data?: LeagueData; analysis?: Analysis } = () => ({})) => {
  const { data, analysis, models } = fixtureLeague()
  const lg = { data, analysis, ...change({ data, analysis }) }
  const nothing = () => {}
  const fantasy = { ...lg, core: lg.analysis, models, playoffs: sharePlayoffs(lg.data, lg.analysis, models), go: nothing, openPlayer: nothing, openTeam: nothing, openGame: nothing, openMatchup: nothing } as unknown as FantasyCtx
  appStore.set({ fantasy })
  return fantasy
}
