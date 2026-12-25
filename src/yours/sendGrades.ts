// Sends your trade grades, anonymously, to a tiny worker (workers/grades), so we can check the yes-odds against what
// managers say. Nothing comes back: the grades other people give never move your numbers, and none move the model.
//
// It only runs when VITE_FF_GRADES_URL is set at build time. Unset, every function here does nothing.
//
// When you grade, the deal goes to the worker as roster ids and numbers (a hash of the deal, the manager's roster id,
// your grade and reason, the model's odds and its version, the ask) with a random id for this browser. No names,
// usernames or accounts.

import { sharedUrl, sharingOn } from '@/data/worker'
import type { Grades } from './grades'
import { writeStored, readJson } from '@/shared/lib/storage'

// ---- Ids ----

const CLIENT_KEY = 'ff:grades:client:v1'

/** A random id for this browser, kept so a regrade replaces rather than adds. */
const clientId = (): string => {
  try {
    let id = window.localStorage.getItem(CLIENT_KEY)
    if (id && /^[A-Za-z0-9-]{8,64}$/.test(id)) return id
    id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('')
    writeStored(CLIENT_KEY, id)
    return id
  } catch {
    return ''
  }
}

/** A deal key as a short hash, so the worker never sees which players were in it. */
export const hashKey = (key: string): string => {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b + c, 0x85ebca6b) >>> 0
    b ^= b >>> 13
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

// ---- Sending ----

const SENT_KEY = (league: string) => `ff:grades:sent:v1:${league}`
// Storage blocked: the grades are simply sent again next time.
const write = (key: string, v: unknown) => writeStored(key, JSON.stringify(v))

/** The grades not yet sent, and the hashes sent that are no longer graded. Pure. */
export const pending = (grades: Grades, sent: Record<string, number>) => {
  const send: Record<string, unknown>[] = []
  const now = new Set<string>()
  for (const [k, r] of Object.entries(grades)) {
    const key = hashKey(k)
    now.add(key)
    if (sent[key] === r.at) continue
    send.push({
      key,
      partnerId: r.partnerId,
      grade: r.grade,
      ...(r.why ? { why: r.why } : {}),
      ...(r.why === 'untouchable' && r.player ? { player: r.player } : {}),
      x: Math.round(r.x * 1000) / 1000,
      ...(r.capped ? { capped: true } : {}),
      ask: r.ask == null ? null : Math.round(r.ask * 1000) / 1000,
      ...(r.v != null ? { v: r.v } : {}),
      ...(r.m != null ? { m: r.m } : {}),
      at: r.at,
    })
  }
  const remove = Object.keys(sent).filter((k) => !now.has(k))
  return { send, remove }
}

const timers = new Map<string, ReturnType<typeof setTimeout>>()
const BATCH = 50

const flush = async (league: string, grades: Grades) => {
  const base = sharedUrl()
  const client = clientId()
  if (!base || !client) return
  const sent = readJson<Record<string, number>>(SENT_KEY(league), {})
  const { send, remove } = pending(grades, sent)
  while (send.length || remove.length) {
    const batch = send.splice(0, BATCH)
    const gone = remove.splice(0, BATCH)
    try {
      const res = await fetch(`${base}/grades`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ league, client, grades: batch, remove: gone }),
        keepalive: true,
      })
      if (!res.ok) return
    } catch {
      return
    }
    for (const g of batch) sent[g.key as string] = g.at as number
    for (const k of gone) delete sent[k]
    write(SENT_KEY(league), sent)
  }
}

/** Send what changed in your grades, a moment after the last change. Fire and forget; never throws. */
export const shareGrades = (league: string, grades: Grades) => {
  if (!sharingOn() || typeof window === 'undefined' || !league) return
  clearTimeout(timers.get(league))
  timers.set(
    league,
    setTimeout(() => {
      timers.delete(league)
      flush(league, grades).catch(() => {})
    }, 1200),
  )
}
