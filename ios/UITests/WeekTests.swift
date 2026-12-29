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
        let seen = try look(app)
        let week = try Fixture.read(league, "week")

        for (what, figures) in Self.figures(week) {
            XCTAssertTrue(
                seen.contains { element in figures.allSatisfy { element.label.contains(said($0)) } }, "\(league): \(what) doesn't say \(figures)")
        }

        // The live score would say the same as the matchup, while that is in sight.
        XCTAssertNil(seen.first { $0.id == "live-accessory" }, "\(league): the live score is there twice")

        // The first look: both scores, the odds, who is left and the next decision, above the tab bar.
        if week.matchup.exists {
            let bottom = try XCTUnwrap(Self.bars(seen))
            let matchup = try XCTUnwrap(seen.first { $0.id == "open \(Self.path(week.matchup))" }, "\(league) has no matchup")
            XCTAssertLessThanOrEqual(matchup.frame.maxY, bottom, "\(league): the matchup is under the tab bar")
            if let decision = week.moves.items.first(where: { !["news", "role"].contains($0.kind.string) }) {
                let words = said(decision.brief.string)
                let shown = try XCTUnwrap(seen.first { $0.label.contains(words) }, "\(league) has no decision")
                XCTAssertLessThanOrEqual(shown.frame.maxY, bottom, "\(league): the next decision is under the tab bar")
            }
        }

        // On another tab it is over the tab bar, while there is one.
        app.tabBars.buttons["Team"].firstMatch.tap()
        let accessory = app.buttons["live-accessory"].firstMatch
        XCTAssertEqual(accessory.waitForExistence(timeout: 3), week.phase.string == "live" && week.matchup.exists, "\(league): the live score")
        if accessory.exists {
            for side in [week.matchup.a, week.matchup.b] {
                XCTAssertTrue(said(accessory.label).contains(said(side.score.value.figure ?? "none")), "\(league): the live score says \(accessory.label)")
            }
        }
        app.tabBars.buttons["Week"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["title"].firstMatch.waitForExistence(timeout: 10), "\(league) didn't come back to Week")
        Thread.sleep(forTimeInterval: 1)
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
            let left = [week.matchup.a, week.matchup.b].flatMap { side in
                [side.playing.string == "0" ? nil : "\(side.playing.string) playing", side.left.string == "0" ? nil : "\(side.left.string) to play"]
            }
            row("matchup", sides(week.matchup) + left + [week.decidedBy.string])
        }
        for other in week.others.items { row("other matchup", sides(other)) }
        // The first to make is a sentence over the page, and the rest are rows.
        let first = week.moves.items.first { !["news", "role"].contains($0.kind.string) }?.key.string
        for move in week.moves.items { row("move", (move.key.string == first ? [move.brief.string] : [move.title.string, move.why.string]) + [move.worth.figure]) }
        for injury in week.injuries.items { row("injury", [injury.player.name.string, injury.status.string, injury.play.figure]) }
        for playing in week.playing.items where playing.side.string == "mine" {
            let live = playing.score.kind.string == "live"
            row("player", [playing.player.name.string, playing.score.value.figure, live ? playing.expect.figure : nil, live ? playing.clock.string : nil, playing.line.string])
        }
        // Only those that are on, with somebody of yours or theirs in them.
        for game in week.games.items where week.phase.string == "live" && game.state.string == "live" && (!game.mine.items.isEmpty || !game.theirs.items.isEmpty) {
            let scores = game.awayScore.exists ? ["\(game.away.string) \(game.awayScore.string)", "\(game.home.string) \(game.homeScore.string)"] : [game.away.string, game.home.string]
            row("NFL game", scores + (game.mine.items + game.theirs.items).map(\.short.string) + [game.state.string == "final" ? nil : game.swing.figure?.replacingOccurrences(of: "±", with: "plus or minus ")])
        }
        for stake in [week.stakes.win, week.stakes.loss, week.stakes.now] { if let figure = stake.figure { row("stakes", [figure]) } }
        if week.phase.string == "reveal", week.last.exists { row("last result", [week.last.mine.figure, week.last.theirs.figure, week.last.opponent.name.string]) }
        if ["offseason", "settled"].contains(week.phase.string) { for next in week.next.items { row("next", [next.opponent.name.string, next.win.figure]) } }
        if let title = week.playoffs.title.figure { row("playoffs", [title]) }
        for warning in week.warnings.items { row("warning", [warning.string]) }
        return out
    }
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
        inTray(app, "open player/\(player)").tap()
        try look("player", "player/\(player)")
        // At the end of his page.
        let team = week.matchup.a.team.id.string
        let his = app.buttons["open team/\(team)"].firstMatch
        reach(his, app)
        his.tap()
        try look("team", "team/\(team)")
        for route in ["team/\(team)", "player/\(player)", matchup] { app.buttons["route \(route)"].tap() }
        // The field, and all that is on it, by what it says of each side.
        let field = try Fixture.read("live13", "plays")
        let all = app.buttons["open plays"].firstMatch
        reach(app.staticTexts["field"].firstMatch, app)
        keep(app.screenshot(), as: "week-plays-\(appearance)")
        all.tap()
        XCTAssertTrue(app.staticTexts["shows plays"].waitForExistence(timeout: 10), "plays didn't open")
        for side in [field.mine, field.theirs] {
            XCTAssertTrue(said(app.staticTexts["field"].firstMatch.label).contains(said("\(side.team.name.string): \(side.scores.string) score")), "The field doesn't say \(side.team.name.string)")
        }
        app.buttons["Yours"].firstMatch.tap()
        // The last is the tray's: Week has one too, behind it. A tap up the field picks another play than the newest, whose player
        // then has one row fewer.
        let newest = app.buttons.matching(identifier: "open player/\(field.plays.items[0].who.items[0].player.id.string)"), rows = newest.count
        let fields = app.staticTexts.matching(identifier: "field")
        fields.element(boundBy: max(0, fields.count - 1)).coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.2)).tap()
        Thread.sleep(forTimeInterval: 1)
        XCTAssertEqual(newest.count, rows - 1, "The tap picked no other play")
        keep(app.screenshot(), as: "plays-yours-\(appearance)")
        app.buttons["Both"].firstMatch.tap()
        // Last, since the audit leaves the page where it scrolled it.
        try look("plays", "plays")
        app.swipeUp()
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "plays-\(appearance)-2")
        app.buttons["route plays"].tap()
        // The week's NFL games, those that are over too, and one of them.
        let games = app.buttons["open games"].firstMatch
        reach(games, app)
        keep(app.screenshot(), as: "week-games-\(appearance)")
        games.tap()
        try look("games", "games")
        let game = try XCTUnwrap(week.games.items.first { $0.state.string == "final" }).key.string
        let row = inTray(app, "open game/\(game)")
        reach(row, app)
        row.tap()
        try look("game", "game/\(game)")
    }

    /// Back to a week already played by the menu under the title, once by holding the title and sliding down to it, its matchup, and
    /// to this week again.
    @MainActor func testEarlierWeek() throws {
        continueAfterFailure = true
        let app = try open("wk13")
        let past = try Fixture.read("wk13", "pastWeek"), matchup = "\(Self.path(past.matchup))/12"
        let title = app.staticTexts["title"].firstMatch
        let head = title.frame
        title.tap()
        let week = app.buttons["week 12"].firstMatch
        XCTAssertTrue(week.waitForExistence(timeout: 5), "There are no weeks to pick")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "week-menu-light")
        let row = week.frame, corner = app.coordinate(withNormalizedOffset: .zero)
        corner.withOffset(CGVector(dx: head.midX, dy: head.midY)).tap()
        for _ in 0..<5 where week.exists { Thread.sleep(forTimeInterval: 1) }
        XCTAssertFalse(week.exists, "A tap on the title doesn't close the weeks")
        corner.withOffset(CGVector(dx: head.midX, dy: head.midY))
            .press(forDuration: 0.6, thenDragTo: corner.withOffset(CGVector(dx: row.midX, dy: row.midY)), withVelocity: .slow, thenHoldForDuration: 0.3)
        let mine = app.buttons["open \(matchup)"].firstMatch
        XCTAssertTrue(mine.waitForExistence(timeout: 20), "Week 12 didn't open")
        XCTAssertEqual(title.label, "Week 12")
        for score in [past.mine, past.theirs] { XCTAssertTrue(mine.label.contains(score.string.isEmpty ? score.figure ?? "none" : score.string), "The matchup says \(mine.label)") }
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "week-past-light")
        try auditScreen(app, XCUIAccessibilityAuditType.all.subtracting(.dynamicType), "week-past-light")
        mine.tap()
        XCTAssertTrue(app.staticTexts["shows \(matchup)"].waitForExistence(timeout: 10), "Its matchup didn't open")
        Thread.sleep(forTimeInterval: 1)
        keep(app.screenshot(), as: "week-past-matchup-light")
        app.buttons["route \(matchup)"].tap()
        for _ in 0..<3 where !title.isHittable { Thread.sleep(forTimeInterval: 1) }
        title.tap()
        let now = app.buttons["week now"].firstMatch
        for _ in 0..<3 where !now.isHittable { Thread.sleep(forTimeInterval: 1) }
        now.tap()
        XCTAssertTrue(app.staticTexts["freshness"].firstMatch.waitForExistence(timeout: 10), "This week didn't come back")
        XCTAssertEqual(title.label, "Week 13")
    }

    /// Pulled down and let go, the page waits, is read again and is back where it was.
    @MainActor func testPull() throws {
        continueAfterFailure = true
        for (art, appearance) in [("field", "light"), ("ball", "light"), ("post", "dark")] {
            let app = try open("live13", "-appearance", appearance, "-pull", art)
            let matchup = app.buttons["open \(Self.path(try Fixture.read("live13", "week").matchup))"].firstMatch
            let top = matchup.frame.minY
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)), to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.75))
            from.press(forDuration: 0.05, thenDragTo: to, withVelocity: .default, thenHoldForDuration: 0.2)
            // What a person sees as it is read, a few moments of it.
            let seen = (0..<6).map { _ in app.screenshot() }
            for (n, picture) in seen.enumerated() { keep(picture, as: "week-pulled-\(art)-\(n + 1)") }
            // Something is drawn where the page has gone down from: under its top, in the middle.
            let gap = CGRect(x: app.frame.midX - 40, y: top + 10, width: 80, height: 50)
            XCTAssertGreaterThan(try XCTUnwrap(seen[0].image.cgImage).spread(in: gap, of: app.frame.width), 8, "The \(art) isn't there while the page waits")
            Thread.sleep(forTimeInterval: 3)
            XCTAssertEqual(matchup.frame.minY, top, accuracy: 1, "The page isn't back at its top")
            XCTAssertTrue(app.staticTexts["freshness"].firstMatch.exists, "Week is gone")
        }
    }

    /// All of Week, a part at a time, to be put together and looked at.
    @MainActor func testWhole() throws {
        continueAfterFailure = true
        for (league, appearance) in [("live13", "light"), ("wk13", "light"), ("live13", "dark")] {
            whole(try open(league, "-appearance", appearance), "week-\(league)-\(appearance)")
        }
    }

    /// The other colours, to be looked at: Week, its weeks and its field, and a player in his team's.
    @MainActor func testColors() throws {
        continueAfterFailure = true
        for (name, colors, appearance) in [("mauve", "Mauve", "light"), ("pink", "PinkPantheress", "dark"), ("moon", "Rosé Pine Moon", "light"), ("neon", "Xbox neon", "dark")] {
            let app = try open("live13", "-theme", colors, "-appearance", appearance)
            keep(app.screenshot(), as: "colors-\(name)-\(appearance)")
            let title = app.staticTexts["title"].firstMatch, head = CGVector(dx: title.frame.midX, dy: title.frame.midY)
            title.tap()
            Thread.sleep(forTimeInterval: 1)
            keep(app.screenshot(), as: "colors-\(name)-\(appearance)-weeks")
            app.coordinate(withNormalizedOffset: .zero).withOffset(head).tap()
            Thread.sleep(forTimeInterval: 1)
            reach(app.staticTexts["field"].firstMatch, app)
            keep(app.screenshot(), as: "colors-\(name)-\(appearance)-field")
            for _ in 0..<3 { app.swipeDown(velocity: .fast) }
            Thread.sleep(forTimeInterval: 1)
            app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'open player/'")).firstMatch.tap()
            Thread.sleep(forTimeInterval: 2)
            keep(app.screenshot(), as: "colors-\(name)-\(appearance)-player")
        }
    }

    /// A read set with the slider says what the web app's code said of the same one (the player fixtures' own), and is there
    /// again when the tray is.
    @MainActor func testYourRead() throws {
        continueAfterFailure = false
        let app = try open("wk13")
        let his = try XCTUnwrap(try Fixture.all("wk13", "player").first { $0.yours.pct.string == "-0.25" })
        let player = "player/\(his.player.id.string)"
        app.buttons["open \(Self.path(try Fixture.read("wk13", "week").matchup))"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["shows \(Self.path(try Fixture.read("wk13", "week").matchup))"].waitForExistence(timeout: 10))
        app.swipeUp()
        Thread.sleep(forTimeInterval: 1)
        inTray(app, "open \(player)").tap()

        let (model, mine) = (app.descendants(matching: .any)["model"], app.descendants(matching: .any)["yours"])
        XCTAssertTrue(model.waitForExistence(timeout: 10), "It has no figure of the model's")
        XCTAssertFalse(mine.exists, "There is a read before one is set")
        let slider = app.sliders["your-read"]
        reach(slider, app)
        let read = "minus 25 percent"
        // From where the knob is to the stop itself, as a finger goes: the tool's own way asks more of a slider than a drawn one tells.
        let stops = ["minus 50", "minus 25", "minus 10", "Same", "plus 10", "plus 25", "plus 50"]
        for _ in 0..<3 where !said(slider.value as? String ?? "").contains(read) {
            let now = said(slider.value as? String ?? ""), width = slider.frame.width
            let at = { (stop: Int) in slider.coordinate(withNormalizedOffset: CGVector(dx: (14 + (width - 28) * CGFloat(stop) / 6) / width, dy: 0.5)) }
            at(stops.firstIndex { now.contains($0) } ?? 3).press(forDuration: 0.2, thenDragTo: at(1), withVelocity: .slow, thenHoldForDuration: 0.3)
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
        Thread.sleep(forTimeInterval: 1)
        inTray(app, "open \(player)").tap()
        XCTAssertTrue(mine.waitForExistence(timeout: 10), "The read is gone")
        XCTAssertTrue(mine.label.contains(his.yours.proj.text.string), "It came back as \(mine.label)")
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
        for (state, words) in [("saved", "Last updated 3h ago, updating"), ("loading", "Loading teams and rosters"), ("failed", "Couldn’t Open Your League"), ("trouble", "Your league couldn’t be updated.")] {
            let app = XCUIApplication()
            app.launchArguments = ["-fixture", "wk5", "-state", state, "-appearance", "light"]
            app.launch()
            let shown = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
            XCTAssertTrue(shown.waitForExistence(timeout: 60), "\(state) doesn't say \(words)")
            keep(app.screenshot(), as: "week-\(state)")
        }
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
