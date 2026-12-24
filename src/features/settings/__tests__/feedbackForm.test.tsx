/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import FeedbackForm from '../FeedbackForm'

const box = () => screen.getByLabelText<HTMLTextAreaElement>('Feedback')
const reply = (status: number) => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status }))
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => vi.stubEnv('VITE_FF_GRADES_URL', 'https://worker.test/'))
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('keeps a draft over a close, keeps it when a send fails, and clears it once sent', async () => {
  const f = reply(502)
  const first = render(<FeedbackForm />)
  expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Sam' } })
  fireEvent.change(box(), { target: { value: 'More slate' } })
  first.unmount()

  render(<FeedbackForm />)
  expect(box().value).toBe('More slate')
  fireEvent.click(screen.getByRole('button'))
  await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Didn't send/))
  expect(box().value).toBe('More slate')

  reply(204)
  fireEvent.click(screen.getByRole('button'))
  await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Sent/))
  expect(box().value).toBe('')
  expect(f.mock.calls[0]![0]).toBe('https://worker.test/feedback')
  expect(JSON.parse(String(f.mock.calls[0]![1].body))).toEqual({ name: 'Sam', message: 'More slate' })
})
