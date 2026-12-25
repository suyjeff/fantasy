// swift-tools-version: 6.2
import PackageDescription

// Kernel plays the seasons, in plain Swift that also builds and tests on Linux.
let package = Package(
  name: "Engine",
  platforms: [.iOS("27.0"), .macOS("26.0")],
  products: [.library(name: "Kernel", targets: ["Kernel"])],
  targets: [
    .target(name: "Kernel"),
    .testTarget(name: "KernelTests", dependencies: ["Kernel"], resources: [.copy("Fixtures")]),
  ],
  swiftLanguageModes: [.v6]
)
