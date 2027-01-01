import Design
import SwiftUI

/// The app's icons as they are on the home screen, the one in use ringed. iOS says itself that it has changed.
struct IconPicker: View {
    private struct Choice: Identifiable {
        /// None for the one the app comes with.
        let id: String?
        let name: String
        let picture: String
    }
    private static let choices = [
        Choice(id: nil, name: "Purple", picture: "AppIconPicture"), Choice(id: "AppIconGreen", name: "Green", picture: "AppIconGreenPicture"),
    ]
    @State private var chosen = UIApplication.shared.alternateIconName

    var body: some View {
        Panel("App Icon") { Text(Self.choices.first { $0.id == chosen }?.name ?? "") } content: {
            HStack(spacing: 12) {
                ForEach(Self.choices) { choice in
                    let isOn = choice.id == chosen
                    Button { choose(choice.id) } label: {
                        Image(choice.picture).resizable().frame(width: 64, height: 64)
                            .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                            .padding(5)
                            .overlay { if isOn { RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Ink.words, lineWidth: 2.5) } }
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.tile)
                    .accessibilityLabel(choice.name)
                    .accessibilityAddTraits(isOn ? .isSelected : [])
                    .accessibilityIdentifier("icon \(choice.name)")
                }
            }
            // The first picture starts where the title does.
            .padding(.leading, -5)
            .feels(.tick, chosen)
        }
    }

    private func choose(_ id: String?) {
        guard id != chosen else { return }
        chosen = id
        Task {
            try? await UIApplication.shared.setAlternateIconName(id)
            // As it is, should iOS have refused.
            chosen = UIApplication.shared.alternateIconName
        }
    }
}
