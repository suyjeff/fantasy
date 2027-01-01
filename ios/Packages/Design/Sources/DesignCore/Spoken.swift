import Foundation

/// Figures as VoiceOver should say them. Slices send figures ready to show ("−1.2", ">99%"), and read as they're written
/// their signs are skipped or misread.
public enum Spoken {
  public static func figure(_ shown: String) -> String {
    let text = shown.trimmingCharacters(in: .whitespaces)
    if text.isEmpty || text == "–" || text == "—" || text == "…" { return "no figure" }
    var out = text
    for (sign, word) in [("−", "minus "), ("+", "plus "), (">", "over "), ("<", "under "), ("→", "heading for "), ("±", "plus or minus ")] where out.hasPrefix(sign) {
      out = word + out.dropFirst(sign.count).trimmingCharacters(in: .whitespaces)
      break
    }
    // "-1.2" is a minus only at the front: "8-3" is a record.
    if out.hasPrefix("-"), out.dropFirst().first?.isNumber == true { out = "minus " + out.dropFirst() }
    return out.replacingOccurrences(of: "%", with: " percent")
  }

  /// The parts that say something, as one sentence: "Rowan Ashby, running back, 14.2 projected". "Pts/wk" and "Pts/game" are for the eye.
  public static func sentence(_ parts: [String?]) -> String {
    parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
      .replacingOccurrences(of: "pts/wk", with: "points a week", options: .caseInsensitive).replacingOccurrences(of: "pts/game", with: "points a game", options: .caseInsensitive)
  }

  public static func position(_ tag: String) -> String {
    switch tag.uppercased() {
    case "QB": "quarterback"
    case "RB": "running back"
    case "WR": "wide receiver"
    case "TE": "tight end"
    case "K": "kicker"
    case "DEF", "DST": "defense"
    case "FLEX": "flex"
    case "SF": "superflex"
    case "BN": "bench"
    case "IR": "injured reserve"
    default: tag
    }
  }

  /// A chart in a sentence: how many weeks, the latest, the best and the worst.
  public static func weeks(_ title: String, _ weeks: [WeekValue], signed: Bool = false) -> String {
    guard let last = weeks.last, let best = weeks.max(by: { $0.value < $1.value }), let worst = weeks.min(by: { $0.value < $1.value }) else {
      return "\(title), no weeks yet"
    }
    let say = { (v: Double) in figure(signed ? Figures.signed(v) : Figures.points(v)) }
    if weeks.count == 1 { return "\(title), week \(last.week), \(say(last.value))" }
    return "\(title), \(weeks.count) weeks, latest \(say(last.value)), best \(say(best.value)) in week \(best.week), "
      + "worst \(say(worst.value)) in week \(worst.week)"
  }
}
