// Client error reports: the app's reporter (lib/report.ts) sends `{ v: 1, msg, stack, hash, build, ua, t }` (a
// text/plain body, by sendBeacon) to POST /report, and GET /report (guarded by the REPORT_KEY secret, as a bearer
// token) lists the latest. They live in one SQLite-backed Durable Object (ReportLog), the meter's pattern (src/meter.ts):
// it sees every report in order, so its daily caps hold across isolates, and it keeps a ring buffer of the last `keep`,
// none older than `maxAgeMs`. Nothing is written to KV, whose free writes the grades and share links need.

import { dayOf, type SqlLike } from './meter'

export const REPORT = {
  /** Most bytes a report may be. */
  maxBytes: 8 * 1024,
  /** Reports kept, newest first, and the oldest kept at all. */
  keep: 500,
  maxAgeMs: 30 * 24 * 60 * 60 * 1000,
  /** Per network (a hash of the IP) per UTC day, and across everyone: a crash loop cannot fill the log alone. */
  netDaily: 60,
  globalDaily: 2_000,
  /** Per IP per minute, in memory (common.ts limited): a speed bump before the Durable Object is asked. */
  ipPerMinute: 12,
  /** The most a listing returns. */
  listMax: 500,
} as const

export type Report = { v: 1; msg: string; stack: string; hash: string; build: string; ua: string; t: number }
export type StoredReport = Report & { id: number; at: number; net: string }

const LIMITS = { msg: 2_000, stack: 6_000, hash: 500, build: 100, ua: 500 } as const

/** A report as sent, or the reason it is refused. Only the known fields are kept. */
export const validReport = (text: string): Report | string => {
  if (new TextEncoder().encode(text).length > REPORT.maxBytes) return 'too large'
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return 'bad json'
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'not an object'
  const b = body as Record<string, unknown>
  if (b.v !== 1) return 'bad v'
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    if (typeof b[k] !== 'string') return `bad ${k}`
    if ((b[k] as string).length > LIMITS[k]) return `${k} too long`
  }
  if (!(b.msg as string).trim()) return 'bad msg'
  if (typeof b.t !== 'number' || !Number.isFinite(b.t) || b.t <= 0) return 'bad t'
  return { v: 1, msg: b.msg as string, stack: b.stack as string, hash: b.hash as string, build: b.build as string, ua: b.ua as string, t: b.t }
}

/**
 * A network's key in the log: an HMAC of the UTC day and the IP under REPORT_KEY. Without the key it cannot be worked
 * back to an IP (an unsalted hash of the 4 billion IPv4 addresses could be), and it changes every day, as the caps do.
 */
export const reportNet = async (ip: string, key: string, now: number) => {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${dayOf(now)}:${ip}`)))
  return Array.from(mac.slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Equal strings in time that does not depend on where they first differ. */
export const sameSecret = (a: string, b: string) => {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let d = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return d === 0
}

export type Added = { ok: true; id: number } | { ok: false; code: 'net' | 'global' }

/** The log over its tables. Every method runs to completion without awaiting: one request at a time. */
export class ReportCore {
  private sql: SqlLike
  constructor(sql: SqlLike) {
    this.sql = sql
    sql.exec('CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, net TEXT NOT NULL, body TEXT NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS caps (k TEXT PRIMARY KEY, n INTEGER NOT NULL)')
  }

  private count(k: string): number {
    const row = this.sql.exec('SELECT n FROM caps WHERE k = ?', k).toArray()[0]
    return row ? Number(row.n) : 0
  }

  /** A new UTC day clears the caps (not the log). */
  private roll(now: number) {
    const day = Number(dayOf(now).replace(/-/g, ''))
    const row = this.sql.exec("SELECT n FROM caps WHERE k = 'day'").toArray()[0]
    if (row && Number(row.n) === day) return
    this.sql.exec('DELETE FROM caps')
    this.sql.exec("INSERT INTO caps (k, n) VALUES ('day', ?)", day)
  }

  add(a: { net: string; now: number; report: Report }): Added {
    this.roll(a.now)
    if (this.count(`n:${a.net}`) >= REPORT.netDaily) return { ok: false, code: 'net' }
    if (this.count('g') >= REPORT.globalDaily) return { ok: false, code: 'global' }
    this.sql.exec('INSERT INTO reports (at, net, body) VALUES (?, ?, ?)', a.now, a.net, JSON.stringify(a.report))
    const id = Number(this.sql.exec('SELECT MAX(id) AS id FROM reports').toArray()[0]?.id ?? 0)
    // The ring: the last `keep`, and none past the age limit.
    this.sql.exec('DELETE FROM reports WHERE id <= ? OR at < ?', id - REPORT.keep, a.now - REPORT.maxAgeMs)
    for (const k of [`n:${a.net}`, 'g']) this.sql.exec('INSERT INTO caps (k, n) VALUES (?, 1) ON CONFLICT(k) DO UPDATE SET n = n + 1', k)
    return { ok: true, id }
  }

  list(a: { limit: number; now: number }): StoredReport[] {
    const limit = Math.max(1, Math.min(REPORT.listMax, Math.floor(a.limit) || 100))
    const rows = this.sql.exec('SELECT id, at, net, body FROM reports WHERE at >= ? ORDER BY id DESC LIMIT ?', a.now - REPORT.maxAgeMs, limit).toArray()
    const out: StoredReport[] = []
    for (const r of rows) {
      try {
        out.push({ ...(JSON.parse(String(r.body)) as Report), id: Number(r.id), at: Number(r.at), net: String(r.net) })
      } catch {
        // A row that cannot be read is skipped.
      }
    }
    return out
  }
}

/** The Durable Object (SQLite-backed: wrangler.toml `new_sqlite_classes`). */
export class ReportLog {
  private core: ReportCore
  constructor(state: { storage: { sql: SqlLike } }, _env?: unknown) {
    this.core = new ReportCore(state.storage.sql)
  }
  async fetch(req: Request): Promise<Response> {
    let a: Record<string, unknown> & { op?: string }
    try {
      a = (await req.json()) as typeof a
    } catch {
      return new Response('bad json', { status: 400 })
    }
    // Everything after the body is read is synchronous: no other request runs in between.
    if (a.op === 'add') return Response.json(this.core.add(a as unknown as Parameters<ReportCore['add']>[0]))
    if (a.op === 'list') return Response.json(this.core.list(a as unknown as Parameters<ReportCore['list']>[0]))
    return new Response('bad op', { status: 400 })
  }
}

export type ReportNamespace = { idFromName: (name: string) => unknown; get: (id: unknown) => { fetch: (input: string, init?: RequestInit) => Promise<Response> } }

/** The log as the routes call it: one request to the Durable Object per operation. */
export const reportLogOf = (ns: ReportNamespace) => {
  const stub = ns.get(ns.idFromName('reports'))
  const call = async <T>(op: 'add' | 'list', a: Record<string, unknown>): Promise<T> => {
    const res = await stub.fetch(`https://reports/${op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op, ...a }) })
    if (!res.ok) throw new Error(`reports ${op}: ${res.status}`)
    return (await res.json()) as T
  }
  return {
    add: (a: { net: string; now: number; report: Report }) => call<Added>('add', a),
    list: (a: { limit: number; now: number }) => call<StoredReport[]>('list', a),
  }
}
