import { describe, expect, it, vi } from 'vitest'
import worker from '../../workers/grades/src/index'
import { FEEDBACK, validFeedback } from '../../workers/grades/src/feedback'
import { MESSAGE_MAX, NAME_MAX } from '@/features/settings/lib/feedback'

// The worker's feedback endpoint (workers/grades/src/feedback.ts): what it takes, and the email it asks Cloudflare to send.

const mailer = (send = vi.fn(async (_mail: object): Promise<unknown> => ({}))) => ({ EMAIL: { send }, FEEDBACK_TO: 'owner@example.com' })
const post = (body: string, ip: string, env: object, origin = 'https://ff.sujeff.com') =>
  worker.fetch(new Request('https://ff-grades.example.workers.dev/feedback', { method: 'POST', headers: { origin, 'cf-connecting-ip': ip }, body }), env as never)
const good = JSON.stringify({ name: 'Sam', message: 'The slate is great' })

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
    const env = mailer()
    expect((await post(good, '1.0.0.1', env)).status).toBe(204)
    expect(env.EMAIL.send).toHaveBeenCalledExactlyOnceWith({ from: { email: 'feedback@sujeff.com', name: 'CeeEmCee feedback' }, to: 'owner@example.com', subject: 'Feedback from Sam', text: 'The slate is great\n\nSam' })
  })

  it('says so when it cannot send, and logs the code without the address', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refused = mailer(vi.fn(async () => Promise.reject(Object.assign(new Error('owner@example.com is not verified'), { code: 'E_RECIPIENT_NOT_ALLOWED' }))))
    expect((await post(good, '1.0.0.2', refused)).status).toBe(502)
    expect(log.mock.calls).toEqual([['feedback: not sent (E_RECIPIENT_NOT_ALLOWED)']])
    log.mockRestore()
    const env = mailer()
    expect((await post(good, '1.0.0.3', { ...env, FEEDBACK_TO: undefined })).status).toBe(503)
    expect((await post(good, '1.0.0.3', { ...env, EMAIL: undefined })).status).toBe(503)
    expect((await post(good, '1.0.0.4', env, 'https://evil.example')).status).toBe(403)
    expect(env.EMAIL.send).not.toHaveBeenCalled()
  })

  it('limits each IP', async () => {
    const env = mailer()
    const statuses: number[] = []
    for (let i = 0; i < FEEDBACK.ipPerMinute + 1; i++) statuses.push((await post(good, '1.0.0.5', env)).status)
    expect(statuses.at(-1)).toBe(429)
    expect(env.EMAIL.send).toHaveBeenCalledTimes(FEEDBACK.ipPerMinute)
  })
})
