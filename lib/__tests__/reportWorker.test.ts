import { describe, expect, it } from 'vitest'
import worker from '../../workers/grades/src/index'
import type { SqlLike } from '../../workers/grades/src/meter'
import { REPORT, ReportCore, reportNet, validReport } from '../../workers/grades/src/report'

// The worker's error-report endpoint (workers/grades/src/report.ts): validation, limits, the ring buffer on a real
// SQLite, and the listing behind the REPORT_KEY bearer token.

const SITE = 'https://ff.sujeff.com'
const WORKER = 'https://ff-grades.example.workers.dev'

// Real SQLite (Node's own), run at once as the Durable Object's exec is; loaded at run time, which the bundler would
// otherwise try to resolve.
const sqlite = (): SqlLike => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')
  const db = new DatabaseSync(':memory:')
  return {
    exec: (q: string, ...b: unknown[]) => {
      const rows = db.prepare(q).all(...(b as never[])) as Record<string, unknown>[]
      return { toArray: () => rows }
    },
  }
}

const kv = { get: async () => null, put: async () => {}, list: async () => ({ keys: [], list_complete: true }), delete: async () => {} }
const good = { v: 1, msg: 'TypeError: x is undefined', stack: 'at a (app.js:1:2)', hash: '#players', build: 'abc123', ua: 'Mozilla/5.0', t: 1765000000000 }
const logNs = (core: ReportCore) => ({
  idFromName: (n: string) => n,
  get: () => ({
    fetch: async (_url: string, init?: RequestInit) => {
      const a = JSON.parse(String(init?.body)) as { op: 'add' | 'list' }
      return Response.json(a.op === 'add' ? core.add(a as never) : core.list(a as never))
    },
  }),
})
const post = (env: object, body: string, ip = '7.7.7.7', origin = SITE) =>
  worker.fetch(new Request(`${WORKER}/report`, { method: 'POST', headers: { origin, 'content-type': 'text/plain;charset=UTF-8', 'cf-connecting-ip': ip }, body }), env as never)

describe('client error reports', () => {
  it('takes a report of the right shape and keeps only its known fields', () => {
    expect(validReport(JSON.stringify({ ...good, extra: 'x' }))).toEqual(good)
    expect(validReport(JSON.stringify({ ...good, stack: '' }))).toMatchObject({ stack: '' })
  })

  it.each([
    ['bad json', '{'],
    ['bad v', JSON.stringify({ ...good, v: 2 })],
    ['bad msg', JSON.stringify({ ...good, msg: 3 })],
    ['bad msg', JSON.stringify({ ...good, msg: '  ' })],
    ['bad stack', JSON.stringify({ ...good, stack: undefined })],
    ['bad t', JSON.stringify({ ...good, t: 'now' })],
    ['not an object', '[1]'],
    ['too large', JSON.stringify({ ...good, stack: 'x'.repeat(9000) })],
    ['msg too long', JSON.stringify({ ...good, msg: 'x'.repeat(2001) })],
  ])('refuses a report with %s', (why, body) => {
    expect(validReport(body)).toBe(why)
  })

  it('stores a sendBeacon report (text/plain), refuses a foreign site, and limits each IP per minute', async () => {
    const core = new ReportCore(sqlite())
    const env = { GRADES: kv, REPORT_LOG: logNs(core), REPORT_KEY: 'k3y-for-salt' }
    expect((await post(env, JSON.stringify(good))).status).toBe(204)
    expect((await post(env, JSON.stringify(good), '7.7.7.8', 'https://evil.example')).status).toBe(403)
    expect((await post(env, '{"v":1}')).status).toBe(400)
    expect((await post(env, JSON.stringify({ ...good, stack: 'x'.repeat(8200) }), '7.7.7.9')).status).toBe(413)
    expect(core.list({ limit: 10, now: Date.now() })).toHaveLength(1)
    const statuses: number[] = []
    for (let i = 0; i < REPORT.ipPerMinute + 2; i++) statuses.push((await post(env, JSON.stringify(good), '6.6.6.6')).status)
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0)
    // Without the log, or without REPORT_KEY (which salts each network's key), refused rather than lost silently.
    expect((await post({ GRADES: kv }, JSON.stringify(good), '5.5.5.1')).status).toBe(503)
    expect((await post({ GRADES: kv, REPORT_LOG: logNs(core) }, JSON.stringify(good), '5.5.5.2')).status).toBe(503)
  })

  it('keys each network by an HMAC under REPORT_KEY and the day, never a bare hash of the IP (finding 7)', async () => {
    const day = Date.parse('2026-12-10T12:00:00Z')
    const a = await reportNet('203.0.113.9', 'key-one', day)
    expect(a).toMatch(/^[0-9a-f]{20}$/)
    expect(await reportNet('203.0.113.9', 'key-one', day + 3_600_000)).toBe(a)
    expect(await reportNet('203.0.113.9', 'key-two', day)).not.toBe(a)
    expect(await reportNet('203.0.113.9', 'key-one', day + 86_400_000)).not.toBe(a)
    const { createHash } = await import('node:crypto')
    expect(createHash('sha256').update('203.0.113.9').digest('hex').startsWith(a)).toBe(false)
  })

  it('keeps a ring of the latest, capped per network and per day', () => {
    const core = new ReportCore(sqlite())
    const t0 = Date.parse('2026-12-10T12:00:00Z')
    for (let i = 0; i < REPORT.netDaily + 5; i++) core.add({ net: 'n1', now: t0 + i, report: { ...good, msg: `e${i}` } as never })
    expect(core.list({ limit: 500, now: t0 })).toHaveLength(REPORT.netDaily)
    for (let i = 0; i < REPORT.keep + 40; i++) core.add({ net: `n${i + 2}`, now: t0 + 1000 + i, report: { ...good, msg: `f${i}` } as never })
    const all = core.list({ limit: 500, now: t0 })
    expect(all).toHaveLength(REPORT.keep)
    expect(all[0]?.msg).toBe(`f${REPORT.keep + 39}`)
    expect(core.add({ net: 'n1', now: t0 + 86_400_000, report: good as never }).ok).toBe(true)
    expect(core.list({ limit: 500, now: t0 + 31 * 86_400_000 })).toHaveLength(1)
  })

  it('lists them only with the REPORT_KEY secret as a bearer token, never from the address', async () => {
    const core = new ReportCore(sqlite())
    const env = { GRADES: kv, REPORT_LOG: logNs(core), REPORT_KEY: 's3cret-key' }
    await post(env, JSON.stringify(good), '5.5.5.5')
    const list = (q: string, headers: Record<string, string> = {}) => worker.fetch(new Request(`${WORKER}/report${q}`, { headers: { 'cf-connecting-ip': '4.4.4.4', ...headers } }), env as never)
    expect((await list('')).status).toBe(404)
    expect((await list('?key=s3cret-key')).status).toBe(404)
    expect((await list('', { authorization: 'Bearer wrong' })).status).toBe(404)
    const ok = await list('?limit=5', { authorization: 'Bearer s3cret-key' })
    expect(ok.status).toBe(200)
    expect(((await ok.json()) as { msg: string }[])[0]?.msg).toBe(good.msg)
    const off = await worker.fetch(new Request(`${WORKER}/report`, { headers: { 'cf-connecting-ip': '4.4.4.5', authorization: 'Bearer ' } }), { ...env, REPORT_KEY: undefined } as never)
    expect(off.status).toBe(404)
  })
})
