// A public ESPN league on the phone: found by its number, then opened. It is the audit league in ESPN's shapes
// (scripts/golden/espn.ts), so its week is the Sleeper league's.

import { beforeAll, expect, it } from 'vitest'
import { ESPN_LEAGUE, espnRecording } from '../../../scripts/golden/espn'
import { RECORDINGS } from '../../../scripts/golden/recordings'
import type { EspnFound, LoadedSlice, SettingsSlice, WeekSlice } from '../types'
import { openBundle } from './bare'

let espn: Awaited<ReturnType<typeof espnRecording>>
beforeAll(async () => void (espn = await espnRecording()))

it('finds the league and the teams to pick from', async () => {
  const { engine } = openBundle(espn)
  const found = JSON.parse(await engine.findEspn(ESPN_LEAGUE)) as EspnFound
  expect(found).toMatchObject({ id: ESPN_LEAGUE, league: 'Public League', season: '2026', renews: null })
  expect(found.teams).toHaveLength(12)
  expect(found.teams.map((t) => t.name)).toContain('Dense Tables')
  await expect(engine.findEspn('99')).rejects.toThrow('No ESPN league 99')
  await expect(engine.findEspn('7654321')).rejects.toThrow('private')
})

it('opens as the same league does from Sleeper', async () => {
  const app = openBundle(espn)
  const loaded = JSON.parse(await app.engine.load(JSON.stringify({ provider: 'espn', leagueId: ESPN_LEAGUE, teamId: espn.team }))) as LoadedSlice
  expect(loaded.me).toBe(espn.team)
  app.engine.build()
  const sleeper = openBundle(RECORDINGS.wk13.read())
  await sleeper.load()
  sleeper.engine.build()
  const [ours, theirs] = [app, sleeper].map((x) => JSON.parse(x.engine.ask('week')) as WeekSlice)
  expect(ours.phase).toBe(theirs.phase)
  const said = (w: WeekSlice) => [w.matchup!.a, w.matchup!.b].map((s) => [s.team.name, s.record, s.score, s.left])
  expect(said(ours)).toEqual(said(theirs))
  expect(JSON.parse(app.engine.ask('settings')) as SettingsSlice).toMatchObject({ provider: 'espn', league: 'Public League', seasons: ['2026', '2025', '2024'], team: { id: espn.team } })
}, 30_000)
