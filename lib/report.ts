// Client error reports: an uncaught error, an unhandled rejection or a React render error goes to the worker's
// POST /report (workers/grades), as a compact JSON text body sent by navigator.sendBeacon.
//
// What goes: the message, the stack (cut to 4KB), the route hash, the build id, the user agent and the time. No league
// data, usernames or ids: URL queries, /user/<name> paths, runs of 6+ digits (a stack frame's line and column stay),
// the ids and username in prefs, and the loaded league's names (setReportScrub) are scrubbed from every field.
//
// At most MAX_PER_SESSION reports a session, and one per distinct message. Off in development, on localhost, under
// ?asgm=mock and when the worker's address (NEXT_PUBLIC_FF_GRADES_URL) is unset.

import { sharedUrl } from './sharedGrades'

/** The report the worker stores. workers/grades mirrors this type; bump `v` on any change to it. */
export type ErrorReport = {
  v: 1
  /** The error's message, scrubbed, at most 500 characters. */
  msg: string
  /** The stack, scrubbed, at most STACK_MAX characters. Empty when there is none. */
  stack: string
  /** location.hash, scrubbed: the route (#players, #teams/3). */
  hash: string
  /** The Next build id (__NEXT_DATA__.buildId), or '' when unknown. */
  build: string
  ua: string
  /** Epoch milliseconds. */
  t: number
}

export const STACK_MAX = 4096
export const MAX_PER_SESSION = 5
const SEEN_KEY = 'ff:reported'

const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Strips what could name a person or league: URL queries and fragments, /user/<name> segments, runs of 6+ digits
 *  (Sleeper ids run 15-19, ESPN's 6-9; a stack frame's `.js:line:col` stays), and each of `known` (3+ characters),
 *  longest first. */
export const scrub = (s: string, known: string[] = []): string => {
  let out = s
    .replace(/(https?:\/\/[^\s?#)'"]+)[?#][^\s)'"]*/g, '$1')
    .replace(/\/user\/[^/\s)'"?#]+/gi, '/user/_')
    .replace(/(\.(?:m?js|tsx?)(?::\d+)?:)?\d{6,}/g, (m, frame?: string) => (frame ? m : '#'))
  for (const k of [...new Set(known)].sort((a, b) => b.length - a.length)) if (k.length >= 3) out = out.replace(new RegExp(escape(k), 'gi'), '_')
  return out
}

// The loaded league's names (league, teams, managers), set by the page once its data loads.
let leagueNames: string[] = []
/** Names to scrub from every report from now on: the league's name, its team names, its managers' names. */
export const setReportScrub = (names: (string | null | undefined)[]) => {
  leagueNames = names.filter((n): n is string => typeof n === 'string' && n.trim().length >= 3).map((n) => n.trim())
}

/** The username and league ids the app was opened with (ff:prefs), and the loaded league's names. */
const knownNames = (): string[] => {
  const out = [...leagueNames]
  try {
    const p: unknown = JSON.parse(localStorage.getItem('ff:prefs') ?? 'null')
    if (p && typeof p === 'object') {
      const prefs = p as Record<string, unknown>
      for (const k of ['username', 'leagueId', 'espnLeagueId']) {
        const v = prefs[k]
        if ((typeof v === 'string' && v) || typeof v === 'number') out.push(String(v))
      }
    }
  } catch {}
  return out
}

// A thrown value that is not an Error is named by its kind only: an object rejected with could hold league data.
const errorParts = (e: unknown): { msg: string; stack: string } => {
  if (e instanceof Error) return { msg: `${e.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e.message}`, stack: e.stack ?? '' }
  if (typeof e === 'string') return { msg: e, stack: '' }
  const kind = e === null ? 'null' : typeof e === 'object' ? (Object.getPrototypeOf(e)?.constructor?.name ?? 'object') : typeof e
  return { msg: `Non-Error thrown: ${kind}`, stack: '' }
}

/** The report for an error, as sent: built from the error and this page, with nothing identifying left in it. */
export const buildReport = (e: unknown, extraStack = ''): ErrorReport => {
  const { msg, stack } = errorParts(e)
  const next = (window as unknown as { __NEXT_DATA__?: { buildId?: string } }).__NEXT_DATA__
  const known = knownNames()
  return {
    v: 1,
    msg: scrub(msg, known).slice(0, 500),
    stack: scrub(`${stack}${extraStack ? `\n${extraStack}` : ''}`, known).slice(0, STACK_MAX),
    hash: scrub(window.location.hash, known).slice(0, 120),
    build: next?.buildId ?? '',
    ua: navigator.userAgent.slice(0, 300),
    t: Date.now(),
  }
}

/** Whether this page sends reports at all, and where to. */
export const reportUrl = (): string | null => {
  if (process.env.NODE_ENV !== 'production' || typeof window === 'undefined') return null
  const host = window.location.hostname
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return null
  if (new URLSearchParams(window.location.search).get('asgm') === 'mock') return null
  const base = sharedUrl()
  return base ? `${base}/report` : null
}

// The messages sent this session: in sessionStorage so a reload loop cannot send the same five again, and always in
// memory too, merged with what storage holds, so a store that can be read but not written still caps and dedupes.
let memory: string[] = []
const seen = (): string[] => {
  let stored: string[] = []
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]')
    if (Array.isArray(v)) stored = v.filter((x): x is string => typeof x === 'string')
  } catch {}
  return [...new Set([...stored, ...memory])]
}
const remember = (list: string[]) => {
  memory = list
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(list))
  } catch {}
}

/** Noise no fix in the app can stop: a browser's own warnings, aborted requests. */
const IGNORE = /ResizeObserver loop|^AbortError\b|The (user aborted|operation was aborted)/

/** Sends one report for `e`, unless reporting is off, the message was sent already or the session's quota is spent. */
export const report = (e: unknown, extraStack = ''): boolean => {
  try {
    const url = reportUrl()
    if (!url) return false
    const r = buildReport(e, extraStack)
    if (!r.msg || IGNORE.test(r.msg)) return false
    const sent = seen()
    if (sent.length >= MAX_PER_SESSION || sent.includes(r.msg)) return false
    remember([...sent, r.msg])
    const body = JSON.stringify(r)
    // A string body goes as text/plain, which needs no CORS preflight; the worker parses it as JSON.
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(url, body)) return true
    void fetch(url, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {})
    return true
  } catch {
    return false
  }
}

let installed = false
/** Listens for uncaught errors and unhandled rejections, once. React render errors come in through ErrorBoundary. */
export const installReporting = () => {
  if (installed || typeof window === 'undefined' || !reportUrl()) return
  installed = true
  window.addEventListener('error', (ev) => {
    // A resource that failed to load (an img, a script tag) fires here too, with no error: not a crash.
    if (!ev.error && !ev.message) return
    report(ev.error ?? ev.message)
  })
  window.addEventListener('unhandledrejection', (ev) => {
    report(ev.reason)
  })
}

/** Test hook: forget what was sent and whether the listeners are on. */
export const resetReporting = () => {
  installed = false
  leagueNames = []
  memory = []
  try {
    sessionStorage.removeItem(SEEN_KEY)
  } catch {}
}
