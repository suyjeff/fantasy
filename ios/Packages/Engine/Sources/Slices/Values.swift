import Foundation

/// An id of one kind of thing, so a team's can't be passed for a player's. Sleeper's and ESPN's are both strings here.
public struct ID<Kind>: Codable, Hashable, Sendable, CustomStringConvertible, ExpressibleByStringLiteral {
  public var rawValue: String

  public init(_ rawValue: String) { self.rawValue = rawValue }
  public init(stringLiteral value: String) { rawValue = value }
  public init(from decoder: any Decoder) throws { rawValue = try decoder.singleValueContainer().decode(String.self) }

  public func encode(to encoder: any Encoder) throws {
    var container = encoder.singleValueContainer()
    try container.encode(rawValue)
  }
  public var description: String { rawValue }
}

/// A player, or a team's defense ("DEN").
public typealias PlayerID = ID<PlayerRef>
/// A roster's number in its league.
public typealias TeamID = ID<TeamRef>
public typealias LeagueID = ID<LoadedSlice>
public typealias JobID = ID<JobSlice>
/// An NFL game: "13:KC@LAR".
public typealias GameID = ID<GameRow>
/// A game between two teams of the league, by its week and theirs: "13:4:8".
public typealias MatchupID = ID<WhatIfGame>

/// An instant, as the milliseconds since 1970 it crosses in. Not always whole: Sleeper's news times aren't.
public struct Timestamp: Codable, Hashable, Comparable, Sendable {
  public var milliseconds: Double

  public init(milliseconds: Double) { self.milliseconds = milliseconds }
  public init(_ date: Date) { milliseconds = (date.timeIntervalSince1970 * 1000).rounded() }
  public init(from decoder: any Decoder) throws { milliseconds = try decoder.singleValueContainer().decode(Double.self) }

  public func encode(to encoder: any Encoder) throws {
    var container = encoder.singleValueContainer()
    try container.encode(milliseconds)
  }
  public var date: Date { Date(timeIntervalSince1970: milliseconds / 1000) }
  public static func < (a: Self, b: Self) -> Bool { a.milliseconds < b.milliseconds }
}

/// A field that is always there, and null when it has nothing to say. A plain optional would take a field that is gone, or
/// has been renamed, for one with nothing to say.
@propertyWrapper
public struct Nullable<Value> {
  public var wrappedValue: Value?
  public init(wrappedValue: Value?) { self.wrappedValue = wrappedValue }
}

extension Nullable: Decodable where Value: Decodable {
  public init(from decoder: any Decoder) throws {
    let container = try decoder.singleValueContainer()
    wrappedValue = container.decodeNil() ? nil : try container.decode(Value.self)
  }
}

extension Nullable: Encodable where Value: Encodable {
  public func encode(to encoder: any Encoder) throws {
    var container = encoder.singleValueContainer()
    if let wrappedValue { try container.encode(wrappedValue) } else { try container.encodeNil() }
  }
}

extension Nullable: Equatable where Value: Equatable {}
extension Nullable: Sendable where Value: Sendable {}
