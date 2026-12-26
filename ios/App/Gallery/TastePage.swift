import Design
import SwiftUI

/// The choices left to taste, for one look on a real phone: how round Allo is, and the hero score's face.
struct TastePage: View {
    var body: some View {
        Panel("The score, in Allo or in mono", footnote: "The app uses Allo.") {
            Text("Allo").textRole(.rowDetail)
            Text("104.2").textRole(.heroScore).accessibilityLabel("Score 104.2 in Allo")
            Text("Maple Mono").textRole(.rowDetail)
            Text("104.2").font(.custom(FontFace.mono.postScriptName(.semibold), size: 44, relativeTo: .largeTitle))
                .accessibilityLabel("Score 104.2 in Maple Mono")
        }
        Panel("How round", footnote: "The app uses 50.") {
            sample("0", score: "AlloDisplayRound0-SemiBold", words: "AlloTextRound0-Regular")
            sample("50", score: FontFace.display.postScriptName(.semibold), words: FontFace.text.postScriptName(.regular))
            sample("100", score: "AlloDisplayRound100-SemiBold", words: "AlloTextRound100-Regular")
        }
    }

    private func sample(_ roundness: String, score: String, words: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Roundness \(roundness)").textRole(.rowDetail).foregroundStyle(Color.ink(.detail))
            Text("88.1 to 97.4").font(.custom(score, size: 34, relativeTo: .largeTitle))
            Text("Start Rowan over Corin this week").font(.custom(words, size: 17, relativeTo: .body))
        }
        .padding(.vertical, 6)
    }
}
