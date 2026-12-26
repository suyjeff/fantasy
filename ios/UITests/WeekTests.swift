import XCTest

/// Week and its trays on the test leagues, against what the engine said for them (ios/Fixtures).
final class WeekTests: XCTestCase {
    // ---------- Every figure ----------

    // Launching costs the most, so live13 is checked where its trays are, and wk5 where the states are.
    @MainActor func testThursday() throws { try check(open("wk13"), "wk13") }
    @MainActor func testSuperflex() throws { try check(open("superflex9"), "superflex9") }
    @MainActor func testPlayoffs() throws { try check(open("playoffs15"), "playoffs15") }
    @MainActor func testNoProjections() throws { try check(open("results13"), "results13") }
    @MainActor func testPreseason() throws { try check(open("preseason"), "preseason") }

    @MainActor
    private func check(_ app: XCUIApplication, _ league: String) throws {
        continueAfterFailure = true
        keep(app.screenshot(), as: "week-\(league)-light")
        let seen = Seen.all(try app.snapshot())
        let week = try Fixture.read(league, "week")

        for (what, figures) in Self.figures(week) {
            XCTAssertTrue(
                seen.contains { element in figures.allSatisfy { element.label.contains(said($0)) } }, "\(league): \(what) doesn't say \(figures)")
        }

        // The live score over the tab bar, while there is one.
        let accessory = seen.first { $0.id == "live-accessory" }
        XCTAssertEqual(accessory != nil, week.phase.string == "live" && week.matchup.exists, "\(league): the live score")
        if let accessory {
            for side in [week.matchup.a, week.matchup.b] {
                XCTAssertTrue(accessory.label.contains(said(side.score.value.figure ?? "none")), "\(league): the live score says \(accessory.label)")
            }
        }

        // The first look: both scores, the odds, who is left and the next decision, above the tab bar.
        if week.matchup.exists {
            let bottom = try XCTUnwrap(Self.bars(seen))
            let matchup = try XCTUnwrap(seen.first { $0.id == "open \(Self.path(week.matchup))" }, "\(league) has no matchup")
            XCTAssertLessThanOrEqual(matchup.frame.maxY, bottom, "\(league): the matchup is under the tab bar")
            if let decision = week.moves.items.first(where: { !["news", "role"].contains($0.kind.string) }) {
                let words = said(Self.words(decision))
                let shown = try XCTUnwrap(seen.first { $0.label.contains(words) }, "\(league) has no decision")
                XCTAssertLessThanOrEqual(shown.frame.maxY, bottom, "\(league): the next decision is under the tab bar")
            }
        }
    }

    /// The top of the tab bar, or of the live score over it.
    private static func bars(_ seen: [Seen]) -> CGFloat? {
        (seen.first { $0.id == "live-accessory" } ?? seen.first { $0.type == .tabBar })?.frame.minY
    }

    /// Everything Week shows of a slice, a row at a time: each row is one element that says all of it.
    private static func figures(_ week: Fixture) -> [(String, [String])] {
        var out: [(String, [String])] = []
        func row(_ what: String, _ figures: [String?]) { out.append((what, figures.compactMap { $0 }.filter { !$0.isEmpty })) }
        func sides(_ row: Fixture) -> [String?] {
            [row.a, row.b].flatMap { side in
                [side.team.name.string, side.record.string, side.score.value.figure, side.win.figure, ["live", "banked"].contains(side.score.kind.string) ? side.expect.figure : nil]
            }
        }
        if week.matchup.exists {
            let left = [week.matchup.a, week.matchup.b].map { side in side.left.string == "0" ? nil : "\(side.left.string) left" }
            row("matchup", sides(week.matchup) + left + [week.decidedBy.string])
        }
        for other in week.others.items { row("other matchup", sides(other)) }
        for move in week.moves.items { row("move", [words(move), move.worth.figure]) }
        for injury in week.injuries.items { row("injury", [injury.player.name.string, injury.status.string, injury.play.figure]) }
        for playing in week.playing.items where playing.side.string == "mine" {
            let live = playing.score.kind.string == "live"
            row("player", [playing.player.name.string, playing.score.value.figure, live ? playing.expect.figure : nil, live ? playing.clock.string : nil, playing.line.string])
        }
        for game in week.games.items {
            let scores = game.awayScore.exists ? ["\(game.away.string) \(game.awayScore.string)", "\(game.home.string) \(game.homeScore.string)"] : [game.away.string, game.home.string]
            row("NFL game", scores + (game.mine.items + game.theirs.items).map(\.short.string) + [game.state.string == "final" ? nil : game.swing.figure])
        }
        for stake in [week.stakes.win, week.stakes.loss, week.stakes.now] { if let figure = stake.figure { row("stakes", [figure]) } }
        if week.phase.string == "reveal", week.last.exists { row("last result", [week.last.mine.figure, week.last.theirs.figure, week.last.opponent.name.string]) }
        if week.phase.string == "offseason", week.next.exists { row("next", [week.next.opponent.name.string, week.next.win.figure]) }
        if let title = week.playoffs.title.figure { row("playoffs", [title]) }
        for warning in week.warnings.items { row("warning", [warning.string]) }
        return out
    }
    private static func words(_ move: Fixture) -> String { move.parts.items.map(\.text.string).joined() }
    private static func path(_ matchup: Fixture) -> String { "matchup/\(matchup.a.team.id.string)/\(matchup.b.team.id.string)" }

    // ---------- Trays ----------

    /// Twenty taps on whatever is there, some of them back. After each, the leading control and what the engine answered
    /// both have to be where the taps led.
    @MainActor func testTwentyTaps() throws {
        continueAfterFailure = false
        let app = try open("live13")
        var dice = Dice(seed: 13)
        var trail: [String] = []
        var visited: Set<String> = []
        for tap in 1...20 {
            let screen = try app.snapshot()
            let choices = Self.openable(screen, tray: !trail.isEmpty).filter { $0.id != "open \(trail.last ?? "")" }
            if !trail.isEmpty, choices.isEmpty || dice.next(4) == 0 {
                app.buttons["route \(trail.removeLast())"].tap()
            } else {
                let choice = choices[dice.next(choices.count)]
                trail.append(String(choice.id.dropFirst("open ".count)))
                // Where it is, since the same player can be on a page twice.
                app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: choice.frame.midX, dy: choice.frame.midY)).tap()
            }
            if let route = trail.last {
                XCTAssertTrue(app.buttons["route \(route)"].waitForExistence(timeout: 10), "tap \(tap): the route isn't \(route), after \(trail)")
                XCTAssertTrue(app.staticTexts["shows \(route)"].waitForExistence(timeout: 10), "tap \(tap): the screen isn't \(route)")
                visited.insert(route.components(separatedBy: "/")[0])
            } else {
                let routes = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'route '"))
                XCTAssertTrue(routes.firstMatch.waitForNonExistence(timeout: 10), "tap \(tap): a tray is still open")
            }
            // The sheet has to have stopped where the next snapshot says it is.
            Thread.sleep(forTimeInterval: 0.6)
        }
        XCTAssertGreaterThan(visited.count, 1, "Only \(visited) was opened")
    }

    /// Rows on screen that open something, clear of the bars.
    @MainActor
    private static func openable(_ screen: any XCUIElementSnapshot, tray: Bool) -> [Seen] {
        func holds(_ node: any XCUIElementSnapshot, _ found: (any XCUIElementSnapshot) -> Bool) -> Bool { found(node) || node.children.contains { holds($0, found) } }
        var root = screen
        if tray {
            // The sheet: the first thing down that has its control and not the tab bar.
            while holds(root, { $0.elementType == .tabBar }), let next = root.children.first(where: { holds($0) { $0.identifier.hasPrefix("route ") } }) { root = next }
        }
        let all = Seen.all(root)
        let top = tray ? all.first { $0.id.hasPrefix("route ") }?.frame.maxY ?? 0 : screen.frame.minY + 120
        let bottom = tray ? screen.frame.maxY - 50 : (bars(all) ?? screen.frame.maxY) - 10
        return all.filter { $0.id.hasPrefix("open ") && $0.frame.midY > top + 15 && $0.frame.midY < bottom }
    }

    @MainActor func testLiveLight() throws { try trays("light") }
    @MainActor func testLiveDark() throws { try trays("dark") }

    /// One of each: from Week to the matchup, a player in it, his team, then a game.
    @MainActor
    private func trays(_ appearance: String) throws {
        continueAfterFailure = true
        let audits = appearance == "light"
        let app = try open("live13", "-appearance", appearance)
        if audits { try check(app, "live13") }
        let week = try Fixture.read("live13", "week")
        if appearance == "dark" { keep(app.screenshot(), as: "week-live13-dark") }
        func look(_ name: String, _ route: String) throws {
            XCTAssertTrue(app.staticTexts["shows \(route)"].waitForExistence(timeout: 10), "\(name) didn't open")
            Thread.sleep(forTimeInterval: 1)
            keep(app.screenshot(), as: "\(name)-\(appearance)")
            if audits { try auditTray(app, route, "\(name)-\(appearance)") }
        }
        let matchup = Self.path(week.matchup)
        app.buttons["open \(matchup)"].firstMatch.tap()
        try look("matchup", matchup)
        let player = try Fixture.read("live13", "matchup").pairs.items[0].a.player.id.string
        app.buttons["open player/\(player)"].firstMatch.tap()
        try look("player", "player/\(player)")
        let team = week.matchup.a.team.id.string
        app.buttons["open team/\(team)"].firstMatch.tap()
        try look("team", "team/\(team)")
        for route in ["team/\(team)", "player/\(player)", matchup] { app.buttons["route \(route)"].tap() }
        let game = week.games.items[0].key.string
        app.buttons["open game/\(game)"].firstMatch.tap()
        try look("game", "game/\(game)")
    }

    /// A read set with the slider says what the web app's code said of the same one (the player fixtures' own), and is there
    /// again when the tray is.
    @MainActor func testYourRead() throws {
        continueAfterFailure = false
        let app = try open("wk13")
        let his = try XCTUnwrap(try Fixture.all("wk13", "player").first { $0.yours.pct.string == "-0.25" })
        let player = "player/\(his.player.id.string)"
        app.buttons["open \(Self.path(try Fixture.read("wk13", "week").matchup))"].firstMatch.tap()
        let row = app.buttons["open \(player)"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        app.swipeUp()
        row.tap()

        let (model, mine) = (app.descendants(matching: .any)["model"], app.descendants(matching: .any)["yours"])
        XCTAssertTrue(model.waitForExistence(timeout: 10), "It has no figure of the model's")
        XCTAssertFalse(mine.exists, "There is a read before one is set")
        // The tool aims a little off now and then, as a finger does.
        let slider = app.sliders["your-read"]
        let read = "minus 25 percent"
        for _ in 0..<4 where !said(slider.value as? String ?? "").contains(read) {
            slider.adjust(toNormalizedSliderPosition: 1.0 / 6)
            Thread.sleep(forTimeInterval: 1)
        }
        XCTAssertTrue(said(slider.value as? String ?? "").contains(read), "The slider says \(slider.value ?? "nothing")")
        XCTAssertTrue(mine.waitForExistence(timeout: 10), "No read was set")
        let figure = expectation(for: NSPredicate(format: "label CONTAINS %@", his.yours.proj.text.string), evaluatedWith: mine)
        XCTAssertEqual(XCTWaiter.wait(for: [figure], timeout: 10), .completed, "Yours says \(mine.label)")
        XCTAssertTrue(model.label.contains(his.proj.ours.text.string), "The model's figure moved: \(model.label)")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "player-read-light")
        try auditTray(app, player, "player-read-light")

        app.buttons["route \(player)"].tap()
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        XCTAssertTrue(mine.waitForExistence(timeout: 10), "The read is gone")
        XCTAssertTrue(mine.label.contains(his.yours.proj.text.string), "It came back as \(mine.label)")
    }

    /// Audits a tray pulled all the way up. Part way up the system draws it a little smaller than it is, which reads as clipped
    /// text, over a page that is dimmed and out of reach, which reads as text nobody can get to.
    @MainActor
    private func auditTray(_ app: XCUIApplication, _ route: String, _ name: String) throws {
        let title = app.staticTexts["shows \(route)"]
        // Whether text grows is the gallery's to audit: that one is slow.
        var types = XCUIAccessibilityAuditType.all.subtracting(.dynamicType)
        let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.05))
        if title.frame.minY > 200 {
            title.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: top)
            Thread.sleep(forTimeInterval: 1)
        }
        // One as tall as what it holds doesn't go up.
        if title.frame.minY > 200 { types.subtract([.textClipped, .elementDetection]) } else { keep(app.screenshot(), as: "\(name)-full") }
        try auditScreen(app, types, name)
    }

    // ---------- The largest type, and what goes wrong ----------

    @MainActor func testLargest() throws {
        continueAfterFailure = true
        let app = try open("live13", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
        keep(app.screenshot(), as: "week-live13-largest")
        // As for the gallery at this size.
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting([.dynamicType, .elementDetection]), "week-live13-largest")
        app.swipeUp()
        keep(app.screenshot(), as: "week-live13-largest-2")
    }

    @MainActor func testStates() throws {
        continueAfterFailure = true
        // Its visit is what the saved one opens on.
        let first = try open("wk5")
        try check(first, "wk5")
        try auditScreen(first, .all, "week-wk5-light")
        for (state, words) in [("saved", "From 3h ago, updating"), ("loading", "Reading rosters"), ("failed", "Couldn't Open Your League"), ("trouble", "Sleeper didn't answer.")] {
            let app = XCUIApplication()
            app.launchArguments = ["-fixture", "wk5", "-state", state, "-appearance", "light"]
            app.launch()
            let shown = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
            XCTAssertTrue(shown.waitForExistence(timeout: 60), "\(state) doesn't say \(words)")
            keep(app.screenshot(), as: "week-\(state)")
        }
        let app = XCUIApplication()
        app.launchArguments = ["-username", "", "-leagueId", "", "-appearance", "light"]
        app.launch()
        XCTAssertTrue(app.textFields["Sleeper username"].waitForExistence(timeout: 20), "It doesn't ask for a league")
        keep(app.screenshot(), as: "choose-league")
    }

    // ---------- Opening ----------

    /// Opens a test league and waits until it is as the fixtures have it: read, built, played out and read again.
    @MainActor
    private func open(_ league: String, _ arguments: String...) throws -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-fixture", league] + (arguments.contains("-appearance") ? [] : ["-appearance", "light"]) + arguments
        app.launch()
        let ready = NSPredicate(format: "label BEGINSWITH 'Updated' OR label BEGINSWITH 'Scores'")
        let line = app.staticTexts.matching(identifier: "freshness").matching(ready).firstMatch
        XCTAssertTrue(line.waitForExistence(timeout: 90), "\(league) didn't open")
        return app
    }
}

/// The same throws every time.
private struct Dice {
    private var state: UInt64
    init(seed: UInt64) { state = seed }

    mutating func next(_ sides: Int) -> Int {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return Int((z ^ (z >> 31)) % UInt64(sides))
    }
}
