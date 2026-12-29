// @vitest-environment jsdom
// The phone's search against this palette, as it draws: the same words find the same players, teams and pages, in the same order.

import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { host, setHost } from '@/data/host'
import { pageItems } from '@/engine/finder'
import { ask, openLeague } from '@/native/__tests__/openLeague'
import { session } from '@/native/session'
import type { SearchSlice } from '@/native/types'
import { appStore } from '@/shared/store/appStore'
import type { FantasyCtx } from '@/shared/store/fantasy'
import CommandPalette from '../CommandPalette'

Element.prototype.scrollIntoView = () => {}

/** Pages the app has nothing for (src/native/screens/players.ts, `NOT_HERE`). */
const later = /^((M\.O\.N\.K\.E\.|Method|Assistant GM)( ›|$)|Settings › (Appearance|Feedback)$)/
const before = host
const none = () => {}
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'] }))
afterEach(cleanup)
afterAll(() => {
  vi.useRealTimers()
  setHost(before)
})

const draw = () => {
  const { data, analysis, models } = session()
  appStore.set({ fantasy: { data, analysis, models, go: none, openPlayer: none, openMatchup: none } as unknown as FantasyCtx })
  const { getByRole } = render(
    <CommandPalette open onClose={none} theme={undefined} scheme="system" onTheme={none} onScheme={none} density="compact" onDensity={none} onReload={none} onTour={none} leagues={[]} onLeague={none} onSettings={none} reveal={null} />,
  )
  /** What it lists for a query, by heading. */
  return (query: string) => {
    fireEvent.change(getByRole('combobox'), { target: { value: query } })
    const out: Record<string, string[]> = { 'Go to': [], Players: [], Teams: [], Actions: [] }
    let heading = ''
    for (const row of getByRole('listbox').children) {
      if (row.getAttribute('role') === 'option') out[heading].push(row.children[1].textContent!)
      else if (row.getAttribute('role') === 'presentation') heading = row.textContent!
    }
    return out
  }
}

describe('the phone finds what the palette finds', () => {
  it.each(['wk13', 'playoffs15'])('%s', async (name) => {
    await openLeague(name)
    const { data, analysis } = session()
    const palette = draw()
    const best = Object.keys(analysis.market).sort((a, b) => analysis.market[b] - analysis.market[a]).map((id) => data.players[id])
    const words = new Set([
      ...pageItems(false).flatMap((x) => [x.label, x.name, x.name.slice(0, 3), ...(x.keywords ?? '').split(' ')]),
      ...analysis.teams.flatMap((t) => [t.name, t.owner, t.name.slice(0, 4)]),
      ...best.slice(0, 40).flatMap((p) => [p.name, p.name.split(' ').at(-1)!.slice(0, 4), `${p.team ?? ''} ${p.pos}`]),
      ...['your matchup', ' Odds ', 'who', 'zzzz', 'a', 'é'],
    ])
    let found = 0
    for (const word of words) {
      if (!word) continue
      const web = palette(word)
      const phone = ask<SearchSlice>('search', { query: word })
      expect(phone.players.map((x) => x.player.name), word).toEqual(web.Players)
      expect(phone.teams.map((x) => x.team.name), word).toEqual(web.Teams)
      // The palette stops at eight pages, some of them ones the phone is still without.
      const pages = phone.pages.map((x) => (x.page.includes('/') ? `${x.section} › ${x.label}` : x.label))
      // Where the phone's screen goes by another name than the web's page.
      const wanted = web['Go to'].filter((x) => !later.test(x)).map((x) => x.replace(/The race$/, 'Playoff odds').replace(/What if$/, 'Playoff Scenarios').replace(/Recommended moves$/, 'Suggested adds').replace(/Every manager$/, 'All managers'))
      expect(pages.slice(0, wanted.length), word).toEqual(wanted)
      found += pages.length + phone.players.length + phone.teams.length
    }
    expect(found).toBeGreaterThan(200)
  }, 60_000)
})
