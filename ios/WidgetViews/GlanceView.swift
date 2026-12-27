import Design
import Glances
import SwiftUI

/// Your matchup in each of the shapes a widget comes in. In the app too, whose gallery is where they are pictured and audited.
struct GlanceView: View {
    enum Shape { case small, medium, rectangle, circle, line }

    /// Nil before the app has opened a league.
    let glance: Glance?
    let shape: Shape
    let now: Date

    var body: some View {
        Group {
            if let glance, let mine = glance.mine, let theirs = glance.theirs {
                switch shape {
                case .small: small(glance, mine, theirs)
                case .medium: medium(glance, mine, theirs)
                case .rectangle: rectangle(glance, mine, theirs)
                case .circle: circle(mine)
                case .line: Text([words(mine, theirs), mine.win].compactMap { $0 }.joined(separator: " · "))
                }
            } else {
                nothing
            }
        }
        // A widget can't grow with its words.
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    // ---------- The Home Screen ----------

    private func small(_ glance: Glance, _ mine: Glance.Side, _ theirs: Glance.Side) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            heading(glance)
            Spacer(minLength: 4)
            line(mine, lines: 2)
            line(theirs, lines: 2).padding(.top, 4)
            Spacer(minLength: 4)
            if let share = mine.share, let win = mine.win {
                Odds(share: share)
                Text("\(win) to win").textRole(.rowDetail).lineLimit(1).padding(.top, 4)
            } else if let left = mine.left {
                Text(left).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func medium(_ glance: Glance, _ mine: Glance.Side, _ theirs: Glance.Side) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            heading(glance)
            Spacer(minLength: 2)
            HStack(alignment: .top, spacing: 12) {
                column(mine, .leading)
                column(theirs, .trailing)
            }
            Spacer(minLength: 2)
            if let share = mine.share, let win = mine.win {
                HStack(spacing: 10) {
                    Text(win).textRole(.detailFigure).fixedSize()
                    Odds(share: share)
                    if let theirs = theirs.win { Text(theirs).textRole(.detailFigure).fixedSize() }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func heading(_ glance: Glance) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(glance.title).fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.7).layoutPriority(1)
            Spacer(minLength: 0)
            Text(glance.age(now)).foregroundStyle(Color.ink(.detail)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .textRole(.rowDetail)
    }

    private func line(_ side: Glance.Side, lines: Int) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(side.name).textRole(.rowDetail).lineLimit(lines).minimumScaleFactor(0.7).multilineTextAlignment(.leading)
            Spacer(minLength: 0)
            ScoreText(side.score, kind(side)).layoutPriority(1)
        }
    }

    private func column(_ side: Glance.Side, _ alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 0) {
            Text(side.name).textRole(.rowName).lineLimit(1).minimumScaleFactor(0.7)
            ScoreText(side.score, kind(side), role: .screenTitle)
            if let left = side.left { Text(left).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)).lineLimit(1) }
        }
        .frame(maxWidth: .infinity, alignment: Alignment(horizontal: alignment, vertical: .center))
    }

    // ---------- The Lock Screen ----------

    private func rectangle(_ glance: Glance, _ mine: Glance.Side, _ theirs: Glance.Side) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            line(mine, lines: 1)
            line(theirs, lines: 1)
            Text([mine.win.map { "\($0) to win" }, glance.age(now)].compactMap { $0 }.joined(separator: " · ")).textRole(.rowDetail).foregroundStyle(Color.ink(.detail)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    @ViewBuilder private func circle(_ mine: Glance.Side) -> some View {
        if let share = mine.share, let win = mine.win {
            Gauge(value: min(1, max(0, share))) { Text("Win") } currentValueLabel: { Text(win) }.gaugeStyle(.accessoryCircular)
        } else {
            Text(mine.score).textRole(.rowFigure).minimumScaleFactor(0.6)
        }
    }

    // ---------- Words ----------

    @ViewBuilder private var nothing: some View {
        switch shape {
        case .circle, .line: Text("No game")
        case .small, .medium, .rectangle:
            VStack(alignment: .leading, spacing: 2) {
                Text(glance?.title ?? "CeeEmCee").textRole(shape == .rectangle ? .rowDetail : .sectionHeader)
                Text(glance == nil ? "Open the app to pick a league" : "No game this week").textRole(.rowDetail).foregroundStyle(Color.ink(.detail))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }

    private func kind(_ side: Glance.Side) -> Design.ScoreKind { Design.ScoreKind(rawValue: side.kind.rawValue) ?? .final }
    private func words(_ mine: Glance.Side, _ theirs: Glance.Side) -> String { "\(mine.score)–\(theirs.score)" }

    private var spoken: String {
        guard let glance, let mine = glance.mine, let theirs = glance.theirs else { return glance == nil ? "Open the app to pick a league" : "No game this week" }
        func side(_ side: Glance.Side) -> [String?] { [side.name, kind(side).spoken(side.score)] }
        return Spoken.sentence([glance.title] + side(mine) + side(theirs) + [mine.win.map { "\(Spoken.figure($0)) to win" }, "as of \(glance.age(now))"])
    }
}

/// Your share of the odds. The two parts differ in weight and not only in colour, since a tinted Home Screen has one colour.
private struct Odds: View {
    let share: Double
    @Environment(\.designAccent) private var accent

    var body: some View {
        GeometryReader { space in
            // Neither side with a chance shrinks to nothing.
            let mine = min(space.size.width - 6, max(6, space.size.width * share))
            Capsule().fill(Color.primary.opacity(0.2))
                .overlay(alignment: .leading) { Capsule().fill(Color.ink(accent.ink)).frame(width: mine) }
        }
        .frame(height: 6)
    }
}
