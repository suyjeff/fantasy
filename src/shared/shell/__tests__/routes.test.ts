import { describe, expect, it } from 'vitest'
import { SECTIONS, gotoTarget, routeAlias, sectionCode } from '../sections'
import { quickAnswer } from '@/features/assistant/lib/quick'
import { runTool } from '@/features/assistant/lib/tools'
import { fixtureLeague } from '@/__tests__/assistantFixture'
import { sectionContext } from '@/features/assistant/contexts'

describe('old addresses land on the page that took them over', () => {
  it('moves Matchups into Gameday and Power Rank into Teams', () => {
    expect(routeAlias(['matchups'])).toBe('slate/matchups')
    expect(routeAlias(['matchup'])).toBe('slate/week')
    expect(routeAlias(['power'])).toBe('teams')
    expect(routeAlias(['power', 'standings'])).toBe('teams/standings')
    expect(routeAlias(['power', 'rankings'])).toBe('teams/rankings')
    expect(routeAlias(['power', 'odds'])).toBe('playoffs')
    expect(routeAlias(['me', 'waivers'])).toBe('waivers/available')
    expect(routeAlias(['waivers', 'adds'])).toBe('waivers/available')
    expect(routeAlias(['me', 'slots'])).toBe('me/lineup')
    expect(routeAlias(['model', 'system'])).toBe('monke/system')
  })
  it('leaves current addresses alone', () => {
    for (const p of [['teams', '3', 'results'], ['slate', 'games'], ['me', 'lineup'], ['model', 'value'], ['dash']]) expect(routeAlias(p)).toBeNull()
  })
  it('gives the first ten pages a number key, and Assistant GM its G', () => {
    // Start or sit came in past the tenth, so every page's number stayed where it was.
    expect(SECTIONS.map((s) => sectionCode(s.key))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', null, 'G'])
  })
  it('names the Teams tabs and the Gameday matchups for Assistant GM', () => {
    expect(sectionContext('teams', 'rankings', null, 11)).toEqual({ view: 'teams/rankings', label: 'Teams › Power Rank' })
    expect(sectionContext('slate', 'matchups', null, 11)).toEqual({ view: 'slate/matchups', label: 'Gameday › Matchups' })
  })
})

describe('Assistant GM links open the page and tab they name', () => {
  it('opens a tab, and an old page where it went', () => {
    expect(gotoTarget('teams/standings')).toEqual({ section: 'teams', sub: 'standings' })
    expect(gotoTarget('waivers')).toEqual({ section: 'waivers', sub: null })
    expect(gotoTarget('power')).toEqual({ section: 'teams', sub: null })
    expect(gotoTarget('power/standings')).toEqual({ section: 'teams', sub: 'standings' })
    expect(gotoTarget('matchups')).toEqual({ section: 'slate', sub: 'matchups' })
    expect(gotoTarget('nowhere')).toBeNull()
  })
  it('sends a standings answer to the Standings tab', async () => {
    const lg = fixtureLeague()
    const quick = quickAnswer(lg, 'what are the standings')
    const tool = await runTool('standings', {}, lg)
    for (const actions of [quick?.actions, tool.actions]) {
      const go = actions?.find((a) => a.kind === 'goto')
      expect(go && go.kind === 'goto' ? gotoTarget(go.view) : null).toEqual({ section: 'teams', sub: 'standings' })
    }
  })
})
