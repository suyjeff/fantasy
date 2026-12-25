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
