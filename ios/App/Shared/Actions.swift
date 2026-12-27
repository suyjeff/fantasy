import Design
import SwiftUI

/// What can be done with the thing a screen is about: equal boxes in a row, an icon over a word.
struct ActionRow<Content: View>: View {
    @ViewBuilder let content: Content
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
        layout { content }.buttonStyle(ActionStyle()).labelStyle(OverStyle(across: size.isAccessibilitySize))
    }
}

private struct OverStyle: LabelStyle {
    let across: Bool

    func makeBody(configuration: Configuration) -> some View {
        let layout = across ? AnyLayout(HStackLayout(spacing: 10)) : AnyLayout(VStackLayout(spacing: 4))
        layout {
            configuration.icon.accessibilityHidden(true)
            configuration.title.textRole(.chip).multilineTextAlignment(.center)
        }
    }
}

private struct ActionStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Box(configuration: configuration) }

    private struct Box: View {
        let configuration: ButtonStyleConfiguration
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .foregroundStyle(isEnabled ? Color.primary : Color.ink(.detail))
                .padding(.horizontal, 6)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, minHeight: 64)
                .background(Color.fill, in: .rect(cornerRadius: 18, style: .continuous))
                .contentShape(Rectangle())
                .scaleEffect(configuration.isPressed ? 0.96 : 1)
                .animation(configuration.isPressed ? nil : .easeOut(duration: 0.2), value: configuration.isPressed)
        }
    }
}

/// A small x that takes something out. What a finger can hit is larger than what is drawn.
struct Cross: View {
    var body: some View {
        IconImage(.close, size: 13)
            .foregroundStyle(Color.ink(.detail))
            .frame(width: 26, height: 26)
            .background(Color.fill, in: .circle)
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
}

/// A trade's letter, wherever it is compared.
struct LetterBadge: View {
    let letter: String

    var body: some View {
        Text(letter)
            .textRole(.rowFigure)
            .foregroundStyle(Color.ink(.onAccent))
            .frame(width: 28, height: 28)
            .background(Color.ink(Accent.violet.ink), in: .circle)
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
}
