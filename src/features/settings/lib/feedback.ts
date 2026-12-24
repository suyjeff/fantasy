import { sharedUrl } from '@/data/sharedGrades'

// Feedback goes to the worker (workers/grades, POST /feedback), which emails it on. Under ?asgm=mock nothing is sent
// and every send succeeds.

const mock = () => new URLSearchParams(window.location.search).get('asgm') === 'mock'

/** Whether there is anywhere to send it: the worker's address is set at build time. */
export const feedbackOn = () => mock() || sharedUrl() !== null

/** The worker's own caps (workers/grades/src/feedback.ts). */
export const NAME_MAX = 80
export const MESSAGE_MAX = 2000

export type SendResult = 'sent' | 'slow' | 'failed'

export const sendFeedback = async (f: { name: string; message: string }): Promise<SendResult> => {
  if (mock()) return 'sent'
  try {
    // A string body goes as text/plain, which needs no CORS preflight; the worker parses it as JSON.
    const res = await fetch(`${sharedUrl()}/feedback`, { method: 'POST', body: JSON.stringify(f), signal: AbortSignal.timeout(15_000) })
    return res.ok ? 'sent' : res.status === 429 ? 'slow' : 'failed'
  } catch {
    return 'failed'
  }
}
