// swift-tools-version: 6.2
import PackageDescription

// DesignCore is everything about the design that isn't drawing: names, words, tones and layout arithmetic, in plain Swift
// that also builds and tests on Linux. Design is the SwiftUI over it, which only builds for the iPhone.
#if os(Linux)
let drawn: [Target] = []
#else
let drawn: [Target] = [.target(name: "Design", dependencies: ["DesignCore"], resources: [.process("Resources")])]
#endif

let package = Package(
  name: "Design",
  platforms: [.iOS("27.0")],
  products: [.library(name: "Design", targets: drawn.isEmpty ? ["DesignCore"] : ["Design"])],
  targets: drawn + [
    .target(name: "DesignCore"),
    .testTarget(name: "DesignCoreTests", dependencies: ["DesignCore"]),
  ],
  swiftLanguageModes: [.v6]
)
