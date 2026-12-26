import Foundation

/// En verdi i JSON, slik feltene sendes og lagres i køen.
nonisolated enum Verdi: Codable, Equatable, Sendable {
    case tom, bryter(Bool), tall(Double), tekst(String), liste([Verdi]), objekt([String: Verdi])

    init(from decoder: any Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .tom }
        else if let v = try? c.decode(Bool.self) { self = .bryter(v) }
        else if let v = try? c.decode(Double.self) { self = .tall(v) }
        else if let v = try? c.decode(String.self) { self = .tekst(v) }
        else if let v = try? c.decode([Verdi].self) { self = .liste(v) }
        else { self = .objekt(try c.decode([String: Verdi].self)) }
    }

    func encode(to encoder: any Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .tom: try c.encodeNil()
        case .bryter(let v): try c.encode(v)
        case .tall(let v):
            // Hele tall sendes uten desimaler. Serveren krever det for prioritet, varsel og tidspunkt.
            if v == v.rounded(), abs(v) < 9e15 { try c.encode(Int64(v)) } else { try c.encode(v) }
        case .tekst(let v): try c.encode(v)
        case .liste(let v): try c.encode(v)
        case .objekt(let v): try c.encode(v)
        }
    }

    init(_ s: String?) { self = s.map(Verdi.tekst) ?? .tom }
    init(_ i: Int?) { self = i.map { .tall(Double($0)) } ?? .tom }

    var streng: String? { if case .tekst(let s) = self { s } else { nil } }
    var nummer: Double? { if case .tall(let t) = self { t } else { nil } }
    var heltall: Int? { nummer.flatMap { Int(exactly: $0.rounded()) } }
    var sann: Bool { if case .bryter(let b) = self { b } else { false } }
    var rekke: [Verdi] { if case .liste(let l) = self { l } else { [] } }
    subscript(_ n: String) -> Verdi { if case .objekt(let o) = self { o[n] ?? .tom } else { .tom } }
}

typealias Felter = [String: Verdi]

nonisolated extension Dictionary where Key == String, Value == Verdi {
    func hent(_ n: String) -> Verdi { self[n] ?? .tom }

    var data: Data {
        let k = JSONEncoder()
        k.outputFormatting = [.sortedKeys]
        return (try? k.encode(self)) ?? Data("{}".utf8)
    }

    init(data: Data) { self = (try? JSONDecoder().decode([String: Verdi].self, from: data)) ?? [:] }
}

nonisolated enum Slag: String, CaseIterable, Codable, Sendable {
    // Rekkefølgen når poster lages. De slettes motsatt vei.
    case folder, list, task, comment, file, smart

    /// Feltene appen kan skrive.
    var felt: Set<String> {
        switch self {
        case .folder: ["name", "pos"]
        case .list: ["name", "icon", "folder", "pos", "sections"]
        case .task: ["title", "note", "list", "section", "due", "time", "rep", "alarm", "prio", "flag", "tags", "subs", "link", "done", "doneAt", "pos", "snoozeUntil"]
        case .comment: ["task", "text"]
        case .file: ["task", "name"]
        case .smart: ["name", "rules", "pos"]
        }
    }

    func nokkel(_ id: String) -> String { rawValue + ":" + id }

    static func del(_ nokkel: String) -> (slag: Slag, id: String)? {
        guard let i = nokkel.firstIndex(of: ":"), let s = Slag(rawValue: String(nokkel[..<i])) else { return nil }
        return (s, String(nokkel[nokkel.index(after: i)...]))
    }
}

/// En endring i køen.
nonisolated struct Endring: Codable, Equatable, Sendable {
    var slag: Slag
    var id: String
    var base: Int?
    var set: Felter?
    var was: Felter?
    var slett = false
    var revive = false
    /// Innholdet i et nytt vedlegg sendes i en egen rute.
    var opplast = false

    func op(_ op: String) -> Verdi {
        var o: Felter = ["op": .tekst(op), "kind": .tekst(slag.rawValue), "id": .tekst(id)]
        if let base { o["base"] = Verdi(base) }
        if slett { o["delete"] = .bryter(true); return .objekt(o) }
        if revive { o["revive"] = .bryter(true) }
        // Et vedlegg kan ikke flyttes til en annen oppgave.
        func ut(_ f: Felter) -> Felter { slag == .file ? f.filter { $0.key != "task" } : f }
        o["set"] = .objekt(ut(set ?? [:]))
        if let was { o["was"] = .objekt(ut(was)) }
        return .objekt(o)
    }
}

nonisolated struct Synksvar: Decodable, Sendable {
    struct Borte: Decodable, Sendable { var kind: String; var id: String }
    struct Bruker: Decodable, Sendable { var id: String; var name: String? }
    var rev: Int
    var more: Bool?
    var full: Bool?
    var user: Bruker?
    var inbox: String?
    var lists: [String]?
    var items: [Felter]
    var gone: [Borte]?
}

nonisolated struct Sendesvar: Decodable, Sendable {
    struct Konflikt: Codable, Equatable, Sendable { var mine: Verdi; var theirs: Verdi }
    struct Resultat: Decodable, Sendable {
        var op: String?
        var status: String
        var item: Felter?
        var fields: [String: Konflikt]?
        var error: String?
    }
    var results: [Resultat]
}
