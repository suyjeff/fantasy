// swift-tools-version: 6.2
import PackageDescription

// Client is the app's one way to the network and its files, in plain Swift that also builds and tests on Linux. A target
// called Data would hide Foundation's. LeagueModel is the league as screens watch it, over the engine and the client: the engine
// itself runs only where there is JavaScriptCore, so on Linux its tests have a stand-in.
let package = Package(
  name: "Data",
  platforms: [.iOS("27.0"), .macOS("26.0")],
  products: [
    .library(name: "Client", targets: ["Client"]),
    .library(name: "LeagueModel", targets: ["LeagueModel"]),
  ],
  dependencies: [.package(path: "../Engine")],
  targets: [
    .target(name: "Client", dependencies: [.product(name: "Engine", package: "Engine")]),
    .testTarget(name: "ClientTests", dependencies: ["Client", .product(name: "Golden", package: "Engine")]),
    .target(name: "LeagueModel", dependencies: ["Client", .product(name: "Engine", package: "Engine")]),
    .testTarget(name: "LeagueModelTests", dependencies: ["LeagueModel", .product(name: "Golden", package: "Engine")]),
  ],
  swiftLanguageModes: [.v6]
)
