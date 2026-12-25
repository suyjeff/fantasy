/**
 * @vitest-environment jsdom
 * @vitest-environment-options { "url": "https://ff.example.test/?x=1#teams/3" }
 */
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ErrorReport } from '../report'

// What an error report carries and when one goes: src/shared/lib/report and the top-level ErrorBoundary.

// Loaded afresh for each test, so nothing sent or installed carries over.
type Report = typeof import('../report')
let MAX_PER_SESSION: number, STACK_MAX: number
let buildReport: Report['buildReport'], report: Report['report'], reportUrl: Report['reportUrl'], scrub: Report['scrub'], setReportScrub: Report['setReportScrub']
let ErrorBoundary: typeof import('@/shared/shell/ErrorBoundary').ErrorBoundary

let beacon: ReturnType<typeof vi.fn>
const sent = (): ErrorReport[] => beacon.mock.calls.map((c) => JSON.parse(String(c[1])))

beforeEach(async () => {
  vi.stubEnv('PROD', true)
  vi.stubEnv('VITE_FF_GRADES_URL', 'https://worker.test/')
  beacon = vi.fn(() => true)
  Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
  localStorage.clear()
  sessionStorage.clear()
  vi.resetModules()
  ;({ MAX_PER_SESSION, STACK_MAX, buildReport, report, reportUrl, scrub, setReportScrub } = await import('../report'))
  ;({ ErrorBoundary } = await import('@/shared/shell/ErrorBoundary'))
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('scrub', () => {
  it('drops ids, /user/ names, URL queries and the known username', () => {
    expect(scrub('GET https://api.sleeper.app/v1/league/1383663532456833024/users?x=y failed')).toBe('GET https://api.sleeper.app/v1/league/#/users failed')
    expect(scrub('at https://api.sleeper.app/v1/user/someone/leagues')).toBe('at https://api.sleeper.app/v1/user/_/leagues')
    expect(scrub('No user named SomeOne here', ['someone'])).toBe('No user named _ here')
    // Six or more digits go (an ESPN league id), but a stack frame's line and column stay.
    expect(scrub('espn league 4823156 failed')).toBe('espn league # failed')
    expect(scrub('at a (https://ff.sujeff.com/assets/index-Bx3k9qLm.js:1:2345678)')).toBe('at a (https://ff.sujeff.com/assets/index-Bx3k9qLm.js:1:2345678)')
    expect(scrub('at b (https://ff.sujeff.com/assets/index-Bx3k9qLm.js:1234567:89)')).toBe('at b (https://ff.sujeff.com/assets/index-Bx3k9qLm.js:1234567:89)')
  })
})

describe('report', () => {
  it('sends the agreed shape to the worker', () => {
    expect(reportUrl()).toBe('https://worker.test/report')
    const e = new TypeError('x is undefined')
    expect(report(e)).toBe(true)
    const [r] = sent()
    expect(beacon.mock.calls[0][0]).toBe('https://worker.test/report')
    expect(Object.keys(r).sort()).toEqual(['build', 'hash', 'msg', 'stack', 't', 'ua', 'v'])
    expect(r).toMatchObject({ v: 1, msg: 'TypeError: x is undefined', hash: '#teams/3' })
    expect(typeof r.t).toBe('number')
  })

  it('cuts the stack, names a non-Error by its kind and leaves the username out', () => {
    localStorage.setItem('ff:prefs', JSON.stringify({ username: 'someone' }))
    const e = new Error('someone has no league')
    e.stack = 'x'.repeat(10000)
    const r = buildReport(e)
    expect(r.stack.length).toBe(STACK_MAX)
    expect(r.msg).toBe('_ has no league')
    expect(buildReport({ league: { name: 'Private' } }).msg).toBe('Non-Error thrown: Object')
  })

  it("leaves out the loaded league's names and the ids in prefs", () => {
    localStorage.setItem('ff:prefs', JSON.stringify({ username: 'someone', espnLeagueId: '48231', leagueId: null }))
    setReportScrub(['Private League', 'Team Rocket', 'Ash K', null, 'ab'])
    const r = buildReport(new Error('Team Rocket of Private League (espn 48231) by ash k: ab'))
    expect(r.msg).toBe('_ of _ (espn _) by _: ab')
  })

  it('sends a message once, and at most MAX_PER_SESSION a session', () => {
    report(new Error('same'))
    report(new Error('same'))
    for (let i = 0; i < 10; i++) report(new Error(`e${i}`))
    expect(sent().map((r) => r.msg)).toEqual(['same', ...Array.from({ length: MAX_PER_SESSION - 1 }, (_, i) => `e${i}`)])
  })

  it('still caps and dedupes when storage can be read but not written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    report(new Error('same'))
    report(new Error('same'))
    for (let i = 0; i < 10; i++) report(new Error(`e${i}`))
    expect(sent()).toHaveLength(MAX_PER_SESSION)
    expect(sent().filter((r) => r.msg === 'same')).toHaveLength(1)
  })

  it('is off in development and with no worker', () => {
    vi.stubEnv('PROD', false)
    expect(report(new Error('dev'))).toBe(false)
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_FF_GRADES_URL', '')
    expect(report(new Error('no worker'))).toBe(false)
    expect(beacon).not.toHaveBeenCalled()
  })
})

describe('ErrorBoundary', () => {
  it('shows the fallback and reports the render error with its component stack', () => {
    const Boom = () => {
      throw new Error('render failed')
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { getByRole } = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    spy.mockRestore()
    expect(getByRole('alert').textContent).toBe('Something broke.Reload')
    const [r] = sent()
    expect(r.msg).toBe('render failed')
    expect(r.stack).toContain('component stack:')
  })
})
