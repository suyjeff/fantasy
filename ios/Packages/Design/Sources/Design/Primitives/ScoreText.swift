import SwiftUI

/// A fantasy score, marked by what it is the same way everywhere: final is solid, live has a dot before it, a projection is
/// lighter over a dotted line, and banked is solid and says so aloud.
public struct ScoreText: View {
  private let shown: String
  private let kind: ScoreKind
  private let role: TypeRole
  @ScaledMetric(relativeTo: .body) private var dot = 7.0

  public init(_ shown: String, _ kind: ScoreKind, role: TypeRole = .rowFigure) {
    self.shown = shown
    self.kind = kind
    self.role = role
  }

  public var body: some View {
    HStack(spacing: dot * 0.7) {
      if kind == .live {
        Circle().fill(Color.ink(.up)).frame(width: dot, height: dot)
      }
      figure
        .textRole(role)
        .foregroundStyle(kind == .projected ? Color.ink(.detail) : Color.primary)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(kind.spoken(shown))
  }

  private var figure: Text {
    kind == .projected ? Text(shown).underline(true, pattern: .dot) : Text(shown)
  }
}

/// A game's state in a small tag: Final, or the clock of one under way. Nothing before kickoff.
public struct GameStateTag: View {
  private let kind: ScoreKind
  private let clock: String?

  public init(_ kind: ScoreKind, clock: String? = nil) {
    self.kind = kind
    self.clock = clock
  }

  public var body: some View {
    switch kind {
    case .live: Tag(clock ?? "Live", tone: .pos, spoken: Spoken.sentence(["Live", clock]))
    case .final: Tag("Final")
    case .projected, .banked: EmptyView()
    }
  }
}

/// A player's score this week over a line that says where it stands: live with the clock and where he's heading, or final
/// with how far he landed from his projection.
public struct WeekScore: View {
  private let state: WeekState
  @Environment(\.dynamicTypeSize) private var size

  public init(_ state: WeekState) {
    self.state = state
  }

  public var body: some View {
    VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 3) {
      ScoreText(state.value, state.kind)
      if state.kind == .live || state.kind == .final {
        ViewThatFits(in: .horizontal) {
          HStack(spacing: 6) { line }.fixedSize()
          VStack(alignment: size.isAccessibilitySize ? .leading : .trailing, spacing: 3) { line }
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(state.spoken)
  }

  @ViewBuilder private var line: some View {
    GameStateTag(state.kind, clock: state.clock)
    if let delta = state.delta {
      Text(delta).textRole(.detailFigure).toned(state.deltaTone)
    }
    if let heading = state.heading {
      Text("→\(heading)").textRole(.detailFigure)
    }
    Text(state.kind == .final ? "proj \(state.projected)" : "of \(state.projected)")
      .textRole(.detailFigure)
      .foregroundStyle(Color.ink(.detail))
  }
}

/// A week's readout: what was scored against what was projected, "9.6 vs 20.4 proj", or the projection alone.
public struct ScoredVs: View {
  private let scored: String?
  private let projected: String?

  public init(scored: String?, projected: String?) {
    self.scored = scored
    self.projected = projected
  }

  public var body: some View {
    // The words wrap together if they have to, in one text.
    ProseText(parts, spoken: Spoken.sentence([scored.map { "Scored \(Spoken.figure($0))" }, projected.map { "projected \(Spoken.figure($0))" }]))
  }

  private var parts: [ProseText.Part] {
    var out: [ProseText.Part] = []
    if let scored { out.append(.figure(scored)) }
    if let projected {
      if scored != nil { out.append(.words(" vs ")) }
      out += [.figure(projected), .words(" proj")]
    }
    return out
  }
}
