// The random numbers and the normal curve, as src/engine/forecast.ts and src/shared/lib/num.ts have them, term for term.
// JavaScript never fuses a multiply and an add, and neither does Swift unless asked: never write addingProduct here.
#if canImport(Darwin)
  import Darwin
#elseif canImport(Glibc)
  import Glibc
#endif

let root2 = 1.4142135623730951

/// murmur3's finalizer.
@inline(__always) func mix(_ x: UInt32) -> UInt32 {
  var h = x
  h ^= h >> 16
  h = h &* 0x7feb_352d
  h ^= h >> 15
  h = h &* 0x846c_a68b
  return h ^ (h >> 16)
}

/// A standard normal for a season of a stream, a week (the level has a slot of its own) and a team. Hashed a part at a time,
/// since a season's draws share the first and a week's the second.
enum Draw {
  static let levelSlot: Int32 = 4095

  @inline(__always) static func season(_ seed: UInt32, _ season: Int32) -> UInt32 {
    mix(seed ^ (UInt32(bitPattern: season) &+ 1) &* 0x9e37_79b1)
  }
  @inline(__always) static func week(_ season: UInt32, _ slot: Int32) -> UInt32 {
    mix(season ^ (UInt32(bitPattern: slot) &+ 1) &* 0x85eb_ca6b)
  }
  @inline(__always) static func normal(_ week: UInt32, _ team: Int32) -> Double {
    phiInv((Double(mix(week ^ (UInt32(bitPattern: team) &+ 1) &* 0xc2b2_ae35)) + 0.5) / 4294967296)
  }
}

private func tail(_ q: Double) -> Double {
  let r = (-2 * log(q)).squareRoot()
  let top = ((((-7.784894002430293e-3 * r - 3.223964580411365e-1) * r - 2.400758277161838) * r - 2.549732539343734) * r + 4.374664141464968) * r + 2.938163982698783
  let bottom = (((7.784695709041462e-3 * r + 3.224671290700398e-1) * r + 2.445134137142996) * r + 3.754408661907416) * r + 1
  return top / bottom
}

/// Acklam's inverse of the normal curve.
@inline(__always) func phiInv(_ p: Double) -> Double {
  if p <= 0 { return -.infinity }
  if p >= 1 { return .infinity }
  if p < 0.02425 { return tail(p) }
  if p > 1 - 0.02425 { return -tail(1 - p) }
  let q = p - 0.5
  let r = q * q
  let top = (((((-3.969683028665376e1 * r + 2.209460984245205e2) * r - 2.759285104469687e2) * r + 1.38357751867269e2) * r - 3.066479806614716e1) * r + 2.506628277459239) * q
  let bottom = ((((-5.447609879822406e1 * r + 1.615858368580409e2) * r - 1.556989798598866e2) * r + 6.680131188771972e1) * r - 1.328068155288572e1) * r + 1
  return top / bottom
}

func phi(_ x: Double) -> Double {
  let t = 1 / (1 + 0.3275911 * (abs(x) / root2))
  let series = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t
  let y = 1 - series * exp(-(x * x) / 2)
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y)
}

/// Scores for a game whose winner is fixed (forecast.ts lockedScores): a draw that went that way is kept, and one that
/// didn't keeps its sum and moves its margin to the same quantile of the winner's side.
func lockedScores(aWins: Bool, _ a: Double, _ b: Double, mu: Double, sd: Double) -> (Double, Double) {
  let d = a - b
  if (d > 0) == aWins && d != 0 { return (a, b) }
  let sum = a + b
  let bWins = phi(-mu / sd)
  let u = phi((d - mu) / sd)
  let level = aWins ? bWins + (bWins > 0 ? u / bWins : 0.5) * (1 - bWins) : (bWins < 1 ? (u - bWins) / (1 - bWins) : 0.5) * bWins
  var m = mu + sd * phiInv(level < 1e-12 ? 1e-12 : level > 1 - 1e-12 ? 1 - 1e-12 : level)
  if aWins ? !(m > 0) : !(m < 0) { m = aWins ? 1e-6 : -1e-6 }
  return ((sum + m) / 2, (sum - m) / 2)
}
