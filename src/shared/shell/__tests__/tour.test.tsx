// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import Tour from '../Tour'

afterEach(cleanup)

// Safari 26 paints a solid band under its toolbar when <html> clips.
it('holds the page still without touching overflow on <html>', () => {
  const { unmount } = render(<Tour step={0} setStep={() => {}} onClose={() => {}} phone />)
  expect(document.documentElement.style.overflow).toBe('')
  expect(document.body.style.overflow).toBe('hidden')
  unmount()
  expect(document.body.style.overflow).toBe('')
})
