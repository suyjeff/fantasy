import React, { useState } from 'react'
import { Button, cx } from '@/shared/ds'
import { feedback } from '@/shared/lib/feedback'
import { MESSAGE_MAX, NAME_MAX, sendFeedback, type SendResult } from './lib/feedback'

// What is typed outlives the form, so closing Settings (or changing tabs on a phone) half way through keeps it.
let draft = { name: '', message: '' }

const FIELD = 'block w-full border border-ff-line2 bg-ff-panel px-2 text-12.5 text-ff-text placeholder:text-ff-muted transition-colors focus:border-ff-accent/70 focus:outline-hidden focus:ring-2 focus:ring-ff-accent/20'

const SAID: Record<SendResult, string> = { sent: 'Sent. Thank you.', slow: 'Too many at once. Try again later.', failed: "Didn't send. Try again." }

/** A name, a message and Send. The message clears once it is sent and stays when it isn't. */
const FeedbackForm = ({ className }: { className?: string }) => {
  const [value, setValue] = useState(draft)
  const [state, setState] = useState<'idle' | 'sending' | SendResult>('idle')
  const sending = state === 'sending'
  const set = (patch: Partial<typeof draft>) => {
    draft = { ...draft, ...patch }
    setValue(draft)
  }
  const edit = (patch: Partial<typeof draft>) => {
    set(patch)
    if (!sending) setState('idle')
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const sent = draft
    if (sending || !sent.message.trim()) return
    setState('sending')
    const result = await sendFeedback({ name: sent.name.trim(), message: sent.message.trim() })
    // Anything typed while it was going is a new message, and stays.
    if (result === 'sent' && draft.message === sent.message) set({ message: '' })
    setState(result)
    if (result === 'sent') feedback.success()
    else feedback.error()
  }
  return (
    <form onSubmit={submit} className={cx('flex flex-col gap-2', className)}>
      <input value={value.name} onChange={(e) => edit({ name: e.target.value })} aria-label="Your name" placeholder="Name" autoComplete="name" maxLength={NAME_MAX} className={cx(FIELD, 'h-ctl-md')} />
      <textarea value={value.message} onChange={(e) => edit({ message: e.target.value })} aria-label="Feedback" placeholder="Bug, idea, anything" required maxLength={MESSAGE_MAX} rows={4} className={cx(FIELD, 'ff-scroll resize-none py-1.5 leading-snug')} />
      <Button type="submit" disabled={sending || !value.message.trim()}>
        {sending ? 'Sending…' : 'Send feedback'}
      </Button>
      {/* Always in the page, so a screen reader hears it change; its line is held so nothing moves when it does. */}
      <p role="status" className={cx('min-h-4 text-pretty text-11.5 leading-4', state === 'sent' ? 'text-ff-text2' : 'text-ff-neg')}>
        {state !== 'idle' && state !== 'sending' ? SAID[state] : ''}
      </p>
    </form>
  )
}

export default FeedbackForm
