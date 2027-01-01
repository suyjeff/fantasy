// swift-tools-version: 6.2
import PackageDescription

// Kernel plays the seasons and Slices is what the screens are told, both in plain Swift that also builds and tests on Linux.
// Engine runs engine.js over them in JavaScriptCore, which only Apple's platforms have: on Linux it is only what the engine
// asks of its host, for Packages/Data to build against.
let package = Package(
  name: "Engine",
  platforms: [.iOS("27.0"), .macOS("26.0")],
  products: [
    .library(name: "Kernel", targets: ["Kernel"]),
    .library(name: "Slices", targets: ["Slices"]),
    .library(name: "Engine", targets: ["Engine", "Slices"]),
    .library(name: "Golden", targets: ["Golden"]),
  ],
  targets: [
    .target(name: "Kernel"),
    // Made small in a release: it is the largest module, and decodes no slower for it.
    .target(name: "Slices", swiftSettings: [.unsafeFlags(["-Osize"], .when(configuration: .release))]),
    .target(
      name: "Engine", dependencies: ["Kernel", "Slices"],
      resources: [.copy("Resources/engine.js"), .copy("Bridge/bridge.js")]),
    // ios/Fixtures, the replies the leagues in them were loaded from, and what comparing JSON takes: for tests, here and in
    // Packages/Data.
    .target(name: "Golden", dependencies: ["Engine", "Slices"], path: "Tests/Golden", exclude: ["Recordings"]),
    .testTarget(name: "EngineTests", dependencies: ["Engine", "Golden"]),
    .testTarget(name: "KernelTests", dependencies: ["Kernel"], resources: [.copy("Fixtures")]),
    .testTarget(name: "SlicesTests", dependencies: ["Slices", "Golden"]),
  ],
  swiftLanguageModes: [.v6]
)
