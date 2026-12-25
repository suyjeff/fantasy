// The leagues the golden check runs on. Two come from the repo's own fixtures; the rest are the audit league (a real
// league, anonymized, week 13) read through the app's real loader with its Sleeper responses changed, so the loader,
// its fallbacks and every adjustment to the horizon are inside the check.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { vi } from 'vitest'
import { loadLeagueData, type LeagueData, type LoadOptions } from '@/data/useLeagueData'
import { clearFantasyCache } from '@/data/sleeper'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const API = 'https://api.sleeper.app/v1'
type Json = any // eslint-disable-line @typescript-eslint/no-explicit-any

let har: Map<string, string> | null = null
const norm = (u: string) => decodeURIComponent(u)
const responses = () => {
  if (har) return har
  const h = JSON.parse(gunzipSync(readFileSync(join(repo, 'scripts/audits/fixture/league.har.gz'))).toString())
  har = new Map(h.log.entries.map((e: Json) => [norm(e.request.url), e.response.content.encoding === 'base64' ? Buffer.from(e.response.content.text, 'base64').toString() : e.response.content.text]))
  return har!
}
const identity = () => JSON.parse(readFileSync(join(repo, 'scripts/audits/fixture/league.json'), 'utf8')) as { username: string; leagueId: string }

type Net = {
  get: (path: string) => Json
  set: (path: string, body: Json) => void
  drop: (re: RegExp) => void
  id: string
}

/** Loads the audit league with its responses changed by `edit`, the clock at `week`'s Wednesday noon UTC. */
const load = async (edit: (n: Net) => void, opts: Partial<LoadOptions> = {}): Promise<LeagueData> => {
  const res = new Map(responses())
  const { username, leagueId } = identity()
  const full = (p: string) => norm(p.startsWith('http') ? p : API + p)
  const net: Net = {
    id: leagueId,
    get: (p) => JSON.parse(res.get(full(p)) ?? 'null'),
    set: (p, b) => void res.set(full(p), JSON.stringify(b)),
    drop: (re) => {
      for (const k of [...res.keys()]) if (re.test(k)) res.delete(k)
    },
  }
  edit(net)
  const state = net.get('/state/nfl')
  const dates = (net.get('https://api.sleeper.app/schedule/nfl/regular/2026') as Json[]).filter((g) => g.week === state.week).map((g) => g.date as string).sort()
  vi.setSystemTime(new Date(Date.parse(`${dates[0]}T12:00:00Z`) - 24 * 3600_000))
  vi.stubGlobal('fetch', async (url: string) => {
    const body = res.get(norm(String(url)))
    return { ok: body != null, status: body != null ? 200 : 404, statusText: '', text: async () => body ?? '', json: async () => JSON.parse(body ?? 'null') }
  })
  clearFantasyCache()
  return loadLeagueData({ username, leagueId, ...opts } as LoadOptions)
}

/** A steady pseudo-random number in (0, 1) from a string. */
const steady = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return ((h >>> 0) + 0.5) / 4294967296
}

/** The league as it stood before week `w` (its rosters then, nothing scored from `w` on). */
const rewind = (n: Net, w: number) => {
  const L = `/league/${n.id}`
  n.set('/state/nfl', { ...n.get('/state/nfl'), week: w, leg: w, display_week: w })
  const lg = n.get(L)
  n.set(L, { ...lg, settings: { ...lg.settings, last_scored_leg: w - 1, leg: w } })
  const games = 'https://api.sleeper.app/schedule/nfl/regular/2026'
  n.set(games, (n.get(games) as Json[]).map((g) => (g.week >= w ? { ...g, status: 'pre_game' } : g)))
  const then = n.get(`${L}/matchups/${w}`) as Json[]
  n.set(
    `${L}/rosters`,
    (n.get(`${L}/rosters`) as Json[]).map((r) => {
      const m = then.find((x) => x.roster_id === r.roster_id)
      return { ...r, players: m.players, starters: m.starters, settings: { division: r.settings.division, waiver_budget_used: Math.round((r.settings.waiver_budget_used * (w - 1)) / 12) } }
    }),
  )
  for (let k = w; k <= 18; k++) {
    n.set(`${L}/matchups/${k}`, (n.get(`${L}/matchups/${k}`) as Json[]).map((m) => ({ ...m, points: 0, starters_points: null, players_points: null })))
    n.drop(new RegExp(`/stats/nfl/regular/2026/${k}$`))
    if (k > w) n.drop(new RegExp(`/league/${n.id}/transactions/${k}$`))
  }
}

/** Plays weeks 13 up to `w`−1: each player at his projection times a steady lognormal luck. Made up, for coverage only. */
const advance = (n: Net, w: number) => {
  const L = `/league/${n.id}`
  n.set('/state/nfl', { ...n.get('/state/nfl'), week: w, leg: w, display_week: w })
  const lg = n.get(L)
  n.set(L, { ...lg, settings: { ...lg.settings, last_scored_leg: w - 1, leg: w } })
  for (let k = 13; k < w; k++) {
    const proj = n.get(`/projections/nfl/regular/2026/${k}`)
    n.set(
      `${L}/matchups/${k}`,
      (n.get(`${L}/matchups/${k}`) as Json[]).map((m) => {
        const pts = Object.fromEntries((m.players as string[]).map((p) => {
          const luck = Math.exp(0.55 * Math.sqrt(-2 * Math.log(steady(`${k}:${p}:a`))) * Math.cos(2 * Math.PI * steady(`${k}:${p}:b`)) - 0.15)
          return [p, Math.round((proj[p]?.pts_half_ppr ?? 0) * luck * 100) / 100]
        }))
        const points = Math.round((m.starters as string[]).reduce((a, p) => a + (pts[p] ?? 0), 0) * 100) / 100
        return { ...m, players_points: pts, starters_points: m.starters.map((p: string) => pts[p] ?? 0), points }
      }),
    )
  }
  n.set(`${L}/rosters`, (n.get(`${L}/rosters`) as Json[]).map((r) => ({ ...r, settings: { division: r.settings.division, waiver_budget_used: r.settings.waiver_budget_used } })))
}

const editLeague = (n: Net, f: (lg: Json) => Json) => n.set(`/league/${n.id}`, f(n.get(`/league/${n.id}`)))

export const LEAGUES: Record<string, { what: string; load: () => Promise<LeagueData> }> = {
  asgm11: {
    what: 'the assistant fixture: 10 teams, week 11, FAAB, props, consensus, draft, no last season; horizon as captured',
    load: async () => {
      const f = JSON.parse(gunzipSync(readFileSync(join(repo, 'src/__tests__/fixtures/asgm-league.json.gz'))).toString())
      vi.setSystemTime(f.capturedAt)
      return f.data as LeagueData
    },
  },
  wk13: { what: 'the audit league as recorded: 12 teams, 2 divisions, week 13, last season linked, props, FAAB', load: () => load(() => {}) },
  wk5: { what: 'the audit league wound back to week 5', load: () => load((n) => rewind(n, 5)) },
  playoffs15: { what: 'the audit league in its first playoff week (weeks 13–14 made up), bracket drawn from the seeds', load: () => load((n) => advance(n, 15)) },
  preseason: {
    what: 'the audit league before week 1: no results, player values from last season’s matchups',
    load: () =>
      load((n) => {
        rewind(n, 1)
        n.set('/state/nfl', { ...n.get('/state/nfl'), season_type: 'pre' })
      }),
  },
  superflex9: {
    what: 'week 9 as a full-PPR superflex league with median games, two-week playoff rounds, no FAAB, no consensus, draft, history or schedule',
    load: () =>
      load((n) => {
        rewind(n, 9)
        editLeague(n, (lg) => ({
          ...lg,
          previous_league_id: null,
          scoring_settings: { ...lg.scoring_settings, rec: 1 },
          roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'SUPER_FLEX', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN'],
          settings: { ...lg.settings, league_average_match: 1, playoff_round_type: 2, waiver_type: 0, divisions: 0, type: 2 },
        }))
        n.drop(/db_fpecr|\/drafts$|\/draft\//)
      }),
  },
  results13: { what: 'week 13 with the projection feed down: priced on results', load: () => load((n) => n.drop(/\/projections\/nfl\/regular\/2026\/1[3-8]$/)) },
}
