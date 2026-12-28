/** Run `fn` over `xs`, at most `limit` at a time. Each result is its own (a failure becomes null). */
export const pool = async <T, R>(xs: T[], limit: number, fn: (x: T) => Promise<R>): Promise<(R | null)[]> => {
  const out: (R | null)[] = new Array(xs.length).fill(null)
  let next = 0
  const worker = async () => {
    while (next < xs.length) {
      const i = next++
      try {
        out[i] = await fn(xs[i])
      } catch {
        out[i] = null
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, xs.length) }, worker))
  return out
}
