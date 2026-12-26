# ff-grades

A Cloudflare Worker behind the fantasy app, on Cloudflare's free tier. It does five jobs:

- **Grades**: collects "Would they?" trade grades, anonymously, to check the trade odds against. They move nobody's
  odds but the grader's own, in their browser.
- **Links**: previews for shared Power Ranks (`/s/<id>`) and pages for shared trades (`/t/<id>`).
- **Assistant GM**: relays model calls for people without a key of their own.
- **Error reports**: keeps the app's client errors.
- **Feedback**: emails on what is sent from Settings.

The site stays static. Without this worker (or without `FF_GRADES_URL`) the app keeps grades in the browser and shares
rankings as plain links.

## Setup

1. Make a free account at https://dash.cloudflare.com/sign-up (no card needed).
2. Install and sign in, from this folder:
   ```
   cd workers/grades
   npm ci
   npx wrangler login
   ```
3. In a new account only: `npx wrangler kv namespace create GRADES`, and put the `id` it prints in `wrangler.toml`. The
   one there is the live namespace; a deploy does not create it.
4. `npx wrangler deploy`. It prints a URL like `https://ff-grades.<your-subdomain>.workers.dev`.
5. In the GitHub repo, Settings > Secrets and variables > Actions > Variables, add `FF_GRADES_URL` with that URL (no
   trailing slash).
6. Re-run the site's deploy (Actions > Deploy to GitHub Pages > Run workflow, or push to main) so the build picks it up.

To try it locally: `npx wrangler dev` serves the worker on http://localhost:8787 (with a local KV); run the app with
`VITE_FF_GRADES_URL=http://localhost:8787 npm run dev`.

### Deploying from GitHub

`.github/workflows/deploy-worker.yml` runs `npx wrangler deploy` whenever a push to main touches `workers/grades/**`, or
by hand (Actions > Deploy shared-link worker > Run workflow). Its secrets are in the GitHub repo's Settings > Secrets and
variables > Actions > Secrets:

| Secret | What for |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Required; without it the workflow skips with a notice. In the Cloudflare dashboard, My Profile > API Tokens > Create Token, the "Edit Cloudflare Workers" template, scoped to your account. It must be able to edit Durable Objects too (the template can). |
| `CLOUDFLARE_ACCOUNT_ID` | Only if the token can see more than one account (it is on the right of the Workers & Pages page). |
| `GROQ_API_KEY` | Optional: see Assistant GM. |
| `FEEDBACK_TO` | Where feedback goes: see Feedback. |

The workflow sets the last two on the worker; a secret missing from GitHub leaves the worker's as it is. `REPORT_KEY` is
set by hand (see Error reports).

wrangler is pinned to an exact version in `package.json`; to move it, change that version and run `npm install` here to
refresh the lockfile.

## Access

CORS allows only https://ff.sujeff.com and http://localhost (any port). The iPhone app has no origin and sends
`x-ceeemcee-app: ios` instead, which counts only on a request without one. Two things are open to any site: `GET /s/` and
`/t/`, and `GET /report`, which its key guards. Per-IP limits live in the isolate's memory, so they are a speed bump; for
a hard cap, add a Cloudflare rate limiting rule on the worker's route in the dashboard.

## Grades

- `POST /grades` with `{ league, client, grades: [...], remove: [...] }`. Validated, at most 40 KB, 60 grades a post, 400
  per browser per league. One grade per deal per browser: a regrade replaces. If the browser's stored grades cannot be
  read it answers 500 and writes nothing, and the app sends them again.
- `GET /prior?league=<id>&client=<id>&v=<price scale>` returns everyone else's lessons: a residual total across all
  leagues, and per team in that league the residual total, count, how many browsers marked the manager dormant, players
  said to be untouchable, and the smallest premium balked at. The caller's own grades are left out.

Stored: roster ids, the grade, the reason, the model's log-odds, the ask, a price-scale number, a timestamp and a random
per-browser id. No names, usernames or accounts. Each browser writes only its own KV key (`c:<league>:<client>`), so two
people grading at once cannot collide. Reads add the keys up and cache the sums (`snap:l:<league>` for 10 minutes,
`snap:g` for 30).

A grade carries `m`, the version of the app's trade read its log-odds `x` is on (`ACCEPT_VERSION` in `src/aggregate.ts`,
the same as `src/engine/behavior.ts`); none means version 1. A version-1 residual depends on who the manager is now, which
only the app knows, so the worker leaves those grades out of its sums and lists them per team as
`old: [[grade index, x], …]` for the app to take with `gradedX`. A browser's total counts only when it was worked out at
the current version; an older one rejoins the next time that browser grades. **Deploy the worker with (or before) an app
release that changes `ACCEPT_VERSION` or the grade targets.**

## Shared links

- `POST /share` (a Power Rank) and `POST /trade` take `multipart/form-data` (`meta` as JSON, `png` as the file) or JSON
  `{ meta, png }` with `png` in base64, and answer `{ id, url }`. Every field of `meta` is checked and length-capped
  (`parseMeta` in `src/share.ts`, `parseTradeMeta` in `src/trade.ts`) and anything else is dropped. The picture must be a
  PNG of exactly 1200x630, at most 400 KB. The request must declare its length (411 without, 413 over the cap). Each is
  limited to 6 a minute and 40 an hour per IP.
- `GET /s/<id>`: link-preview bots, matched by name (`BOTS` in `src/share.ts`), get a page of Open Graph and Twitter tags
  with no redirect; anyone else gets a private, uncached 302 to
  `https://ff.sujeff.com/?league=<id>&season=<year>&reveal=<week>#power`.
- `GET /t/<id>`: bots and people get the same page, with the trade and an "Open in CeeEmCee" button.
- `GET /s/<id>.png` and `/t/<id>.png`: the card, cached for a year.

Each is stored in KV (`s:<id>` and `s:<id>:png`, or `t:`) for 120 days. Ids are 14 random letters and digits.

## Error reports

- `POST /report` takes one client error from the app (`src/shared/lib/report.ts`, `sendBeacon`, a `text/plain` body):
  `{ v: 1, msg, stack, hash, build, ua, t }`, at most 8 KB, each field length-capped, other fields dropped. Answers 204,
  or 400 or 413 with the reason.
- Limits: 12 a minute per IP in memory, then 60 a day per network and 2,000 a day overall. A network is kept as an HMAC of
  the UTC day and the IP under `REPORT_KEY`, never the IP.
- The log is a SQLite-backed Durable Object (`ReportLog`, `src/report.ts`; binding `REPORT_LOG`): the latest 500, none
  older than 30 days. It writes nothing to KV.
- `GET /report?limit=<1-500, default 100>` with `authorization: Bearer <REPORT_KEY>` lists them newest first, each with
  `id`, `at` (when it arrived) and `net` (the network's key that day). Without the right key it is a 404. The key is never
  read from the address.

Until `REPORT_KEY` is set, `POST /report` answers 503. Set it once, then read the log:

```
cd workers/grades
npx wrangler secret put REPORT_KEY
curl -H "authorization: Bearer <key>" "https://<worker>/report?limit=50"
```

## Feedback

`POST /feedback` with `{ name, message }` (JSON in a `text/plain` body; `name` may be empty, 80 characters; `message`
2,000) emails it through Cloudflare (the `EMAIL` binding) and stores nothing. Answers 204, 400 or 413 with the reason, 429
past 3 a minute or 20 an hour per IP, 502 when Cloudflare refuses it (the worker's log has the code), and 503 until
`FEEDBACK_TO` is set.

Setup, once:

1. In the Cloudflare dashboard, enable Email Routing for `sujeff.com` (Compute > Email Service > Email Routing). The
   domain has to use Cloudflare's DNS. This replaces the domain's MX records, so mail already received at that domain
   elsewhere would stop.
2. Under Destination Addresses there, add the address that should receive feedback and open the link Cloudflare emails it.
3. Add that address as the `FEEDBACK_TO` GitHub secret and run the deploy workflow.

## Assistant GM

The chat runs its tools in the browser. With a key of their own, people call the provider directly and nothing passes
through here; without one, this relays each model call (`src/assistant.ts`; the system prompt and allowed tools are in
`src/asgmShared.ts`, which the app imports too).

- `POST /assistant/chat` with `{ client, turn, step, messages, tools }`: one model round trip. `messages` are
  OpenAI-style, without a system message (the worker adds its own); `tools` must be the app's own, by name. Answers
  `{ message: { content, tool_calls }, provider, model, remaining, limit, resetsAt }`, or an error with a `code`: `quota`
  (429, this browser's or network's questions are used up), `budget` (503, the day's shared budget is spent), `rate`,
  `size`, `steps`, `provider`, `unavailable`.
- `GET /assistant/status?client=<id>` answers `{ remaining, limit, resetsAt, available }`.

It works with no setup, on Workers AI (the `[ai]` binding). For a larger free allowance, add a Groq key, which is tried
first:

1. Make a free account at https://console.groq.com and create an API key. **Do not add a card**: without one, Groq's free
   tier cannot bill.
2. Add it as the `GROQ_API_KEY` GitHub secret and run the deploy workflow, or `npx wrangler secret put GROQ_API_KEY`.

### Staying free

**Keep the Cloudflare account on the Workers Free plan.** There, Workers AI past its free 10,000 neurons a day errors; on
the Paid plan it bills, and the meter below is the only stop.

One SQLite-backed Durable Object (`src/meter.ts`, binding `ASGM_METER`) keeps every allowance and handles one request at a
time, so concurrent requests cannot pass a cap that only one fits under. Without it the relay refuses every request. Counts
reset at 00:00 UTC.

- **Questions**: 15 a day per browser, 25 per network (a hash of the IP), 120 across everyone. A question is charged once,
  by its `turn` id, and given back if it gets no answer.
- **Round trips**: 4 a question (an answer's one repair counts as one), 150 a day across everyone, never given back; 20
  requests a minute per IP, in memory.
- **Workers AI**: 8,500 neurons and 60 calls a day. Each call *reserves* its worst case before it is sent (the prompt at 3
  characters a token plus all 900 output tokens) and is refused if that would cross the cap. It then *settles* to the
  usage the model reports; a call that fails or reports none keeps its worst case, since it may have run. Reasoning effort
  stays low: medium needs about 2,500 output tokens, which would cut the questions a day by up to a third.
- **Size**: 48,000 characters a request, 24 messages, 16,000 characters a message, 20 tools, 4 tool calls a message.

The limits are `ASGM` in `src/meter.ts` and `ASGM_LIMITS` in `src/asgmShared.ts`. When changing one, check that the day's
worst case still fits the free allowances, and update this list.

## KV's free tier

1,000 writes, 1,000 lists and 100,000 reads a day.

- A grade post costs one write; a shared link two, so about 500 links a day.
- A stale read of a league costs one list, one read per browser in it (30 at most) and one write; the all-leagues sum, one
  list per 1,000 browsers (5,000 at most) and one write. Lists run out first: about 5 busy leagues a day.
- Those maximums also keep a request inside the free plan's 50 subrequests.

## Resetting

Delete the KV namespace in the dashboard (Storage & Databases > KV) and make a new one, or delete single keys:
`c:<league>:<client>`, `snap:l:<league>`, `snap:g`. The assistant's meter clears itself daily.
