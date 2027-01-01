#if canImport(JavaScriptCore)
import Foundation
import JavaScriptCore

/// A JavaScript context of its own, over JavaScriptCore's C functions: typed arrays have no other way in, and the C side has
/// no bridging to guess at. Use it on one thread only. Promise callbacks run before a call from here returns.
///
/// JavaScript's garbage collector sees values on this thread's stack but not ones in Swift's heap, so whatever is held for
/// longer than a call is protected.
final class Script {
  /// What goes in to JavaScript.
  enum Value {
    case number(Double)
    case text(String)
    case numbers([Int32])
    case nothing
  }
  typealias Function = (Arguments) throws -> Value

  /// A Swift function's place in JavaScript: the object there points at this, which lives as long as the context.
  private final class Native {
    let run: Function
    init(_ run: @escaping Function) { self.run = run }
  }

  private let group: JSContextGroupRef
  private let context: JSGlobalContextRef
  /// The class of an object that calls a `Native`.
  private let callable: JSClassRef
  private var natives: [Native] = []
  private var held: [JSObjectRef] = []

  init() {
    group = JSContextGroupCreate()
    context = JSGlobalContextCreateInGroup(group, nil)
    var definition = JSClassDefinition()
    definition.callAsFunction = { context, function, _, count, values, exception in
      guard let context, let function, let place = JSObjectGetPrivate(function) else { return nil }
      let native = Unmanaged<Native>.fromOpaque(place).takeUnretainedValue()
      do {
        return try Script.make(native.run(Arguments(context: context, count: count, values: values)), in: context)
      } catch {
        let message = (error as? ScriptError)?.message ?? "\(error)"
        var said = Script.make(.text(message), in: context)
        exception?.pointee = JSObjectMakeError(context, 1, &said, nil)
        return JSValueMakeUndefined(context)
      }
    }
    callable = JSClassCreate(&definition)
  }

  deinit {
    for object in held { JSValueUnprotect(context, object) }
    JSClassRelease(callable)
    JSGlobalContextRelease(context)
    JSContextGroupRelease(group)
  }

  /// Runs a script; what it comes to is an object to call things on, if it is one.
  @discardableResult
  func evaluate(_ source: String, name: String) throws -> JSObjectRef? {
    let value = try Self.string(source) { source in
      try Self.string(name) { name in
        try checked { JSEvaluateScript(context, source, nil, name, 1, $0) }
      }
    }
    return try object(value)
  }

  /// Runs a script for the text it comes to.
  func text(of source: String) throws -> String {
    let value = try Self.string(source) { source in try checked { JSEvaluateScript(context, source, nil, nil, 1, $0) } }
    return Self.text(value, in: context)
  }

  /// An object of Swift functions.
  func natives(_ functions: [String: Function]) throws -> JSObjectRef {
    let object: JSObjectRef = JSObjectMake(context, nil, nil)
    hold(object)
    for (name, run) in functions {
      let native = Native(run)
      natives.append(native)
      let function = JSObjectMake(context, callable, Unmanaged.passUnretained(native).toOpaque())
      try Self.string(name) { name in _ = try checked { JSObjectSetProperty(context, object, name, function, 0, $0); return nil } }
    }
    return object
  }

  /// Calls a function with an object.
  func call(_ function: JSObjectRef, with object: JSObjectRef) throws -> JSObjectRef? {
    var arguments: [JSValueRef?] = [object]
    return try self.object(checked { JSObjectCallAsFunction(context, function, nil, 1, &arguments, $0) })
  }

  /// Calls a method. Its answer is text; nil when it has none.
  @discardableResult
  func call(_ object: JSObjectRef, _ method: String, _ arguments: [Value]) throws -> String? {
    let function = try Self.string(method) { name in try checked { JSObjectGetProperty(context, object, name, $0) } }
    guard let function = try self.object(function) else { throw ScriptError("\(method) isn't a function") }
    // Kept while the rest are made: an array is out of the collector's sight.
    var values: [JSValueRef?] = []
    defer { for value in values { JSValueUnprotect(context, value) } }
    for argument in arguments {
      let value = Self.make(argument, in: context)
      JSValueProtect(context, value)
      values.append(value)
    }
    let count = values.count
    let answer = try checked { JSObjectCallAsFunction(context, function, object, count, &values, $0) }
    return JSValueIsString(context, answer) ? Self.text(answer, in: context) : nil
  }

  /// Keeps an object until the context goes.
  func hold(_ object: JSObjectRef) {
    JSValueProtect(context, object)
    held.append(object)
  }

  // ---------- Values ----------

  /// Passes on what a call threw.
  private func checked(_ call: (UnsafeMutablePointer<JSValueRef?>) -> JSValueRef?) throws -> JSValueRef? {
    var thrown: JSValueRef?
    let value = call(&thrown)
    if let thrown { throw error(thrown) }
    return value
  }

  private func object(_ value: JSValueRef?) throws -> JSObjectRef? {
    guard let value, JSValueIsObject(context, value) else { return nil }
    return try checked { JSValueToObject(context, value, $0) }
  }

  private func error(_ thrown: JSValueRef) -> ScriptError {
    func field(_ name: String) -> String? {
      guard let object = try? object(thrown) else { return nil }
      let value = Self.string(name) { JSObjectGetProperty(context, object, $0, nil) }
      return value.flatMap { JSValueIsString(context, $0) ? Self.text($0, in: context) : nil }
    }
    let said = (try? object(thrown)).map { object in Self.string("said") { JSValueToBoolean(context, JSObjectGetProperty(context, object, $0, nil)) } }
    return ScriptError(field("message") ?? Self.text(thrown, in: context), stack: field("stack"), isForPeople: said ?? false)
  }

  private static func string<T>(_ text: String, _ use: (JSStringRef?) throws -> T) rethrows -> T {
    let string = text.withCString { JSStringCreateWithUTF8CString($0) }
    defer { if let string { JSStringRelease(string) } }
    return try use(string)
  }

  fileprivate static func text(_ value: JSValueRef?, in context: JSContextRef) -> String { units(value, in: context) { String(decoding: $0, as: UTF16.self) } }
  /// A string's UTF-16 units, where they lie.
  fileprivate static func units<T>(_ value: JSValueRef?, in context: JSContextRef, _ use: (UnsafeBufferPointer<UInt16>) -> T) -> T {
    guard let value, let copy = JSValueToStringCopy(context, value, nil) else { return use(UnsafeBufferPointer(start: nil, count: 0)) }
    defer { JSStringRelease(copy) }
    return use(UnsafeBufferPointer(start: JSStringGetCharactersPtr(copy), count: JSStringGetLength(copy)))
  }

  private static func make(_ value: Value, in context: JSContextRef) -> JSValueRef? {
    switch value {
    case .nothing: return JSValueMakeUndefined(context)
    case .number(let number): return JSValueMakeNumber(context, number)
    case .text(let text): return string(text) { JSValueMakeString(context, $0) }
    case .numbers(let numbers):
      // Its own memory, filled here: nothing of Swift's is left for the collector to free.
      let array = JSObjectMakeTypedArray(context, kJSTypedArrayTypeInt32Array, numbers.count, nil)
      if let array, !numbers.isEmpty, let bytes = JSObjectGetTypedArrayBytesPtr(context, array, nil) {
        numbers.withUnsafeBytes { bytes.copyMemory(from: $0.baseAddress!, byteCount: $0.count) }
      }
      return array
    }
  }
}

/// What JavaScript called a Swift function with. Good only until that function returns.
struct Arguments {
  fileprivate let context: JSContextRef
  fileprivate let count: Int
  fileprivate let values: UnsafePointer<JSValueRef?>?

  private subscript(i: Int) -> JSValueRef? { i < count ? values?[i] : nil }

  func text(_ i: Int) -> String { Script.text(self[i], in: context) }
  func units<T>(_ i: Int, _ use: (UnsafeBufferPointer<UInt16>) -> T) -> T { Script.units(self[i], in: context, use) }
  func number(_ i: Int) -> Double { self[i].map { JSValueToNumber(context, $0, nil) } ?? .nan }
  func int(_ i: Int) throws -> Int {
    guard let n = Int(exactly: number(i)) else { throw ScriptError("argument \(i) isn't a whole number") }
    return n
  }
  func int32s(_ i: Int) throws -> [Int32] { try list(i, kJSTypedArrayTypeInt32Array) }
  func doubles(_ i: Int) throws -> [Double] { try list(i, kJSTypedArrayTypeFloat64Array) }

  /// A copy, so nothing depends on how long JavaScript keeps its own.
  private func list<T: BitwiseCopyable>(_ i: Int, _ type: JSTypedArrayType) throws -> [T] {
    guard let array = self[i], JSValueGetTypedArrayType(context, array, nil) == type else {
      throw ScriptError("argument \(i) isn't the typed array it should be")
    }
    let count = JSObjectGetTypedArrayLength(context, array, nil)
    // The bytes are the whole buffer's, wherever in it the array starts.
    guard count > 0, let bytes = JSObjectGetTypedArrayBytesPtr(context, array, nil) else { return [] }
    let start = bytes.advanced(by: JSObjectGetTypedArrayByteOffset(context, array, nil))
    return [T](unsafeUninitializedCapacity: count) { room, filled in
      UnsafeMutableRawBufferPointer(room).copyMemory(from: UnsafeRawBufferPointer(start: start, count: count * MemoryLayout<T>.stride))
      filled = count
    }
  }
}
#endif
