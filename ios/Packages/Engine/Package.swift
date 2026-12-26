// swift-tools-version: 6.2
import PackageDescription

// Kernel plays the seasons and Slices is what the screens are told, both in plain Swift that also builds and tests on Linux.

let package = Package(
  name: "Engine",
  platforms: [.iOS("27.0"), .macOS("26.0")],
  products: [
    .library(name: "Kernel", targets: ["Kernel"]),
    .library(name: "Slices", targets: ["Slices"]),
  ],
  targets: [
    .target(name: "Kernel"),
    .target(name: "Slices"),
    // ios/Fixtures, and what comparing JSON takes, for the tests of both.
    .target(name: "Golden", path: "Tests/Golden"),
    .testTarget(name: "KernelTests", dependencies: ["Kernel"], resources: [.copy("Fixtures")]),
    .testTarget(name: "SlicesTests", dependencies: ["Slices", "Golden"]),
  ],
  swiftLanguageModes: [.v6]
)
