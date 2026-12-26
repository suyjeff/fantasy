// swift-tools-version: 6.2
import PackageDescription

// Client is the app's one way to the network and its files, in plain Swift that also builds and tests on Linux. A target
// called Data would hide Foundation's.
let package = Package(
  name: "Data",
  platforms: [.iOS("27.0"), .macOS("26.0")],
  products: [.library(name: "Client", targets: ["Client"])],
  dependencies: [.package(path: "../Engine")],
  targets: [
    .target(name: "Client", dependencies: [.product(name: "Engine", package: "Engine")]),
    .testTarget(name: "ClientTests", dependencies: ["Client", .product(name: "Golden", package: "Engine")]),
  ],
  swiftLanguageModes: [.v6]
)
