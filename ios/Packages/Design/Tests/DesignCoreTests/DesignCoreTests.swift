import DesignCore
import Foundation
import Testing

@Suite struct WordsTests {
  @Test(arguments: [
    ("−1.2", "minus 1.2"), ("-1.2", "minus 1.2"), ("+3", "plus 3"), (">99%", "over 99 percent"), ("<1%", "under 1 percent"),
    ("64%", "64 percent"), ("8-3", "8-3"), ("–", "no figure"), ("", "no figure"), ("104.2", "104.2"), ("−25%", "minus 25 percent"),
  ])
  func figuresAreSaidWithTheirSigns(_ shown: String, _ said: String) {
    #expect(Spoken.figure(shown) == said)
  }

  @Test func aScoreSaysWhatItIs() {
    #expect(ScoreKind.projected.spoken("104.2") == "Projected 104.2")
    #expect(ScoreKind.live.spoken("88.1") == "Live, 88.1 so far")
    #expect(ScoreKind.final.spoken("97.4") == "Final 97.4")
  }

  @Test func aChartIsASentence() {
    let weeks = [WeekValue(week: 1, value: 12.4), WeekValue(week: 2, value: -3), WeekValue(week: 4, value: 20)]
    #expect(Spoken.weeks("Points", weeks) == "Points, 3 weeks, latest 20.0, best 20.0 in week 4, worst minus 3.0 in week 2")
    #expect(Spoken.weeks("Points", []) == "Points, no weeks yet")
  }

  @Test func signedFiguresMatchTheWeb() {
    #expect(Figures.signed(1.24) == "+1.2")
    #expect(Figures.signed(-0.4) == "−0.4")
    #expect(Figures.signed(-0.04) == "0.0")
    #expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(Figures.place) == ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "103rd"])
    #expect(Figures.signed(nil) == "–")
    #expect(Figures.points(.nan) == "–")
  }

  @Test("Facts wrap whole") func wrap() {
    #expect(Wrap.facts("4/7 rec, 1 TD, @ Kansas City Chiefs") == "4/7\u{A0}rec, 1\u{A0}TD, @ Kansas City Chiefs")
  }

  @Test func initials() {
    #expect(Initials.of("Rowan  de la Cruz") == "RD")
    #expect(Initials.of("éric", count: 1) == "É")
    #expect(Initials.of("  ") == "")
    #expect(Initials.of("Quill & Sons") == "QS")
    #expect(Initials.of("🏈 CHAMPS") == "🏈C")
  }

  @Test func tones() {
    #expect(Tone.of(0.2) == .neutral)
    #expect(Tone.of(0.3) == .pos)
    #expect(Tone.of(-1) == .neg)
  }
}

@Suite struct StatTests {
  @Test func aTileIsOneSentence() {
    let gain = StatItem("Scoring", "118.4", unit: "pts/wk", note: .versus("+6.2", .pos, "league average"))
    #expect(gain.spoken == "Scoring, 118.4 points a week, plus 6.2 versus league average")
    #expect(StatItem("Rank", "4th", note: .badge("Up 2", .pos)).spoken == "Rank, 4th, Up 2")
  }

  @Test func aMissingFigureHasNoUnitOrComparison() {
    let blank = StatItem("Scoring", "–", unit: "pts/wk", note: .versus("0.0", .neutral, "average"))
    #expect(blank.unit == nil && blank.note == nil)
    #expect(blank.spoken == "Scoring, no figure")
  }
}

@Suite struct LayoutTests {
  @Test("A ring has a part for each game, wins first, and all of it for one game") func games() {
    let arcs = GamesMath.arcs(wins: 1, losses: 3, gap: 0.05)
    #expect(arcs.map(\.won) == [true, false, false, false] && arcs[0].from == 0.025 && abs(arcs[3].to - 0.975) < 1e-9)
    let one = GamesMath.arcs(wins: 0, losses: 1, gap: 0.05)
    #expect(one.count == 1 && one[0].from == 0 && one[0].to == 1 && !one[0].won)
    #expect(GamesMath.arcs(wins: 9, losses: 5, gap: 0.05).map(\.won) == [true, false])
    #expect(GamesMath.arcs(wins: 14, losses: 0, gap: 0.05).count == 1 && GamesMath.arcs(wins: 0, losses: 0, gap: 0.05).isEmpty)
    #expect([(2, 0), (3, 1), (1, 1), (1, 3), (0, 2)].map { GamesMath.icon(wins: $0.0, losses: $0.1) } == [.hot, .rise, .balance, .slump, .cold])
  }
  @Test func meters() {
    #expect(MeterMath.share(3, of: 4) == 0.75)
    #expect(MeterMath.share(9, of: 4) == 1)
    #expect(MeterMath.share(1, of: 0) == 0)
  }

  @Test func aWinBarNeverHidesASideWithAChance() {
    #expect(MeterMath.sides(1, length: 100, gap: 2, thickness: 6) == (100, 0))
    #expect(MeterMath.sides(0, length: 100, gap: 2, thickness: 6) == (0, 100))
    #expect(MeterMath.sides(0.004, length: 100, gap: 2, thickness: 6) == (6, 92))
    #expect(MeterMath.sides(0.5, length: 102, gap: 2, thickness: 6) == (50, 50))
    #expect(MeterMath.sides(0.5, length: 0, gap: 2, thickness: 6) == (0, 0))
  }

  @Test func aTableShowsTwoFiguresUntilThereIsRoom() {
    let phone = { (chosen: Int, stacked: Bool) in
      ColumnChoice.visible(total: 4, chosen: chosen, width: 390, name: 180, column: 72, stacked: stacked)
    }
    #expect(phone(2, false) == [0, 2])
    #expect(phone(0, false) == [0, 1])
    #expect(phone(9, false) == [0, 3])
    #expect(phone(2, true) == [2])
    #expect(ColumnChoice.visible(total: 4, chosen: 2, width: 700, name: 180, column: 72, stacked: false) == [0, 1, 2, 3])
    #expect(ColumnChoice.visible(total: 0, chosen: 0, width: 390, name: 180, column: 72, stacked: false) == [])
    #expect(ColumnChoice.choices(total: 4, visible: [0, 2], stacked: false) == [1, 2, 3])
    #expect(ColumnChoice.choices(total: 4, visible: [2], stacked: true) == [0, 1, 2, 3])
    #expect(ColumnChoice.choices(total: 2, visible: [0, 1], stacked: false) == [])
  }

  @Test func rows() {
    #expect(inRows([1, 2, 3], of: 2) == [[1, 2], [3]])
    #expect(inRows([Int](), of: 2) == [])
  }
}

@Suite struct TypeTests {
  @Test func everyFaceHasItsFile() throws {
    let files = try FileManager.default.contentsOfDirectory(atPath: resources.appending(path: "Fonts").path)
    // The bought ones are only where they were put.
    let here = FontFace.bought.filter { files.contains("\($0).ttf") }
    #expect(Set(files.filter { $0.hasSuffix(".ttf") }) == Set((FontFace.files + here).map { "\($0).ttf" }))
  }

  @Test("Four sizes in two weights, and no more") func table() {
    #expect(Set(TypeRole.allCases.map(\.size)) == [32, 24, 17, 14])
    #expect(Set(TypeRole.allCases.map(\.weight)) == [.regular, .semibold])
  }

  @Test func boldTextStepsUpOneWeight() {
    #expect(FontWeight.regular.heavier == .semibold)
    #expect(FontWeight.bold.heavier == .bold)
    #expect(FontFace.mono.postScriptName(.semibold) == "MonoLisa-Medium")
    // Every role that isn't already the heaviest has somewhere to go.
    for role in TypeRole.allCases where role.face.postScriptName(role.weight) != role.face.postScriptName(.bold) {
      #expect(role.face.postScriptName(role.weight.heavier) != role.face.postScriptName(role.weight), "\(role)")
    }
  }
}

@Suite struct SketchTests {
  @Test func readsAPath() {
    let sketch = Sketch("M5 20V9.5L10 14H12C1 2 3 4 5 6Z")
    #expect(sketch?.steps == [.move(.init(5, 20)), .line(.init(5, 9.5)), .line(.init(10, 14)), .line(.init(12, 14)), .curve(.init(1, 2), .init(3, 4), to: .init(5, 6)), .close])
    #expect(Sketch("M5 20a4 3 0 1 0 8 0") == nil && Sketch("M5") == nil && Sketch("M5 x") == nil)
  }
  @Test func everyStrokeOfTheArtIsRead() {
    #expect(MonkeArt.strokes.allSatisfy { Sketch($0.path) != nil } && Sketch(MonkeArt.crown) != nil)
  }
}

@Suite struct FieldMarks {
  private let marks = [
    FieldMark("td", isMine: true, isScore: true, icon: .touchdown, from: .init(0.6, 0.5), to: .init(0.95, 0.2)), FieldMark("fg", isMine: true, isScore: true, icon: .fieldGoal, from: .init(0.8, 0.5), to: .init(0.96, 0.5)),
    FieldMark("again", isMine: true, isScore: true, icon: .fieldGoal, from: .init(0.7, 0.5), to: .init(0.96, 0.52)),
  ]
  private func id(_ x: Double, _ y: Double, picked: String? = nil, isTap: Bool = true) -> String? {
    FieldMark.nearest(marks, to: .init(x, y), picked: picked, isTap: isTap)?.id
  }

  @Test func theNearestDot() {
    #expect(id(0.5, 0.1) == "td")
    #expect(id(0.97, 0.49) == "fg")
    #expect(FieldMark.nearest([], to: .init(0, 0), picked: nil, isTap: true) == nil)
  }
  @Test("A tap on a pile goes through it, and a drag doesn't") func pile() {
    #expect(id(0.96, 0.5, picked: "fg") == "again")
    #expect(id(0.96, 0.5, picked: "again") == "fg")
    #expect(id(0.96, 0.5, picked: "fg", isTap: false) == "fg")
    #expect(id(0.95, 0.2, picked: "td") == "td")
  }
}
