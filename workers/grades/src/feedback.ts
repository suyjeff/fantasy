// Feedback from Settings: `{ name, message }` to POST /feedback, emailed on through Resend and stored nowhere here. The
// address it goes to is a secret (FEEDBACK_TO), so it is in neither the page nor this public repo.

import { limited, send } from './common'

export const FEEDBACK = {
  /** Most bytes a post may be: the longest message in 4-byte characters, and room for the JSON around it. */
  maxBytes: 12 * 1024,
  name: 80,
  message: 2_000,
  /** Per IP, in memory (common.ts limited). Resend's own daily allowance is the hard cap. */
  ipPerMinute: 3,
  ipPerHour: 20,
} as const

export type FeedbackEnv = {
  /** Secret: a Resend API key that may send. */
  RESEND_API_KEY?: string
  /** Secret: where feedback goes. With Resend's shared sender it has to be the Resend account's own address. */
  FEEDBACK_TO?: string
}

const FROM = 'CeeEmCee feedback <onboarding@resend.dev>'

/** The feedback as sent, trimmed, or the reason it is refused. A name is optional and always one line. */
export const validFeedback = (text: string): { name: string; message: string } | string => {
  if (new TextEncoder().encode(text).length > FEEDBACK.maxBytes) return 'too large'
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return 'bad json'
  }
  if (!body || typeof body !== 'object') return 'not an object'
  const { name = '', message } = body as Record<string, unknown>
  if (typeof name !== 'string' || name.length > FEEDBACK.name) return 'bad name'
  if (typeof message !== 'string' || !message.trim() || message.length > FEEDBACK.message) return 'bad message'
  return { name: name.replace(/[\s\p{Cc}]+/gu, ' ').trim(), message: message.trim() }
}

export async function handleFeedback(req: Request, env: FeedbackEnv, origin: string, ip: string): Promise<Response> {
  if (limited(`fb:${ip}`, FEEDBACK.ipPerMinute)) return send({ error: 'slow down' }, 429, origin, { 'retry-after': '60' })
  if (limited(`fbh:${ip}`, FEEDBACK.ipPerHour, 60 * 60_000)) return send({ error: 'slow down' }, 429, origin, { 'retry-after': '3600' })
  if (Number(req.headers.get('content-length') ?? 0) > FEEDBACK.maxBytes) return send({ error: 'too large' }, 413, origin)
  const f = validFeedback(await req.text())
  if (typeof f === 'string') return send({ error: f }, f === 'too large' ? 413 : 400, origin)
  if (!env.RESEND_API_KEY || !env.FEEDBACK_TO) return send({ error: 'feedback is off' }, 503, origin)
  const from = f.name || 'Anonymous'
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [env.FEEDBACK_TO], subject: `Feedback from ${from}`, text: `${f.message}\n\n${from}` }),
  })
  if (!res.ok) {
    // Resend's reason (a wrong key, an address it won't send to), for the worker's log; never the feedback itself.
    console.error(`feedback: Resend answered ${res.status}`)
    return send({ error: 'not sent' }, 502, origin)
  }
  return send(null, 204, origin)
}
