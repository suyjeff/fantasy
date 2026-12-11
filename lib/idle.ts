type IdleWin = typeof globalThis & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }

/** Runs `fn` when the page next has an idle moment (at most `timeout` ms away); returns a cancel. Without idle callbacks, a short timer. */
export const whenIdle = (fn: () => void, timeout = 1000): (() => void) => {
  const g = globalThis as IdleWin
  if (g.requestIdleCallback) {
    const id = g.requestIdleCallback(fn, { timeout })
    return () => g.cancelIdleCallback?.(id)
  }
  const id = setTimeout(fn, Math.min(200, timeout / 4))
  return () => clearTimeout(id)
}

/** whenIdle as a promise, for a loop that yields between steps. */
export const idle = (timeout = 1000) => new Promise<void>((resolve) => void whenIdle(resolve, timeout))
