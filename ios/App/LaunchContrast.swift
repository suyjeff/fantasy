import SwiftUI
import UIKit

extension View {
    /// `-contrast high` opens the app as Increase Contrast would, for its own colours and the system's. A test can't turn the
    /// setting on, and SwiftUI only lets an app read it, so this sets the trait on the window that both follow.
    func launchContrast() -> some View {
        background {
            if UserDefaults.standard.string(forKey: "contrast") == "high" {
                HighContrastWindow().accessibilityHidden(true)
            }
        }
    }
}

private struct HighContrastWindow: UIViewRepresentable {
    func makeUIView(context: Context) -> Probe { Probe() }
    func updateUIView(_ view: Probe, context: Context) {}

    final class Probe: UIView {
        override func didMoveToWindow() {
            super.didMoveToWindow()
            window?.traitOverrides.accessibilityContrast = .high
        }
    }
}
