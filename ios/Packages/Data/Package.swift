// swift-tools-version: 6.2
import PackageDescription

/// Made small in a release: words and decoding, which are no slower for it.
let small: [SwiftSetting] = [.unsafeFlags(["-Osize"], .when(configuration: .release))]

// Client is the app's one way to the network and its files, in plain Swift that also builds and tests on Linux. A target
// called Data would hide Foundation's. LeagueModel is the league as screens watch it, over the engine and the client: the engine
// itself runs only where there is JavaScriptCore, so on Linux its tests have a stand-in. Screens is what screens decide that
// isn't drawing: where a tap leads, what goes first in which part of the week, what a header says. Glances is what the
// widgets show, apart so that they carry none of the rest. TestLeagues opens the
// golden leagues in a Debug or Timings build of the app.
let package = Package(
  name: "Data",
  platforms: [.iOS("27.0"), .macOS("26.0")],
  products: [
    .library(name: "Client", targets: ["Client"]),
    .library(name: "Glances", targets: ["Glances"]),
    .library(name: "LeagueModel", targets: ["LeagueModel"]),
    .library(name: "Screens", targets: ["Screens"]),
    .library(name: "TestLeagues", targets: ["TestLeagues"]),
  ],
  dependencies: [.package(path: "../Engine")],
  targets: [
    .target(name: "Client", dependencies: [.product(name: "Engine", package: "Engine")], swiftSettings: small),
    .testTarget(name: "ClientTests", dependencies: ["Client", .product(name: "Golden", package: "Engine")]),
    .target(name: "LeagueModel", dependencies: ["Client", .product(name: "Engine", package: "Engine")], swiftSettings: small),
    .testTarget(name: "LeagueModelTests", dependencies: ["LeagueModel", .product(name: "Golden", package: "Engine")]),
    .target(name: "Glances"),
    .testTarget(name: "GlancesTests", dependencies: ["Glances", "Screens", .product(name: "Golden", package: "Engine"), .product(name: "Slices", package: "Engine")]),
    .target(name: "Screens", dependencies: ["Glances", "LeagueModel", .product(name: "Engine", package: "Engine")], swiftSettings: small),
    .testTarget(name: "ScreensTests", dependencies: ["Screens", .product(name: "Golden", package: "Engine")]),
    .target(
      name: "TestLeagues",
      dependencies: ["LeagueModel", "Screens", .product(name: "Engine", package: "Engine"), .product(name: "Golden", package: "Engine")],
      // `mach_task_self_`, which asking for memory takes, is a C global that Swift 6 won't read.
      swiftSettings: [.swiftLanguageMode(.v5)]),
  ],
  swiftLanguageModes: [.v6]
)
