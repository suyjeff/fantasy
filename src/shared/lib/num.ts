// Small arithmetic the engine and the features share.

export const round2 = (x: number) => Math.round(x * 100) / 100
export const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
/** 0 for an empty list, as the spreads below. */
export const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0)
export const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
/** Of a sorted list, between the two nearest values. */
export const quantile = (sorted: ArrayLike<number>, q: number) => {
  if (!sorted.length) return 0
  const at = (sorted.length - 1) * q
  const lo = Math.floor(at)
  return sorted[lo] + (sorted[Math.min(sorted.length - 1, lo + 1)] - sorted[lo]) * (at - lo)
}

const squares = (xs: number[]) => {
  const m = mean(xs)
  return xs.reduce((a, x) => a + (x - m) ** 2, 0)
}
/** The spread of a sample (over n - 1): weeks standing in for a season. */
export const sampleSd = (xs: number[]) => (xs.length < 2 ? 0 : Math.sqrt(squares(xs) / (xs.length - 1)))
/** The spread of a whole group (over n): every team in the league. */
export const populationSd = (xs: number[]) => (xs.length ? Math.sqrt(squares(xs) / xs.length) : 0)

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 on erf), |error| < 1.5e-7. */
export const phi = (x: number) => {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2))
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2)
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y)
}

export const logit = (p: number) => Math.log(p / (1 - p))
export const logistic = (x: number) => 1 / (1 + Math.exp(-x))
