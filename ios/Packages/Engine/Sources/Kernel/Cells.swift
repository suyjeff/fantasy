/// A fixed run of numbers written in the inner loops: an array without the uniqueness checks, its bounds checked in debug
/// builds, where the tests run. The package's only unsafe memory. Every index comes from a Run, which checked it.
struct Cells<T: BitwiseCopyable>: ~Copyable {
  private let base: UnsafeMutablePointer<T>
  let count: Int

  init(_ value: T, count: Int) {
    base = .allocate(capacity: count)
    base.initialize(repeating: value, count: count)
    self.count = count
  }

  deinit { base.deallocate() }

  @inline(__always) subscript(i: Int) -> T {
    get {
      assert(i >= 0 && i < count)
      return base[i]
    }
    nonmutating set {
      assert(i >= 0 && i < count)
      base[i] = newValue
    }
  }
}
