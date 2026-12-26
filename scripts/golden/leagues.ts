// The leagues the golden check runs on. Two come from the repo's own fixtures; the rest are the audit league (a real
// league, anonymized, week 13) read through the app's real loader with its Sleeper responses changed (recordings.ts), so
// the loader, its fallbacks and every adjustment to the horizon are inside the check.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { vi } from 'vitest'
import { loadLeagueData, type LeagueData } from '@/data/loadLeague'
import { clearFantasyCache } from '@/data/sleeper'
import { RECORDINGS, type Recording } from './recordings'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const load = async ({ username, leagueId, at, reply }: Recording): Promise<LeagueData> => {
  vi.setSystemTime(new Date(at))
  vi.stubGlobal('fetch', async (url: string) => reply(String(url)))
  clearFantasyCache()
  return loadLeagueData({ username, leagueId })
}

export const LEAGUES: Record<string, { what: string; load: () => Promise<LeagueData> }> = {
  asgm11: {
    what: 'the assistant fixture: 10 teams, week 11, FAAB, props, consensus, draft, no last season; horizon as captured',
    load: async () => {
      const f = JSON.parse(gunzipSync(readFileSync(join(repo, 'src/__tests__/fixtures/asgm-league.json.gz'))).toString())
      vi.setSystemTime(f.capturedAt)
      return f.data as LeagueData
    },
  },
  ...Object.fromEntries(Object.entries(RECORDINGS).map(([name, { what, read }]) => [name, { what, load: () => load(read()) }])),
}
