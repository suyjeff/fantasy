import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../../workers/grades/src/index'
import { FEEDBACK, validFeedback } from '../../workers/grades/src/feedback'
import { MESSAGE_MAX, NAME_MAX } from '@/features/settings/lib/feedback'

// The worker's feedback endpoint (workers/grades/src/feedback.ts): what it takes, and the email it asks Resend to send.

const ENV = { RESEND_API_KEY: 're_test', FEEDBACK_TO: 'owner@example.com' }
const post = (body: string, ip: string, env: object = ENV, origin = 'https://ff.sujeff.com') =>
  worker.fetch(new Request('https://ff-grades.example.workers.dev/feedback', { method: 'POST', headers: { origin, 'cf-connecting-ip': ip }, body }), env as never)
const resend = (status = 200) => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}', { status }))
  vi.stubGlobal('fetch', f)
  return f
}
const good = JSON.stringify({ name: 'Sam', message: 'The slate is great' })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('feedback', () => {
  it('trims, keeps a name to one line and lets it be empty', () => {
    expect(validFeedback(JSON.stringify({ name: ' Sam\r\nBcc: x ', message: ' hi\nthere ' }))).toEqual({ name: 'Sam Bcc: x', message: 'hi\nthere' })
    expect(validFeedback(JSON.stringify({ message: 'hi' }))).toEqual({ name: '', message: 'hi' })
  })

  it.each([
    ['bad json', '{'],
    ['not an object', 'null'],
    ['bad message', JSON.stringify({ name: 'Sam', message: '  ' })],
    ['bad message', JSON.stringify({ message: 'x'.repeat(FEEDBACK.message + 1) })],
    ['bad name', JSON.stringify({ name: 'x'.repeat(FEEDBACK.name + 1), message: 'hi' })],
    ['too large', 'x'.repeat(FEEDBACK.maxBytes + 1)],
  ])('refuses %s', (why, body) => {
    expect(validFeedback(body)).toBe(why)
  })

  it('takes the longest message the form allows, in any script', () => {
    expect([NAME_MAX, MESSAGE_MAX]).toEqual([FEEDBACK.name, FEEDBACK.message])
    expect(typeof validFeedback(JSON.stringify({ name: '名'.repeat(NAME_MAX), message: '名'.repeat(MESSAGE_MAX) }))).toBe('object')
  })

  it('emails it to the secret address, as plain text', async () => {
    const f = resend()
    expect((await post(good, '1.0.0.1')).status).toBe(204)
    const [url, init] = f.mock.calls[0]!
    expect(url).toBe('https://api.resend.com/emails')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test')
    expect(JSON.parse(String(init.body))).toMatchObject({ to: ['owner@example.com'], subject: 'Feedback from Sam', text: 'The slate is great\n\nSam' })
  })

  it('says so when it cannot send, and never claims it did', async () => {
    const f = resend(403)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await post(good, '1.0.0.2')).status).toBe(502)
    f.mockClear()
    expect((await post(good, '1.0.0.3', { ...ENV, FEEDBACK_TO: undefined })).status).toBe(503)
    expect((await post(good, '1.0.0.4', ENV, 'https://evil.example')).status).toBe(403)
    expect(f).not.toHaveBeenCalled()
  })

  it('limits each IP', async () => {
    const f = resend()
    const statuses: number[] = []
    for (let i = 0; i < FEEDBACK.ipPerMinute + 1; i++) statuses.push((await post(good, '1.0.0.5')).status)
    expect(statuses.at(-1)).toBe(429)
    expect(f).toHaveBeenCalledTimes(FEEDBACK.ipPerMinute)
  })
})
