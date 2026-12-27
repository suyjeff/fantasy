import Design
import Screens
import Slices
import SwiftUI

/// The model at work, as the web's reveal shows it: its face as a drawn study, its name, and each team's parts worked through
/// a row at a time. The teams stand as they did last week and none has its total beside it, so nothing is given away.
struct ModelAct: View, Animatable {
    let teams: [RevealTeam]
    /// From 0 to 1 of the act, which everything in it follows.
    var progress: Double
    @Environment(\.designAccent) private var accent

    nonisolated var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    private static let row: CGFloat = 18
    private static let cell: CGFloat = 46

    var body: some View {
        ViewThatFits(in: .vertical) {
            act(face: 168)
            act(face: 112)
            act(face: nil)
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: 480, maxHeight: .infinity)
        // A drawing, laid out to the point: it has nothing that the ranking after it doesn't say.
        .dynamicTypeSize(.large)
        .accessibilityHidden(true)
    }

    private func act(face: CGFloat?) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if let face { Monke(progress: progress / 0.6).frame(width: face, height: face).frame(maxWidth: .infinity) }
            VStack(alignment: .leading, spacing: 4) {
                Text(name).textRole(.heroScore).lineLimit(1).minimumScaleFactor(0.6)
                Text("Many Orangutans Nervously Keyboarding Estimates").detailed()
            }
            .opacity(shown(from: 0.08))
            Text(formula).textRole(.detailFigure).foregroundStyle(Color.ink(.detail)).opacity(shown(from: 0.2))
            VStack(spacing: 0) {
                head
                ForEach(Array(teams.enumerated()), id: \.element.team.id) { index, team in line(team, index) }
            }
            .overlay(alignment: .topLeading) { scan }
            working.opacity(shown(from: 0.4))
        }
        .padding(.vertical, 12)
    }

    // ---------- Its name ----------

    private var name: AttributedString {
        var out = AttributedString()
        for letter in "M.O.N.K.E." {
            var one = AttributedString(String(letter))
            if letter == "." { one.foregroundColor = Color.ink(accent.ink) }
            out += one
        }
        return out
    }
    private var formula: AttributedString {
        var sum = AttributedString("Σ wᵢ·zᵢ")
        sum.foregroundColor = Color.ink(accent.ink)
        return AttributedString("power = Φ( ") + sum + AttributedString(" · σ / √2σ )")
    }

    // ---------- The league, by its parts ----------

    private var head: some View {
        HStack(spacing: 0) {
            Text("Team").frame(maxWidth: .infinity, alignment: .leading)
            ForEach(Array((teams.first?.parts ?? []).enumerated()), id: \.offset) { index, part in
                VStack(alignment: .trailing, spacing: 0) {
                    Text(RevealWords.short(part.key))
                    Text(part.share, format: .number.precision(.fractionLength(2))).toned(.accent)
                }
                .frame(width: Self.cell, alignment: .trailing)
                .opacity(shown(from: 0.2 + Double(index) * 0.03))
            }
        }
        .textRole(.axis)
        .foregroundStyle(Color.ink(.detail))
        .padding(.bottom, 4)
    }

    private func line(_ team: RevealTeam, _ index: Int) -> some View {
        HStack(spacing: 0) {
            Text(team.team.name).textRole(.axis).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading).padding(.trailing, 8)
                .opacity(shown(from: 0.2 + Double(index) * 0.01))
            ForEach(Array(team.parts.enumerated()), id: \.offset) { column, part in
                Text(part.value, format: Self.signed)
                    .textRole(.axis)
                    .frame(width: Self.cell, height: Self.row, alignment: .trailing)
                    .background(Color.ink(part.value < 0 ? .down : accent.ink).opacity(min(0.45, 0.06 + abs(part.value) * 0.2)))
                    .opacity(shown(from: 0.22 + Double(column) * 0.03 + Double(index) * 0.01))
            }
        }
        .frame(height: Self.row)
    }

    /// The row being worked through.
    private var at: Int { min(teams.count - 1, max(0, Int((progress - 0.45) / 0.5 * Double(teams.count)))) }
    private var scan: some View {
        Rectangle().fill(Color.ink(accent.ink).opacity(0.1))
            .overlay { Rectangle().strokeBorder(Color.ink(accent.ink).opacity(0.7), lineWidth: 1) }
            .frame(height: Self.row)
            .frame(maxHeight: .infinity, alignment: .bottom)
            .offset(y: -CGFloat(teams.count - 1 - at) * Self.row)
            .opacity(shown(from: 0.4))
    }
    @ViewBuilder private var working: some View {
        if teams.indices.contains(at) {
            HStack(spacing: 0) {
                Text(teams[at].team.name).foregroundStyle(Color.ink(.detail)).lineLimit(1)
                Spacer(minLength: 8)
                Text("Σ = ").foregroundStyle(Color.ink(.detail))
                Text(RevealWords.sum(teams[at]), format: Self.signed).toned(.accent)
            }
            .textRole(.detailFigure)
        }
    }

    private static let signed = FloatingPointFormatStyle<Double>.number.precision(.fractionLength(2)).sign(strategy: .always())
    private func shown(from start: Double) -> Double { min(1, max(0, (progress - start) / 0.08)) }
}

/// Over the ranking, whoever has just come in, large. When it is over, the first one stays there under the crown.
struct Presenter: View {
    let shows: RevealStage.Presents
    let teams: [RevealTeam]
    /// How many are in.
    let landed: Int

    var body: some View {
        HStack(spacing: 14) {
            Text(place).textRole(.heroScore).toned(tone).contentTransition(.numericText(countsDown: true)).frame(minWidth: 56, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).textRole(.trayTitle).lineLimit(2).minimumScaleFactor(0.8)
                Text(detail).detailed().lineLimit(1).minimumScaleFactor(0.8)
            }
            Spacer(minLength: 0)
            if let team {
                if team.rank == 1 {
                    Crown().frame(width: 52)
                } else if isLast {
                    Pile().frame(width: 64)
                } else {
                    Crest(team: team.team, size: 48)
                }
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 88)
        .marked(tone == .neutral || tone == .accent ? nil : tone)
        .background(Color.panel)
        .clipShape(.rect(cornerRadius: 24, style: .continuous))
        .overlay { if team?.rank == 1 { RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(lineWidth: 1.5).toned(.warn) } }
        .motion(.settle, value: landed)
        .accessibilityHidden(true)
    }

    private var team: RevealTeam? {
        if case .team(let index) = shows, teams.indices.contains(index) { teams[index] } else { nil }
    }
    private var isLast: Bool { team.map { RevealStage.isLast($0.rank, of: teams.count) } ?? false }
    private var place: String { "\(shows == .first ? 1 : max(1, teams.count - landed + 1))" }
    private var tone: Tone { team?.rank == 1 ? .warn : isLast ? .neg : team?.team.mine == true ? .accent : .neutral }
    private var title: String {
        switch shows {
        case .team: team?.team.name ?? ""
        case .middle: "The Middle"
        case .first: "First Place"
        }
    }
    private var detail: String {
        switch shows {
        case .team: team.map(RevealWords.line) ?? ""
        case .middle: "Sorting"
        case .first: "Resolving"
        }
    }
}

/// How far along it is, and that a tap ends it.
struct RevealSteps: View {
    /// From 0 to 1 of the model's act, and of the ranking.
    let model: Double
    let ranking: Double

    var body: some View {
        HStack(spacing: 10) {
            step("Model", model)
            step("Rank", ranking)
            Text("Tap to Skip").detailed().padding(.leading, 6)
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .accessibilityHidden(true)
    }

    private func step(_ name: String, _ share: Double) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(name).detailed()
            Capsule().fill(.primary.opacity(0.2)).frame(height: 3)
                .overlay { Capsule().fill(Color.primary).scaleEffect(x: share, anchor: .leading) }
                .clipShape(.capsule)
        }
    }
}
