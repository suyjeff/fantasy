// Turns the private league HAR (.audit/league.har, see har.cjs) into the public fixture the CI audits replay:
// scripts/audits/fixture/league.har.gz and fixture/league.json. Run it again whenever the recording is refreshed:
//   node scripts/audits/anonymize-har.cjs [in.har] [out-dir]
//
// What it does:
//   keeps   GET 200 responses from the APIs the app reads (api.sleeper.app, raw.githubusercontent.com), so no images,
//           avatars or uploads, and only the players something else in the recording names (rosters, matchups,
//           transactions, picks, stats, projections, trending) plus every team defense;
//   renames usernames, display names, team names and league names to stable fakes (manager1 / Manager 1, a fixed list
//           of team names, Fixture League), in order of the league's users list;
//   remaps  every Sleeper id to a fake of 18 digits, ranked so the fakes sort as the real ids did, the same everywhere
//           (bodies, object keys and URLs): any run of 15-20 digits, and every id a field names whatever its length
//           (user, league, draft, owner, co-owner, creator, pick, transaction and bracket ids, the previous-league
//           chain, draft_order's keys);
//   drops   avatars (set to null), roster nicknames, chat fields, every user field but its id, names, team name and
//           flags (no email, phone, real name, token, cookies, dates), cookies, every request header but accept, every
//           response header but content type, caching and CORS (no ETag or other hash of the real body), and the real
//           request times (each entry gets the same fixed time);
// and then refuses to write if any real username, display name, team name, league name, avatar hash or id is left in
// the output (checked in the decoded strings and in their JSON-escaped forms), or any user profile field is set.
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const ROOT = path.resolve(__dirname, '..', '..')
const IN = process.argv[2] || path.join(ROOT, '.audit', 'league.har')
const OUT_DIR = process.argv[3] || path.join(__dirname, 'fixture')

const TEAM_NAMES = ['Hairline Rules', 'Dot Grid', 'Square Corners', 'Mono Labels', 'Dense Tables', 'Quiet Accent', 'Terse Copy', 'Hard Edges', 'Plex Sans', 'Flat Fills', 'Thin Strokes', 'Tight Leading', 'Tabular Nums', 'Low Motion', 'One Accent', 'Small Caps']
const KEEP_HOSTS = new Set(['api.sleeper.app', 'raw.githubusercontent.com'])
const CHAT = /^(last_message|last_author|last_read|last_pinned|last_transaction_id)/
const ID = /(?<![\d.])\d{15,20}(?![\d.])/g
// Fields that hold a Sleeper id (as a string, or an array of them). draft_picks' owner_id is a roster number, so only
// digit strings count.
const ID_KEYS = new Set(['user_id', 'league_id', 'draft_id', 'owner_id', 'co_owners', 'previous_league_id', 'creator', 'creators', 'picked_by', 'transaction_id', 'bracket_id', 'loser_bracket_id'])
// A user object keeps only these; anything else (email, phone, real_name, token, cookies, created, ...) is dropped.
const USER_KEEP = new Set(['user_id', 'username', 'display_name', 'avatar', 'is_bot', 'is_owner', 'league_id', 'metadata', 'settings'])
const PROFILE = ['email', 'phone', 'real_name', 'token', 'cookies', 'created', 'verification', 'pending', 'notifications', 'currencies', 'data_updated', 'deleted', 'solicitable', 'summoner_name', 'summoner_region']
const REQ_HEADERS = new Set(['accept'])
const RES_HEADERS = new Set(['content-type', 'cache-control', 'access-control-allow-origin', 'access-control-allow-credentials', 'access-control-expose-headers'])
const FIXED_TIME = '2026-01-01T00:00:00.000Z'

const har = JSON.parse(fs.readFileSync(IN, 'utf8'))
const real = JSON.parse(fs.readFileSync(path.join(path.dirname(IN), 'league.json'), 'utf8'))
const url = (e) => new URL(e.request.url)
const json = (e) => JSON.parse(e.response.content.text)
const tryJson = (e) => {
  try {
    return json(e)
  } catch {
    return undefined
  }
}
const find = (re) => har.log.entries.filter((e) => re.test(url(e).hostname + url(e).pathname))
const isUser = (x) => x && typeof x === 'object' && !Array.isArray(x) && 'user_id' in x && ('username' in x || 'display_name' in x)
const fail = (msg) => {
  console.error(`anonymize-har: ${msg}; nothing written.`)
  process.exit(1)
}

// ---- Keep what the app reads ----
const entries = har.log.entries.filter((e) => KEEP_HOSTS.has(url(e).hostname) && e.request.method === 'GET' && e.response.status === 200 && typeof e.response.content.text === 'string' && e.response.content.encoding !== 'base64')
// The league-level bodies (not the bulk player, stats, projection and line files), where ids and names live.
const BULK = /^\/(v1\/(players\/nfl|stats|projections)|lines|schedule)(\/|$)/
const leagueish = entries.filter((e) => url(e).hostname === 'api.sleeper.app' && !BULK.test(url(e).pathname) || /\/trending\//.test(url(e).pathname))

// ---- Who is in it ----
const secrets = new Set() // every real string that must not survive
const names = new Map() // real string -> fake, applied to whole strings in bodies
const users = find(/^api\.sleeper\.app\/v1\/league\/\d+\/users$/).flatMap(json)
const me = find(new RegExp(`^api\\.sleeper\\.app/v1/user/${real.username}$`, 'i')).map(json)[0]
const allUsers = [...users, ...(me && !users.some((u) => u.user_id === me.user_id) ? [me] : [])]
const fakeUser = new Map() // user_id -> { username, display_name, team_name }
allUsers.forEach((u, i) => {
  if (!fakeUser.has(u.user_id)) fakeUser.set(u.user_id, { username: `manager${i + 1}`, display_name: `Manager ${i + 1}`, team_name: TEAM_NAMES[i % TEAM_NAMES.length] })
})
for (const u of [...allUsers, me].filter(Boolean)) {
  const f = fakeUser.get(u.user_id)
  for (const [k, v] of [['username', u.username], ['display_name', u.display_name], ['team_name', u.metadata?.team_name]]) {
    if (typeof v === 'string' && v.length >= 3) {
      secrets.add(v)
      names.set(v, f[k])
    }
  }
}
secrets.add(real.username)
const leagues = [...find(/^api\.sleeper\.app\/v1\/league\/\d+$/).map(json), ...find(/^api\.sleeper\.app\/v1\/user\/\d+\/leagues\//).flatMap(json)]
const leagueNames = [...new Set(leagues.map((l) => l.name).filter(Boolean))]
leagueNames.forEach((n, i) => {
  secrets.add(n)
  names.set(n, i ? `Fixture League ${i + 1}` : 'Fixture League')
})

// ---- Ids: ranked fakes ----
const ids = new Set() // every real id
const named = new Set([String(real.leagueId)]) // the ids a field names, whatever their length
const digits = (v) => typeof v === 'string' && /^\d+$/.test(v) && !/^0+$/.test(v)
const collect = (x) => {
  if (Array.isArray(x)) return x.forEach(collect)
  if (!x || typeof x !== 'object') return
  for (const [k, v] of Object.entries(x)) {
    if (ID_KEYS.has(k)) for (const id of Array.isArray(v) ? v : [v]) if (digits(id)) named.add(id)
    if (k === 'draft_order' && v && typeof v === 'object') for (const id of Object.keys(v)) if (digits(id)) named.add(id)
    collect(v)
  }
}
for (const e of leagueish) collect(tryJson(e))
for (const id of named) {
  if (id.length < 6) fail(`an id of ${id.length} digits is too short to remap safely`)
  ids.add(id)
}
for (const e of entries) for (const s of [e.request.url, e.response.content.text]) for (const m of s.matchAll(ID)) ids.add(m[0])
const fakeId = new Map([...ids].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)).map((id, i) => [id, String(10n ** 17n + BigInt(i + 1))]))
// Ids outside 15-20 digits: replaced where they stand alone, as a whole JSON string or a URL path segment.
const odd = [...named].filter((id) => !/^\d{15,20}$/.test(id))
const remap = (s) => {
  let out = s.replace(ID, (m) => fakeId.get(m) ?? m)
  for (const id of odd) out = out.split(`"${id}"`).join(`"${fakeId.get(id)}"`).replace(new RegExp(`/${id}(?=$|[/?#])`, 'g'), `/${fakeId.get(id)}`)
  return out
}

// ---- Bodies ----
const avatars = new Set()
const scrubObj = (x) => {
  if (Array.isArray(x)) return x.map(scrubObj)
  if (!x || typeof x !== 'object') return typeof x === 'string' && names.has(x) ? names.get(x) : x
  const user = isUser(x)
  const out = {}
  for (const [k, v] of Object.entries(x)) {
    if (CHAT.test(k) || k.startsWith('p_nick_')) continue
    if (user && !USER_KEEP.has(k)) continue
    if (k === 'avatar' || /_avatar$/.test(k)) {
      if (typeof v === 'string' && v) avatars.add(v)
      out[k] = null
      continue
    }
    out[k] = scrubObj(v)
  }
  // A user (league users list, or the user lookup): its names from its fakes, its metadata cut to the team name.
  if (user) {
    const f = fakeUser.get(x.user_id) ?? { username: 'manager0', display_name: 'Manager 0', team_name: 'Unnamed' }
    if ('username' in out) out.username = f.username
    if ('display_name' in out) out.display_name = f.display_name
    if (out.metadata && typeof out.metadata === 'object') out.metadata = { team_name: f.team_name }
    if ('settings' in out) out.settings = null
  }
  return out
}

// Players: only those named elsewhere, and every defense.
const mentioned = new Set()
for (const e of entries) {
  if (url(e).pathname === '/v1/players/nfl' || !url(e).hostname.startsWith('api.')) continue
  for (const m of e.response.content.text.matchAll(/"(\d{1,6}|[A-Z]{2,3})"/g)) mentioned.add(m[1])
}

for (const e of entries) {
  let body = tryJson(e)
  if (url(e).pathname === '/v1/players/nfl' && body) body = Object.fromEntries(Object.entries(body).filter(([id, p]) => mentioned.has(id) || p?.position === 'DEF'))
  const text = remap(body === undefined ? e.response.content.text : JSON.stringify(scrubObj(body)))
  e.response.content = { size: Buffer.byteLength(text), mimeType: e.response.content.mimeType || 'application/json', text }
  e.request.url = remap(e.request.url).replace(new RegExp(`/user/${real.username}(?=$|[/?])`, 'i'), `/user/${fakeUser.get(me?.user_id)?.username ?? 'manager1'}`)
}

// ---- Headers, cookies, times ----
const cleanEntry = (e) => ({
  startedDateTime: FIXED_TIME,
  time: 0,
  request: {
    method: e.request.method,
    url: e.request.url,
    httpVersion: e.request.httpVersion,
    cookies: [],
    headers: e.request.headers.filter((h) => REQ_HEADERS.has(h.name.toLowerCase())),
    queryString: [...new URL(e.request.url).searchParams].map(([name, value]) => ({ name, value })),
    headersSize: -1,
    bodySize: 0,
  },
  response: {
    status: e.response.status,
    statusText: e.response.statusText,
    httpVersion: e.response.httpVersion,
    cookies: [],
    headers: e.response.headers.filter((h) => RES_HEADERS.has(h.name.toLowerCase())),
    content: e.response.content,
    redirectURL: '',
    headersSize: -1,
    bodySize: -1,
  },
  cache: {},
  timings: { send: 0, wait: 0, receive: 0 },
})
const out = { log: { version: '1.2', creator: { name: 'anonymize-har', version: '1' }, pages: [], entries: entries.map(cleanEntry) } }
const text = JSON.stringify(out)

// ---- Proof: nothing real survives ----
for (const a of avatars) secrets.add(a)
// The ids (every id a field names, every long run) are checked as digit runs below, against `ids`.
// Every string as the app will read it: decoded from the HAR and, for JSON bodies, from the body; keys included.
const decoded = []
const profileSet = []
const walk = (x, user = false) => {
  if (typeof x === 'string') return void decoded.push(x)
  if (Array.isArray(x)) return x.forEach((v) => walk(v))
  if (!x || typeof x !== 'object') return
  const u = isUser(x)
  for (const [k, v] of Object.entries(x)) {
    decoded.push(k)
    if (u && PROFILE.includes(k) && v != null) profileSet.push(k)
    walk(v)
  }
}
for (const e of out.log.entries) {
  walk(e.request.url)
  walk(e.request.headers)
  walk(e.response.headers)
  const body = tryJson(e)
  if (body === undefined) walk(e.response.content.text)
  else walk(body)
}
if (profileSet.length) fail(`user profile field(s) left set: ${[...new Set(profileSet)].join(', ')}`)
const strings = decoded.join('\u0000').toLowerCase()
const bodies = out.log.entries.map((e) => e.response.content.text).join('\u0000').toLowerCase()
const serial = text.toLowerCase()
const forms = (s) => {
  const raw = String(s).toLowerCase()
  const esc1 = JSON.stringify(raw).slice(1, -1)
  const esc2 = JSON.stringify(esc1).slice(1, -1)
  return [...new Set([raw, esc1, esc2])]
}
const leaks = [...secrets].filter((s) => s && forms(s).some((f) => strings.includes(f) || bodies.includes(f) || serial.includes(f)))
// Ids: no real id may stand as a digit run of its own, and no long run that is not a fake may hold a long real id.
const fakes = new Set(fakeId.values())
const idLengths = [...new Set([...ids].map((id) => id.length))]
const holdsId = (run) => idLengths.some((n) => {
  for (let i = 0; i + n <= run.length; i++) if (ids.has(run.slice(i, i + n))) return true
  return false
})
for (const m of text.matchAll(/\d{6,}/g)) if (!fakes.has(m[0]) && holdsId(m[0])) leaks.push(`an id of ${m[0].length} digits`)
const badHeaders = out.log.entries.flatMap((e) => e.response.headers.map((h) => h.name.toLowerCase())).filter((h) => !RES_HEADERS.has(h))
if (badHeaders.length) fail(`response header(s) left: ${[...new Set(badHeaders)].join(', ')}`)
if (leaks.length) fail(`${leaks.length} real value(s) left in the output`)

const identity = { username: fakeUser.get(me?.user_id)?.username, leagueId: fakeId.get(String(real.leagueId)) }
if (!identity.username || !identity.leagueId) fail('could not map the recorded user and league to their fakes')
fs.mkdirSync(OUT_DIR, { recursive: true })
const gz = zlib.gzipSync(text, { level: 9 })
fs.writeFileSync(path.join(OUT_DIR, 'league.har.gz'), gz)
fs.writeFileSync(path.join(OUT_DIR, 'league.json'), `${JSON.stringify(identity)}\n`)
console.log(`anonymize-har: ${out.log.entries.length} of ${har.log.entries.length} requests, ${(text.length / 1e6).toFixed(1)}MB -> ${(gz.length / 1e6).toFixed(2)}MB gzipped; ${secrets.size} names and avatars (raw and JSON-escaped) and ${ids.size} ids (${named.size} named by a field) checked absent.`)
