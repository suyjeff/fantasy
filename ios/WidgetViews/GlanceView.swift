import Design
import Glances
import SwiftUI
import WidgetKit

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
                case .line: Text(["\(mine.score)–\(theirs.score)", odds(mine)].compactMap { $0 }.joined(separator: ", "))
                }
            } else {
                nothing
            }
        }
        // A widget can't grow with its words.
        .dynamicTypeSize(...DynamicTypeSize.large)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    // ---------- The Home Screen ----------

    /// Two scores as large as they go, and under them who is ahead of whom. There is no room for names: the crests are theirs.
    private func small(_ glance: Glance, _ mine: Glance.Side, _ theirs: Glance.Side) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            big(mine)
            big(theirs, quiet: true).padding(.top, 8)
            Spacer(minLength: 6)
            if let share = mine.share, mine.win != nil { OddsBar(share, mine: .first) }
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(odds(mine) ?? mine.left ?? glance.title).textRole(.label).fixedSize()
                Spacer(minLength: 0)
                age(glance)
            }
            .padding(.top, 6)
        }
        .foregroundStyle(Ink.words)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func big(_ side: Glance.Side, quiet: Bool = false) -> some View {
        // Theirs is the quieter of the two, and a projection is as quiet as it is anywhere.
        let light = quiet || side.kind == .proj
        return HStack(spacing: 8) {
            Badge(side: side, size: 30)
            Spacer(minLength: 0)
            Text(side.score)
                .textRole(.hero, quiet: light)
                .foregroundStyle(light ? Ink.detail : .words)
                .lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(height: 36)
    }

    /// The two of them facing, with their names.
    private func medium(_ glance: Glance, _ mine: Glance.Side, _ theirs: Glance.Side) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(glance.title).textRole(.label).lineLimit(1).layoutPriority(1)
                Spacer(minLength: 0)
                age(glance)
            }
            Spacer(minLength: 4)
            HStack(alignment: .top, spacing: 16) {
                column(mine, .leading)
                column(theirs, .trailing)
            }
            Spacer(minLength: 4)
            if let share = mine.share, let win = mine.win {
                HStack(spacing: 10) {
                    Text(win).fixedSize()
                    OddsBar(share, mine: .first)
                    if let theirs = theirs.win { Text(theirs).fixedSize() }
                }
                .textRole(.smallFigure)
            }
        }
        .foregroundStyle(Ink.words)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func column(_ side: Glance.Side, _ alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 0) {
            // One that shrinks to fit keeps the other's height, so the scores stay level.
            Text(side.name).textRole(.body).lineLimit(1).minimumScaleFactor(0.8).frame(height: 20)
            ScoreText(side.score, kind(side), role: .hero).minimumScaleFactor(0.7)
            if let left = side.left { Text(left).textRole(.detail).foregroundStyle(Ink.detail).lineLimit(1) }
        }
        .frame(maxWidth: .infinity, alignment: Alignment(horizontal: alignment, vertical: .center))
    }

    private func age(_ glance: Glance) -> some View {
        Text(glance.age(now)).textRole(.detail).foregroundStyle(Ink.detail).lineLimit(1).minimumScaleFactor(0.7)
    }

    // ---------- The Lock Screen ----------

    private func rectangle(_ glance: Glance, _ mine: Glance.Side, _ theirs: Glance.Side) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            line(mine)
            line(theirs)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if let odds = odds(mine) ?? mine.left { Text(odds).textRole(.label).lineLimit(1).layoutPriority(1) }
                Spacer(minLength: 0)
                age(glance)
            }
        }
        .foregroundStyle(Ink.words)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func line(_ side: Glance.Side) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(side.name).textRole(.detail).lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            ScoreText(side.score, kind(side), role: .smallFigure).layoutPriority(1)
        }
    }

    @ViewBuilder private func circle(_ mine: Glance.Side) -> some View {
        if let share = mine.share, let win = mine.win {
            Gauge(value: min(1, max(0, share))) { Text("Win") } currentValueLabel: { Text(win) }.gaugeStyle(.accessoryCircular)
        } else {
            Text(mine.score).textRole(.figure).lineLimit(1).minimumScaleFactor(0.6)
        }
    }

    // ---------- Words ----------

    @ViewBuilder private var nothing: some View {
        switch shape {
        case .line: Text("No game")
        case .circle: IconImage(.week, size: 24).foregroundStyle(Ink.words)
        case .rectangle:
            HStack(spacing: 8) {
                IconImage(.week, size: 24)
                Text(none).textRole(.label).lineLimit(2)
            }
            .foregroundStyle(Ink.words)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        case .small, .medium:
            VStack(spacing: 10) {
                IconImage(.week, size: 26).foregroundStyle(Ink.accent).frame(width: 52, height: 52).background(Ink.accentFill, in: .circle)
                Text(none).textRole(.label).foregroundStyle(Ink.detail).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
    private var none: String { glance == nil ? "Open the app to pick a league" : "No game this week" }

    private func kind(_ side: Glance.Side) -> Design.ScoreKind { Design.ScoreKind(rawValue: side.kind.rawValue) ?? .final }
    private func odds(_ side: Glance.Side) -> String? { side.win.map { "\($0) to win" } }

    private var spoken: String {
        guard let glance, let mine = glance.mine, let theirs = glance.theirs else { return none }
        func side(_ side: Glance.Side) -> [String?] { [side.name, kind(side).spoken(side.score), side.left] }
        return Spoken.sentence([glance.title] + side(mine) + side(theirs) + [mine.win.map { "\(Spoken.figure($0)) to win" }, "as of \(glance.age(now))"])
    }
}

/// A team's crest by its initials, since a widget can't wait for a picture. Tinted, a widget has one colour, which would fill the
/// crest and the letters alike.
private struct Badge: View {
    let side: Glance.Side
    let size: CGFloat
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        if mode == .fullColor {
            CrestPicture(nil, name: side.name, id: side.id ?? side.name, size: size)
        } else {
            Text(Initials.of(side.name)).textRole(.detail).lineLimit(1)
                .frame(width: size, height: size)
                .background(Ink.words.opacity(0.2), in: .rect(cornerRadius: size * 0.28, style: .continuous))
        }
    }
}
