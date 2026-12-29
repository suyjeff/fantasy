// How the app writes a probability. Percents are only ever whole numbers, and nothing reads 100% or 0% unless it is
// certain: a share strictly between 0 and 1 never rounds to a certainty (99.6% reads ">99%", 0.3% reads "<1%").

/** A share as a whole percent. Only an exact 1 or 0 reads 100% or 0%. */
export const pct = (n: number | null | undefined) => {
  if (n === null || n === undefined || Number.isNaN(n)) return '–'
  const r = Math.round(n * 100)
  if (n > 0 && n < 1) {
    if (r >= 100) return '>99%'
    if (r <= 0) return '<1%'
  }
  return `${r}%`
}

/**
 * A simulated or forecast probability, as a whole percent. Even an exact 1 or 0 from the arithmetic reads ">99%" or
 * "<1%": 100% and 0% appear only when `settled` says the outcome is decided (clinched, eliminated).
 */
export const odds = (p: number | null | undefined, settled?: 'in' | 'out' | null) => {
  if (p === null || p === undefined || Number.isNaN(p)) return '–'
  if (settled === 'in') return '100%'
  if (settled === 'out') return '0%'
  const r = Math.round(p * 100)
  if (r >= 100) return '>99%'
  if (r <= 0) return '<1%'
  return `${r}%`
}

/** A change, signed: +1.2, −0.4, 0.0. */
export const fmtSigned = (n: number | null | undefined, digits = 1) => {
  if (n === null || n === undefined || Number.isNaN(n)) return '–'
  // Anything that rounds to zero at the shown precision is zero: no "-0.0".
  if (Math.abs(n) < 0.5 * 10 ** -digits) return (0).toFixed(digits)
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st. */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** A record: 8-3, or 8-3-1 with a tie. */
export const recordText = (s: { wins: number; losses: number; ties: number }) => `${s.wins}-${s.losses}${s.ties ? `-${s.ties}` : ''}`

/** "A", "A and B", "A, B and C". */
export const listAnd = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/** A figure to a digit (or `digits`), a dash for none. */
export const fmt = (n: number | null | undefined, digits = 1) => (n === null || n === undefined || Number.isNaN(n) ? '–' : n.toFixed(digits))

/**
 * One of a simulated team's odds, settled by its clinch status: playoffs read
 * it directly; bye, final and title are only ever settled at zero, by elimination.
 */
export const simOdds = (s: { playoffs: number; bye: number; final: number; title: number; clinch: 'in' | 'out' | null } | null | undefined, key: 'playoffs' | 'bye' | 'final' | 'title') =>
  s ? odds(s[key], key === 'playoffs' ? s.clinch : s.clinch === 'out' ? 'out' : null) : '–'

/** A read on a player as a signed percent: −25%, +10%. */
export const signedPct = (p: number) => `${fmtSigned(p * 100, 0)}%`

/** How long ago a timestamp (ms) was, compactly: "40m", "5h", "3d". */
export const ago = (ms: number) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60_000))
  return m < 60 ? `${m}m` : m < 60 * 24 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`
}

/** 128255 -> 128k, for counts where only the order of magnitude matters. */
export const compact = (n: number) => (n >= 999_500 ? `${(n / 1e6).toFixed(1)}M` : n >= 9950 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
