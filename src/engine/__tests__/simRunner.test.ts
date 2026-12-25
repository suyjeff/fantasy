// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hurry, runSteps } from '../simRunner'

// One step of work each, recording the order the tasks ran in.
const job = (name: string, ran: string[]) =>
  (function* () {
    ran.push(name)
    return name
  })()

describe('the shared queue', () => {
  const idle = vi.fn((_cb: () => void) => 7)
  const cancel = vi.fn()
  // Urgent turns go through a message port: each post is one pump scheduled.
  const turns = vi.spyOn(MessagePort.prototype, 'postMessage')
  beforeEach(() => {
    idle.mockClear()
    cancel.mockClear()
    turns.mockClear()
    Object.assign(globalThis, { requestIdleCallback: idle, cancelIdleCallback: cancel })
  })
  afterEach(() => {
    Object.assign(globalThis, { requestIdleCallback: undefined, cancelIdleCallback: undefined })
  })

  it('cancels the idle callback when urgent work arrives, and runs one pump chain', async () => {
    const ran: string[] = []
    const background = runSteps(job('background', ran), { urgent: false })
    expect(idle).toHaveBeenCalledTimes(1)
    const a = runSteps(job('a', ran))
    const b = runSteps(job('b', ran))
    expect(cancel).toHaveBeenCalledWith(7)
    expect(turns).toHaveBeenCalledTimes(1)
    await Promise.all([a.done, b.done, background.done])
    expect(ran).toEqual(['a', 'b', 'background'])
    expect(idle).toHaveBeenCalledTimes(1)
  })

  it('hurries an idle task without waiting for idle time', async () => {
    const ran: string[] = []
    const t = runSteps(job('late', ran), { urgent: false })
    hurry(t.task)
    expect(cancel).toHaveBeenCalledWith(7)
    expect(await t.done).toBe('late')
  })

  it('runs higher priority first, and counts only its own work as spent', async () => {
    const ran: string[] = []
    const low = runSteps(job('low', ran), { priority: 1 })
    const high = runSteps(job('high', ran), { priority: 2 })
    await Promise.all([low.done, high.done])
    expect(ran).toEqual(['high', 'low'])
    expect(low.task.spent).toBeLessThan(5)
  })
})
