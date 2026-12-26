import { describe, expect, it, vi } from 'vitest'
import { ACCEPT_VERSION, CEILING, cleanGrade, clientKey, clientOf, contribute, gradedX, LIMITS, priorFor, RECENTER_V1, TARGET, type Contribution, type StoredGrade } from '../../workers/grades/src/aggregate'
import { ACCEPT, ACCEPT_VERSION as APP_VERSION, managerTerms, type TeamBehavior } from '@/engine/behavior'
import { gradedX as appGradedX, learn, RECENTER_V1 as APP_RECENTER, TARGET as APP_TARGET, type Grades } from '@/yours/grades'
import { fakeKV, get, postTo, type FakeEnv } from './workerFakes'

const g = (over: Partial<StoredGrade> = {}): StoredGrade => ({ key: 'abcd1234', partnerId: 3, grade: 'no', x: 0.5, m: ACCEPT_VERSION, ask: null, at: 1, ...over })
const logit = (p: number) => Math.log(p / (1 - p))

describe('grades worker aggregation', () => {
  it('sums residuals per team and overall, leaving out grades that are rules of their own', () => {
    const c = contribute([g({ key: 'aaaa1' }), g({ key: 'bbbb2', grade: 'yes', x: 0 }), g({ key: 'cccc3', why: 'untouchable', player: '4034' }), g({ key: 'dddd4', partnerId: 5, why: 'dormant' })])
    expect(c.partners[3].n).toBe(2)
    expect(c.partners[3].sum).toBeCloseTo(logit(TARGET.no) - 0.5 + logit(TARGET.yes), 9)
    expect(c.partners[3].untouchable).toEqual(['4034'])
    expect(c.partners[5].dormant).toBe(true)
    expect(c.all.n).toBe(3)
  })

  it('agrees with the app on the targets, the read version, its ceiling and how an older grade is mapped', () => {
    expect(TARGET).toEqual(APP_TARGET)
    expect(ACCEPT_VERSION).toBe(APP_VERSION)
    expect(CEILING).toBeCloseTo(logit(ACCEPT.ceiling), 12)
    expect(RECENTER_V1).toEqual(APP_RECENTER)
    // The app uses the worker's own function: the same residual from the same grade, by construction.
    expect(appGradedX).toBe(gradedX)
  })

  it('maps a version-1 grade onto the current read: deal part by the fitted line, manager part as the manager is now, capped', () => {
    const terms = { v1: 0.3, v2: -1.2 }
    expect(gradedX({ x: 1.5 }, terms)).toBeCloseTo(RECENTER_V1.a + RECENTER_V1.b * (1.5 - 0.3) - 1.2, 12)
    expect(gradedX({ x: 1.5 })).toBeCloseTo(RECENTER_V1.a + RECENTER_V1.b * 1.5, 12)
    // No higher than the current read can go, however generous version 1 was.
    expect(gradedX({ x: 9 })).toBe(CEILING)
    expect(gradedX({ x: 9 }, { v1: 0, v2: 0.5 })).toBe(CEILING)
    // A grade on this read is taken as given.
    expect(gradedX({ x: 1.5, m: ACCEPT_VERSION }, terms)).toBe(1.5)
  })

  it('leaves version-1 grades out of the worker\'s sums and passes them on, for the app to take against the manager', () => {
    const c = contribute([g({ key: 'aaaa1', m: undefined, x: 0.4 }), g({ key: 'bbbb2', grade: 'yes', x: 0 }), g({ key: 'cccc3', m: undefined, why: 'fit' })])
    expect(c.partners[3]).toMatchObject({ n: 1, old: [[2, 0.4]] })
    expect(c.partners[3].sum).toBeCloseTo(logit(TARGET.yes), 9)
    expect(c.all.n).toBe(1)
    const p = priorFor({ a: c, b: c }, {}, 'b', 'L', undefined)
    expect(p.partners[3].old).toEqual([[2, 0.4]])
    expect(cleanGrade(g())?.m).toBe(ACCEPT_VERSION)
    expect(cleanGrade({ ...g(), m: 'two' })?.m).toBeUndefined()
    expect(cleanGrade({ ...g(), m: 0 })?.m).toBeUndefined()
  })

  it('does not charge a checked-out manager twice for an old "no way" about idleness', () => {
    const team = (o: Partial<TeamBehavior>): TeamBehavior => ({ rosterId: 3, moves: 1, trades: 0, tradesLast: 0, partners: {}, bought: {}, engagement: 0, lastWeek: 2, dormant: false, ...o })
    const idle = managerTerms(team({ dormant: true }))
    const same = managerTerms(team({ dormant: false }))
    expect(idle.v2).toBeCloseTo(same.v2 - ACCEPT.dormant, 12)
    // Graded "no way" on version 1, when that read had no notion of dormancy.
    const grades: Grades = { k: { partnerId: 3, give: ['a'], get: ['b'], grade: 'no', x: -0.8, ask: null, at: 1 } }
    const flagged = learn(grades, () => undefined, () => idle).partner[3].offset
    const not = learn(grades, () => undefined, () => same).partner[3].offset
    // The current read already takes 1.5 off for checked out; the old grade is re-taken against that read, so its
    // residual is 1.5 less negative and the 1.5 is counted once, not twice.
    expect(flagged - not).toBeCloseTo((ACCEPT.dormant * 1) / (1 + 2), 9)
    expect(flagged).toBeCloseTo((logit(TARGET.no) - gradedX({ x: -0.8 }, idle)) / 3, 9)
  })

  it('takes no residual from a grade whose read the deal itself capped', () => {
    const c = contribute([g({ key: 'aaaa1', x: -4.6, capped: true }), g({ key: 'bbbb2', capped: true, why: 'dormant' })])
    expect(c.partners[3].n).toBe(0)
    expect(c.partners[3].dormant).toBe(true)
    expect(c.all.n).toBe(0)
    expect(cleanGrade(g({ capped: true }))?.capped).toBe(true)
    expect(cleanGrade({ ...g(), capped: 'yes' })?.capped).toBeUndefined()
  })

  it('keeps the smallest balked premium per price scale', () => {
    const c = contribute([g({ key: 'aaaa1', why: 'lopsided', ask: 3, v: 2 }), g({ key: 'bbbb2', why: 'lopsided', ask: 2, v: 2 }), g({ key: 'cccc3', why: 'lopsided', ask: 1, v: 1 })])
    expect(c.partners[3].ask).toEqual({ 1: 1, 2: 2 })
  })

  it('validates grades and drops anything odd', () => {
    expect(cleanGrade(g())).toMatchObject({ partnerId: 3, grade: 'no' })
    expect(cleanGrade(g({ x: 99 }))).toBeNull()
    expect(cleanGrade(g({ grade: 'great' as never }))).toBeNull()
    expect(cleanGrade(g({ key: 'has space!' }))).toBeNull()
    expect(cleanGrade(g({ partnerId: 1.5 }))).toBeNull()
    expect(cleanGrade({ ...g(), ask: 1e9 })).toBeNull()
    expect(cleanGrade(null)).toBeNull()
    // A player id only rides along with "won't move him", and only if it looks like an id.
    expect(cleanGrade({ ...g(), why: 'lopsided', player: '4034' })?.player).toBeUndefined()
    expect(cleanGrade({ ...g(), why: 'untouchable', player: 'Some Name!' })?.player).toBeUndefined()
    expect(cleanGrade({ ...g(), why: 'untouchable', player: '4034' })?.player).toBe('4034')
  })

  it('names a browser by its key, and does not mistake another league for this one', () => {
    expect(clientKey('123', 'abc-1234')).toBe('c:123:abc-1234')
    expect(clientOf('c:123:abc-1234', '123')).toBe('abc-1234')
    expect(clientOf('c:espn:123:abc-1234', 'espn')).toBeNull()
    expect(clientOf('c:espn:123:abc-1234', 'espn:123')).toBe('abc-1234')
    expect(clientOf('c:124:abc-1234', '123')).toBeNull()
  })

  it('builds a prior from the others, never counting your own grades', () => {
    const mine = contribute([g({ key: 'aaaa1' })])
    const theirs = contribute([g({ key: 'bbbb2', grade: 'yes', x: 0 }), g({ key: 'cccc3', partnerId: 4, why: 'dormant' }), g({ key: 'dddd4', why: 'lopsided', ask: 2, v: 2 })])
    const clients: Record<string, Contribution> = { me: mine, them: theirs }
    // Every browser's total by key, this league's two and another league's one.
    const sums = { 'c:9:me': mine.all, 'c:9:them': theirs.all, 'c:8:other': { sum: 10, n: 5 } }
    const p = priorFor(clients, sums, 'me', '9', 2)
    expect(p.clients).toBe(1)
    expect(p.partners[3].n).toBe(theirs.partners[3].n)
    expect(p.partners[3].sum).toBeCloseTo(theirs.partners[3].sum, 12)
    expect(p.partners[3].askCap).toBe(2)
    expect(p.partners[4].dormant).toBe(1)
    // Other browsers' totals stay, yours is taken out.
    expect(p.global.n).toBe(theirs.all.n + 5)
    expect(p.global.sum).toBeCloseTo(theirs.all.sum + 10, 12)
    // A stranger asking sees everyone.
    expect(priorFor(clients, sums, undefined, '9', 2).clients).toBe(2)
    expect(priorFor(clients, sums, undefined, '9', 2).global.n).toBe(mine.all.n + theirs.all.n + 5)
    // A premium on another price scale is not offered.
    expect(priorFor(clients, sums, 'me', '9', 1).partners[3].askCap).toBeNull()
  })
})

describe('POST /grades', () => {
  const post = postTo('/grades')
  const KEY = 'c:9:browser-1'
  const many = (n: number) => Array.from({ length: n }, (_, i) => g({ key: `deal${i}`, at: i }))
  const holding = (grades: StoredGrade[]) => {
    const env: FakeEnv = { GRADES: fakeKV() }
    env.GRADES.store.set(KEY, { value: JSON.stringify(Object.fromEntries(grades.map((x) => [x.key, x]))) })
    return env
  }
  const kept = (env: FakeEnv) => JSON.parse(env.GRADES.store.get(KEY)!.value as string) as Record<string, StoredGrade>
  const send = async (env: FakeEnv, body: Record<string, unknown>) => {
    const r = await post(env, { league: '9', client: 'browser-1', ...body })
    return { status: r.status, body: await r.json() }
  }

  it('adds to what the browser stored, replaces a regrade, and keeps the total beside it', async () => {
    const env: FakeEnv = { GRADES: fakeKV() }
    expect(await send(env, { grades: [g({ key: 'aaaa1' }), g({ key: 'bbbb2' })] })).toEqual({ status: 200, body: { ok: true, stored: 2 } })
    expect(await send(env, { grades: [g({ key: 'bbbb2', grade: 'yes', x: 0, at: 2 }), g({ key: 'cccc3', x: 99 })] })).toEqual({ status: 200, body: { ok: true, stored: 2 } })
    expect(kept(env)).toEqual({ aaaa1: g({ key: 'aaaa1' }), bbbb2: g({ key: 'bbbb2', grade: 'yes', x: 0, at: 2 }) })
    expect(env.GRADES.store.get(KEY)!.metadata).toEqual({ s: Math.round((logit(TARGET.no) - 0.5 + logit(TARGET.yes)) * 1e4) / 1e4, n: 2, m: ACCEPT_VERSION })
  })
  it('removes a grade, and the key with the last one', async () => {
    const env = holding(many(2))
    expect((await send(env, { remove: ['deal0'] })).body).toEqual({ ok: true, stored: 1 })
    expect(Object.keys(kept(env))).toEqual(['deal1'])
    expect((await send(env, { remove: ['deal1'] })).body).toEqual({ ok: true, stored: 0 })
    expect(env.GRADES.store.size).toBe(0)
  })
  it('keeps the newest past the cap', async () => {
    const env = holding(many(LIMITS.perClient))
    expect((await send(env, { grades: [g({ key: 'newest', at: 9999 })] })).body).toEqual({ ok: true, stored: LIMITS.perClient })
    expect(kept(env)).toHaveProperty('newest')
    expect(kept(env)).not.toHaveProperty('deal0')
  })
  it('refuses a bad league, browser or body, storing nothing', async () => {
    const env: FakeEnv = { GRADES: fakeKV() }
    expect(await send(env, { league: 'a b', grades: [g()] })).toEqual({ status: 400, body: { error: 'bad league' } })
    expect(await send(env, { client: 'short', grades: [g()] })).toEqual({ status: 400, body: { error: 'bad client' } })
    expect(await send(env, { grades: [g({ x: 99 })] })).toEqual({ status: 400, body: { error: 'no valid grades' } })
    expect((await post(env, 'nope')).status).toBe(400)
    expect((await post(env, 'x'.repeat(40_001))).status).toBe(413)
    expect(env.GRADES.store.size).toBe(0)
  })
  it('leaves the stored grades alone when they cannot be read, and answers an error so the app sends again', async () => {
    const env = holding(many(50))
    const read = env.GRADES.get
    env.GRADES.get = async () => {
      throw new Error('KV')
    }
    expect((await send(env, { grades: [g({ key: 'aaaa1' })] })).status).toBe(500)
    expect((await send(env, { remove: ['deal0'] })).status).toBe(500)
    expect(Object.keys(kept(env))).toHaveLength(50)
    env.GRADES.get = read
    expect((await send(env, { grades: [g({ key: 'aaaa1' })] })).body).toEqual({ ok: true, stored: 51 })
  })
})

describe('GET /prior', () => {
  const ask = (env: FakeEnv, q: string) => get(env, `/prior?${q}`, undefined, { origin: 'https://ff.sujeff.com' })
  const graded = async () => {
    const env: FakeEnv = { GRADES: fakeKV() }
    const post = postTo('/grades')
    await post(env, { league: '9', client: 'browser-1', grades: [g({ key: 'aaaa1' })] })
    await post(env, { league: '9', client: 'browser-2', grades: [g({ key: 'bbbb2', why: 'lopsided', ask: 2, v: 2 })] })
    await post(env, { league: '8', client: 'browser-3', grades: [g({ key: 'cccc3' })] })
    return env
  }

  it("sums the league's other browsers and every league's residuals, the asker's own left out", async () => {
    const r = await ask(await graded(), 'league=9&client=browser-1&v=2')
    expect(r.status).toBe(200)
    const p = await r.json()
    const residual = logit(TARGET.no) - 0.5
    expect(p).toMatchObject({ clients: 1, global: { n: 2 }, partners: { 3: { n: 1, old: [], dormant: 0, untouchable: [], askCap: 2 } } })
    expect(p.partners[3].sum).toBeCloseTo(residual, 9)
    expect(p.global.sum).toBeCloseTo(2 * residual, 3)
  })
  it('refuses a bad league or browser', async () => {
    const env = await graded()
    expect((await ask(env, 'league=')).status).toBe(400)
    expect((await ask(env, 'league=9&client=short')).status).toBe(400)
  })
  it('gives the last snapshot rather than count a browser it cannot read as empty', async () => {
    const env = await graded()
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const first = await (await ask(env, 'league=9')).json()
      vi.advanceTimersByTime(11 * 60_000)
      const read = env.GRADES.get
      env.GRADES.get = async (key, type) => {
        if (key === 'c:9:browser-2') throw new Error('KV')
        return read(key, type)
      }
      expect(await (await ask(env, 'league=9')).json()).toEqual(first)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('who may call', () => {
  const APP = { 'x-ceeemcee-app': 'ios' }
  const body = { league: '9', client: 'browser-1', grades: [g()] }
  const post = postTo('/grades')

  it('takes the app by its header, with no CORS in the reply', async () => {
    const env: FakeEnv = { GRADES: fakeKV() }
    const r = await post(env, body, { origin: null, headers: APP })
    expect(r.status).toBe(200)
    expect(r.headers.get('access-control-allow-origin')).toBeNull()
    expect((await get(env, '/prior?league=9', undefined, APP)).status).toBe(200)
  })
  it('refuses a request with neither, another value, and another site sending the header', async () => {
    const env: FakeEnv = { GRADES: fakeKV() }
    expect((await post(env, body, { origin: null })).status).toBe(403)
    expect((await get(env, '/prior?league=9')).status).toBe(403)
    expect((await post(env, body, { origin: null, headers: { 'x-ceeemcee-app': '1' } })).status).toBe(403)
    expect((await post(env, body, { origin: 'https://evil.example', headers: APP })).status).toBe(403)
    expect(env.GRADES.store.size).toBe(0)
  })
  it('limits the app by address like any page', async () => {
    const env: FakeEnv = { GRADES: fakeKV() }
    const from = { origin: null, ip: '10.9.9.9', headers: APP }
    for (let i = 0; i < 30; i++) expect((await post(env, body, from)).status).toBe(200)
    expect((await post(env, body, from)).status).toBe(429)
  })
})
