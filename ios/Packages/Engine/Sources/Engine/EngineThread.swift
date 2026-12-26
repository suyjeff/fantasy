#if canImport(JavaScriptCore)
import Foundation

/// The one thread JavaScript runs on, as an actor's executor: jobs in the order they come. It turns a run loop, which is
/// where JavaScriptCore puts its garbage collector's timers.
final class EngineThread: SerialExecutor, @unchecked Sendable {
  /// What the thread hands over as it starts.
  private final class Start: @unchecked Sendable {
    let ready = DispatchSemaphore(value: 0)
    var loop: CFRunLoop?
  }
  private let loop: CFRunLoop
  private let thread: Thread

  init() {
    let start = Start()
    thread = Thread {
      start.loop = CFRunLoopGetCurrent()
      // A run loop with nothing to wait for returns at once.
      RunLoop.current.add(NSMachPort(), forMode: .default)
      start.ready.signal()
      CFRunLoopRun()
    }
    thread.name = "Engine"
    // Half a megabyte, the usual, is little for a recursive parser and a minified script.
    thread.stackSize = 4 << 20
    thread.qualityOfService = .userInitiated
    thread.start()
    start.ready.wait()
    loop = start.loop!
  }

  func perform(_ work: @escaping @Sendable () -> Void) {
    CFRunLoopPerformBlock(loop, CFRunLoopMode.defaultMode.rawValue) { autoreleasepool(invoking: work) }
    CFRunLoopWakeUp(loop)
  }

  /// Runs what was asked for already, then this, and ends the thread.
  func end(_ last: @escaping @Sendable () -> Void) {
    perform {
      last()
      CFRunLoopStop(CFRunLoopGetCurrent())
    }
  }

  func enqueue(_ job: consuming ExecutorJob) {
    let job = UnownedJob(job)
    perform { job.runSynchronously(on: self.asUnownedSerialExecutor()) }
  }
  func asUnownedSerialExecutor() -> UnownedSerialExecutor { UnownedSerialExecutor(ordinary: self) }
  func checkIsolated() { precondition(Thread.current === thread, "off the engine's thread") }
}
#endif
