import DesignCore
import Testing

@Suite struct PullArtTests {
  @Test("Every line can be drawn, and is, by the time a page is pulled far enough", arguments: PullArt.allCases)
  func whole(_ art: PullArt) {
    for stroke in art.strokes where stroke.part == .line || stroke.part == .ball {
      #expect(Sketch(stroke.path) != nil, "\(stroke.path)")
      #expect(art.shown(stroke, at: .init(pulled: 0)) == nil)
      #expect(art.shown(stroke, at: .init(pulled: 1)) == 0...1)
      // Let go, it starts from there.
      #expect(art.shown(stroke, at: .init(pulled: 1, reading: 0)) == 0...1)
    }
  }

  @Test("While it is read the line clears and comes back, and at the end it is whole")
  func runs() {
    let edge = PullArt.field.strokes[0]
    let half = PullArt.field.shown(edge, at: .init(pulled: 1, reading: 0.31))
    #expect(half.map { abs($0.lowerBound - 0.5) < 0.01 && $0.upperBound == 1 } == true)
    let back = PullArt.field.shown(edge, at: .init(pulled: 1, reading: 0.93))
    #expect(back.map { $0.lowerBound == 0 && abs($0.upperBound - 0.5) < 0.01 } == true)
    for reading in [0.31, 0.93] { #expect(PullArt.field.shown(edge, at: .init(pulled: 1, reading: reading, ending: 1)) == 0...1) }
  }

  @Test("The laces never jump: where they leave the ball's outline the next are already there")
  func laces() throws {
    #expect(PullArt.field.laces(at: .init(pulled: 1)) == nil)
    #expect(abs(try #require(PullArt.ball.laces(at: .init(pulled: 1))).y(0)) < 0.001)
    #expect(abs(try #require(PullArt.ball.laces(at: .init(pulled: 1, reading: 0))).y(0)) < 0.001)
    var last = 0.0
    for frame in 1...240 {
      let y = try #require(PullArt.ball.laces(at: .init(pulled: 1, reading: Double(frame) / 120))).y(0)
      // On the outline above or below, which is the same place to the eye.
      #expect(abs(y - last) < 1 || abs(y) > 16.9 && abs(last) > 16.9, "at frame \(frame): \(last) to \(y)")
      last = y
    }
  }

  @Test("One kick, over the bar before the line runs, and gone before the page closes")
  func kick() throws {
    let post = PullArt.post
    #expect(post.kick(at: .init(pulled: 1)) == nil && PullArt.field.kick(at: .init(pulled: 1, reading: 0.4)) == nil)
    #expect(try #require(post.kick(at: .init(pulled: 1, reading: 0.5))).y < 46)
    #expect(post.shown(post.strokes[0], at: .init(pulled: 1, reading: 0.5)) == 0...1)
    #expect(post.kick(at: .init(pulled: 1, reading: post.least + 0.02)) == nil)
  }
}
