import Foundation
#if canImport(CryptoKit)
import CryptoKit
#endif

/// The SHA-1 of `data` in lowercase hex, which the site's snapshots are named by.
func sha1(_ data: Data) -> String {
  #if canImport(CryptoKit)
  let bytes = Insecure.SHA1.hash(data: data).map { $0 }
  #else
  let bytes = plainSHA1(data)
  #endif
  return bytes.map { ($0 < 16 ? "0" : "") + String($0, radix: 16) }.joined()
}

#if !canImport(CryptoKit)
/// For Linux, where these tests run.
private func plainSHA1(_ data: Data) -> [UInt8] {
  var bytes = [UInt8](data) + [0x80]
  bytes += [UInt8](repeating: 0, count: (120 - bytes.count % 64) % 64)
  bytes += (0..<8).map { UInt8(truncatingIfNeeded: (data.count * 8) >> (56 - 8 * $0)) }
  func turn(_ x: UInt32, _ n: UInt32) -> UInt32 { x << n | x >> (32 - n) }
  var h: [UInt32] = [0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476, 0xc3d2_e1f0]
  for block in stride(from: 0, to: bytes.count, by: 64) {
    var w = (0..<16).map { i in bytes[(block + i * 4)..<(block + i * 4 + 4)].reduce(UInt32(0)) { $0 << 8 | UInt32($1) } }
    for i in 16..<80 { w.append(turn(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1)) }
    var (a, b, c, d, e) = (h[0], h[1], h[2], h[3], h[4])
    for i in 0..<80 {
      let (f, k): (UInt32, UInt32) =
        switch i {
        case ..<20: (b & c | ~b & d, 0x5a82_7999)
        case ..<40: (b ^ c ^ d, 0x6ed9_eba1)
        case ..<60: (b & c | b & d | c & d, 0x8f1b_bcdc)
        default: (b ^ c ^ d, 0xca62_c1d6)
        }
      (a, b, c, d, e) = (turn(a, 5) &+ f &+ e &+ k &+ w[i], a, turn(b, 30), c, d)
    }
    for (i, x) in [a, b, c, d, e].enumerated() { h[i] &+= x }
  }
  return h.flatMap { x in [24, 16, 8, 0].map { UInt8(truncatingIfNeeded: x >> $0) } }
}
#endif
