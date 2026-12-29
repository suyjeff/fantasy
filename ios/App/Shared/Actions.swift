import Design
import SwiftUI

/// What can be done with the thing a sheet is about, side by side: the first is the one it is for.
struct ActionRow<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        Beside(spacing: 8) { content }.padding(.horizontal, Card.margin).padding(.bottom, Card.gap)
    }
}

/// A small x that takes something out. What a finger can hit is larger than what is drawn.
struct Cross: View {
    var body: some View {
        IconImage(.close, size: 13)
            .foregroundStyle(Ink.detail)
            .frame(width: 26, height: 26)
            .background(Ink.words.opacity(0.09), in: .circle)
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
}

/// A trade's letter, wherever it is compared. The best one's is filled.
struct LetterBadge: View {
    let letter: String
    var best = false
    @Environment(\.ground) private var ground

    var body: some View {
        // On a hero the fill would be the ground's own.
        let isFilled = best && ground != .hero
        Text(letter)
            .lettering(14)
            .foregroundStyle(isFilled ? Ink.onHero : Ink.words)
            .frame(width: 26, height: 26)
            .background(isFilled ? AnyShapeStyle(Ink.hero) : ground == .hero ? AnyShapeStyle(Ink.heroBox) : AnyShapeStyle(Ink.words.opacity(0.1)), in: .circle)
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .said(letter)
    }
}
