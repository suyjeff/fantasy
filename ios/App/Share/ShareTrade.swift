import Design
import LeagueModel
import Screens
import Slices
import SwiftUI

/// A trade between two teams, to send.
struct ShareTray: View {
    let key: String
    let league: League

    var body: some View {
        if let me = league.settings?.team?.id, let trade = TradeArg(key: key) {
            ShareTrade(deal: trade.deal(from: me), about: .share(key), league: league)
        } else {
            EmptyState(Route.share(key).gone, icon: .warning)
        }
    }
}

/// A trade as a picture and a link. Pitched to one team it says only what the deal does for them, and to the league what it
/// does for everyone (src/engine/tradeShare.ts).
struct ShareTrade: View {
    enum Reader: Hashable {
        case league, team(TeamID)
    }

    let deal: DealArg
    let about: Route
    let league: League
    /// Nil until another is picked: the first team it is with.
    @State private var picked: Reader?
    @State private var signs = true
    @State private var note = ""
    @State private var played = 0
    @State private var card: Card?
    @Environment(\.colorScheme) private var scheme
    /// As the web's note is (`NOTE_MAX`).
    private static let longest = 90

    /// The picture as it will be sent, and what it was drawn from.
    private struct Card {
        var image: UIImage
        var slice: ShareTradeSlice
    }

    var body: some View {
        let to = reader
        Asked(league, about: about, again: [AnyHashable(to), AnyHashable(signs), AnyHashable(note), AnyHashable(played)]) {
            try await league.ask(.shareTrade, ShareTradeArg(deal, to: team(to), sign: signs, note: note))
        } content: { slice in
            TrayPage("Share Trade", shows: about) { page(slice) }
        }
        .task(id: league.round) {
            // It stands without what it does to their playoffs.
            do { for try await _ in try await league.run(.leverage(DealsArg([deal]))) { played += 1 } } catch {}
        }
    }

    private var reader: Reader {
        if let picked { return picked }
        let mine = league.settings?.team?.id
        return deal.teams.first { $0 != mine }.map { .team($0) } ?? .league
    }
    private func team(_ reader: Reader) -> TeamID? { if case .team(let id) = reader { id } else { nil } }

    @ViewBuilder private func page(_ slice: ShareTradeSlice) -> some View {
        Panel {
            OptionMenu("For", selection: Binding { reader } set: { picked = $0 }, options: options(slice))
            Toggle("Sign It", isOn: $signs).textRole(.rowName).frame(minHeight: 44)
            TextField("Add a note", text: $note)
                .textRole(.rowName)
                .submitLabel(.done)
                .frame(minHeight: 44)
                .onChange(of: note) { _, new in if new.count > Self.longest { note = String(new.prefix(Self.longest)) } }
        }
        Panel {
            Group {
                if let card {
                    Image(uiImage: card.image).resizable().scaledToFit()
                        .clipShape(.rect(cornerRadius: 14, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.primary.opacity(0.1), lineWidth: 1))
                        .accessibilityLabel("\(card.slice.title). \(card.slice.text)")
                        .accessibilityIdentifier("card")
                } else {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 280)
                }
            }
            .task(id: Drawn(slice: slice, scheme: scheme)) { await draw(slice) }
            Menus {
                if let card {
                    let image = Image(uiImage: card.image)
                    ShareLink(item: image, message: Text(card.slice.title), preview: SharePreview(card.slice.title, image: image)) { Text("Share Picture") }.contentAction()
                }
                if let link = slice.link.flatMap({ URL(string: $0) }) {
                    ShareLink(item: link, message: Text(slice.title)) { Text("Share Link") }.contentAction()
                }
            }
            Text(slice.link == nil ? "Too big a trade for a link" : "The link opens this trade in the builder on the web").detailed()
        }
    }

    private func options(_ slice: ShareTradeSlice) -> [OptionMenu<Reader>.Option] {
        slice.partners.map { .init(.team($0.id), "For \($0.name)", detail: "Only what helps them") } + [.init(.league, "For the league", detail: "What it does for every team")]
    }

    // ---------- The picture ----------

    private struct Drawn: Equatable {
        let slice: ShareTradeSlice
        let scheme: ColorScheme
    }

    private func draw(_ slice: ShareTradeSlice) async {
        await PicturesAhead.read(slice.sides.flatMap { side in [side.avatar.flatMap { URL(string: $0) }] + side.players.map(\.player.picture) }.compactMap { $0 })
        if Task.isCancelled { return }
        // The same picture whoever sends it: at the usual type size, three times over for a sharp one.
        let renderer = ImageRenderer(content: TradeCardView(slice: slice).accent(.violet).environment(\.colorScheme, scheme).environment(\.dynamicTypeSize, .large))
        renderer.scale = 3
        renderer.isOpaque = true
        if let image = renderer.uiImage { card = Card(image: image, slice: slice) }
    }
}

/// The picture of a trade, for a chat.
private struct TradeCardView: View {
    let slice: ShareTradeSlice

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("\(slice.league) · Week \(slice.week)").detailed()
                Text(slice.to.map { "Trade Idea for \($0.name)" } ?? "Trade").textRole(.trayTitle).fixedSize(horizontal: false, vertical: true)
                if let from = slice.from { Text("From \(from)").detailed() }
            }
            if let note = slice.note { Text("“\(note)”").textRole(.rowName).fixedSize(horizontal: false, vertical: true) }
            ForEach(Array(slice.sides.enumerated()), id: \.offset) { side($0.element) }
            if !slice.stats.isEmpty {
                StatGrid(slice.stats.map { StatItem($0.label, $0.value, unit: $0.unit, note: $0.sub.map { .plain($0) }, tone: $0.tone.drawn) })
            }
            let weeks = slice.weeks.compactMap { week in week.delta.n.map { WeekValue(week: week.week, value: $0) } }
            if weeks.count > 1 {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Lineup by Week").detailed()
                    WeekBars("Lineup by week", weeks, signed: true)
                }
                .tiled()
            }
            Text("ff.sujeff.com").detailed()
        }
        .padding(18)
        .frame(width: 390, alignment: .leading)
        .background(Color.panel)
    }

    private func side(_ side: ShareTradeSlice.Side) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                if let avatar = side.avatar.flatMap({ URL(string: $0) }) { Avatar(avatar, name: side.head, size: 24) }
                Text(side.head).textRole(.sectionHeader).toned(side.focus ? .accent : .neutral)
            }
            ForEach(side.players, id: \.player.id) { one in
                HStack(spacing: 10) {
                    Face(player: one.player)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(one.player.name).textRole(.rowName)
                        HStack(spacing: 6) {
                            PosTag(one.player.pos)
                            Text([one.player.nfl, one.from.map { "from \($0)" }].compactMap { $0 }.joined(separator: " · ")).detailed()
                            if let tag = one.tag { Tag(tag, tone: .pos) }
                        }
                    }
                    Spacer(minLength: 0)
                    if !one.perWeek.isNone {
                        VStack(alignment: .trailing, spacing: 0) {
                            Text(one.perWeek.text).textRole(.rowFigure)
                            Text("pts/wk").detailed()
                        }
                    }
                }
            }
            if side.faab > 0 { Text("$\(side.faab) FAAB").textRole(.rowName) }
            if side.players.isEmpty, side.faab == 0 { Text("Nothing back").detailed() }
        }
        .tiled()
    }
}
