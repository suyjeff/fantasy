import Foundation

/// A JSON value with nothing lost, to compare what was sent with what came back.
public enum JSON: Equatable, Sendable {
  case null
  case bool(Bool)
  case number(Double)
  case string(String)
  case array([JSON])
  case object([String: JSON])

  public init(_ data: Data) throws {
    self.init(any: try JSONSerialization.jsonObject(with: data, options: .fragmentsAllowed))
  }
  public init(_ text: String) throws { try self.init(Data(text.utf8)) }

  private init(any: Any) {
    switch any {
    case let x as [String: Any]: self = .object(x.mapValues { JSON(any: $0) })
    case let x as [Any]: self = .array(x.map { JSON(any: $0) })
    case let x as String: self = .string(x)
    // "c" is a Boolean's type; no number read from JSON has it.
    case let x as NSNumber: self = String(cString: x.objCType) == "c" ? .bool(x.boolValue) : .number(x.doubleValue)
    default: self = .null
    }
  }

  public var items: [JSON] { if case .array(let x) = self { x } else { [] } }
  public var fields: [String: JSON] { if case .object(let x) = self { x } else { [:] } }
  public subscript(key: String) -> JSON { fields[key] ?? .null }

  public func data() throws -> Data { try JSONEncoder().encode(self) }

  /// Where two values part, by path. Numbers are the same to twelve digits: past those, JavaScript engines differ.
  public func differences(from other: JSON, at path: String = "") -> [String] {
    switch (self, other) {
    case (.number(let a), .number(let b)):
      return a == b || abs(a - b) <= 1e-12 * max(abs(a), abs(b)) ? [] : ["\(path): \(a), not \(b)"]
    case (.array(let a), .array(let b)):
      if a.count != b.count { return ["\(path): \(a.count) items, not \(b.count)"] }
      return zip(a, b).enumerated().flatMap { $1.0.differences(from: $1.1, at: "\(path)[\($0)]") }
    case (.object(let a), .object(let b)):
      return Set(a.keys).union(b.keys).sorted().flatMap { key -> [String] in
        guard let x = a[key] else { return ["\(path).\(key): missing"] }
        guard let y = b[key] else { return ["\(path).\(key): not expected"] }
        return x.differences(from: y, at: "\(path).\(key)")
      }
    default:
      return self == other ? [] : ["\(path): \(self), not \(other)"]
    }
  }
}

extension JSON: Encodable {
  public func encode(to encoder: any Encoder) throws {
    var container = encoder.singleValueContainer()
    switch self {
    case .null: try container.encodeNil()
    case .bool(let x): try container.encode(x)
    case .number(let x): try container.encode(x)
    case .string(let x): try container.encode(x)
    case .array(let x): try container.encode(x)
    case .object(let x): try container.encode(x)
    }
  }
}
