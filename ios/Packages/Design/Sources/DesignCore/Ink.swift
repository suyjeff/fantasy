/// The app's own colours: what a view fills or writes with. Each theme has its own of them (`Palette`). Up and down only ever mean
/// better and worse, always beside a sign, an icon or a word.
public enum Ink: Int, CaseIterable, Sendable {
  /// Behind everything.
  case page
  /// The cards on it.
  case panel
  /// A box on a card: a little of the page showing through.
  case box
  /// Plain words.
  case words
  /// Second lines, units and labels. The system's own secondary colour is under 4.5:1 on a page.
  case detail
  /// What is there for whoever looks for it, such as how old a page is: as quiet as words can be and still be read.
  case faint
  /// The line of a drawing: a deeper shade of the page. No words or controls in it.
  case drawn
  /// What is chosen, and what is yours: never a button or a link. In no theme is it near green, red or amber, which already mean something.
  case accent
  /// Your side, your row, and the one main button.
  case hero
  case onHero
  /// Second lines on it.
  case heroDetail
  /// A box on it.
  case heroBox
  /// The team against yours: the theme's second colour, so the two are a pair in every theme. With words, second lines and a box
  /// of its own.
  case rival, onRival, rivalDetail, rivalBox
  /// Something the app worked out for you: pale with dark words of the same hue, or the other way round in dark.
  case insight, insightFill
  /// The same for what a choice gains or costs.
  case gain, gainFill, loss, lossFill
  /// The same for something that needs you soon.
  case caution, cautionFill
  case up, down, warn
  /// Whoever won it all.
  case gold, onGold
  /// A trophy on a wash of gold.
  case trophy
}
