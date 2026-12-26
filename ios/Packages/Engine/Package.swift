// swift-tools-version: 6.2
import PackageDescription

// Kernel plays the seasons and Slices is what the screens are told, both in plain Swift that also builds and tests on Linux.
// Engine runs engine.js over them in JavaScriptCore, which only Apple's platforms have.
#if os(Linux)
let hosted: [Target] = []
#else
let hosted: [Target] = [
  .target(
    name: "Engine", dependencies: ["Kernel", "Slices"],
    resources: [.copy("Resources/engine.js"), .copy("Bridge/bridge.js")]),
  .testTarget(name: "EngineTests", dependencies: ["Engine", "Golden"], resources: [.copy("Recordings")]),
]
#endif

let package = Package(
  name: "Engine",
  platforms: [.iOS("27.0"), .macOS("26.0")],
  products: [
    .library(name: "Kernel", targets: ["Kernel"]),
    .library(name: "Slices", targets: ["Slices"]),
  ] + (hosted.isEmpty ? [] : [.library(name: "Engine", targets: ["Engine", "Slices"])]),
  targets: hosted + [
    .target(name: "Kernel"),
    .target(name: "Slices"),
    // ios/Fixtures, and what comparing JSON takes, for the tests of both.
    .target(name: "Golden", path: "Tests/Golden"),
    .testTarget(name: "KernelTests", dependencies: ["Kernel"], resources: [.copy("Fixtures")]),
    .testTarget(name: "SlicesTests", dependencies: ["Slices", "Golden"]),
  ],
  swiftLanguageModes: [.v6]
)
