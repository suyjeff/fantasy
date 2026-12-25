// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AsgmProvider, useAsgm } from '../AsgmProvider'
import { keys } from '../lib/keys'
import { saveUse } from '../store'

let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  process.env.VITE_FF_GRADES_URL = 'https://worker.test'
  root = createRoot(document.createElement('div'))
})
afterEach(() => {
  act(() => root.unmount())
  localStorage.clear()
  delete process.env.VITE_FF_GRADES_URL
  vi.unstubAllGlobals()
})

it('starts on your own key when one is in use, and never asks the free worker for its allowance', async () => {
  const fetcher = vi.fn(async () => new Response('{}'))
  vi.stubGlobal('fetch', fetcher)
  keys.save({ provider: 'groq', key: 'k' })
  saveUse('key')
  const seen: string[] = []
  const Read = () => (seen.push(useAsgm().provider), null)
  await act(async () => root.render(<AsgmProvider league={null} leagueId={null} onPage goPage={() => {}}><Read /></AsgmProvider>))
  await act(async () => void (await import('../lib')))
  expect(fetcher).not.toHaveBeenCalled()
  expect(new Set(seen)).toEqual(new Set(['groq']))
})
