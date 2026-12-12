import Foundation

/// Rotmappa har alltid denne id-en på serveren (`?id=root` er det samme som `?path=/`).
public let rotId = "root"

/// En fil eller mappe på serveren (`Entry` i drive/docs/KONTRAKT.md).
/// Dekodingen tåler tall som tekst og datoer som ISO-tekst, så klienten ikke knekker om serveren velger annerledes.
public struct Entry: Equatable, Sendable {
    public var id: String
    public var name: String
    public var path: String
    /// `file` eller `folder`.
    public var type: String
    public var size: Int64
    public var mime: String?
    /// Endringstid i millisekunder siden 1970.
    public var mtime: Int64
    /// sha256 av innholdet for filer (mtime + størrelse for mapper).
    public var etag: String
    public var parentId: String?
    public var createdAt: Int64?
    public var shared: Bool
    public var hasThumb: Bool
    /// Satt når filen eies av en annen (delt med meg, bolig-mapper).
    public var eier: String?

    public init(id: String, name: String? = nil, path: String, type: String = "file", size: Int64 = 0, mime: String? = nil,
                mtime: Int64 = 0, etag: String = "", parentId: String? = nil, createdAt: Int64? = nil, shared: Bool = false,
                hasThumb: Bool = false, eier: String? = nil) {
        self.id = id
        self.name = name ?? Stier.navn(path)
        self.path = path
        self.type = type
        self.size = size
        self.mime = mime
        self.mtime = mtime
        self.etag = etag
        self.parentId = parentId
        self.createdAt = createdAt
        self.shared = shared
        self.hasThumb = hasThumb
        self.eier = eier
    }

    public var erMappe: Bool { type == "folder" }
    public var erRot: Bool { id == rotId || path == "/" }
}

extension Entry: Decodable {
    enum K: String, CodingKey {
        case id, name, path, type, size, mime, mtime, etag, parent_id, created_at, shared, has_thumb, owner
    }

    struct Eier: Decodable {
        var name: String?
        var username: String?
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        let path = try c.decode(String.self, forKey: .path)
        let navn = c.verdi(String.self, .name)
        let eier = c.verdi(Eier.self, .owner)
        self.init(
            id: c.tekst(.id) ?? "",
            name: (navn?.isEmpty ?? true) ? Stier.navn(path) : navn,
            path: path,
            type: c.verdi(String.self, .type) ?? "file",
            size: max(0, c.heltall(.size) ?? 0),
            mime: c.verdi(String.self, .mime),
            mtime: c.heltall(.mtime) ?? 0,
            etag: c.verdi(String.self, .etag) ?? "",
            parentId: c.tekst(.parent_id),
            createdAt: c.heltall(.created_at),
            shared: c.verdi(Bool.self, .shared) ?? false,
            hasThumb: c.verdi(Bool.self, .has_thumb) ?? false,
            eier: eier.flatMap { $0.name ?? $0.username }
        )
    }
}

/// Én linje fra `GET /api/changes`. `entry` er `nil` for `delete`, og for linjer der filen er borte senere.
/// `entry` er alltid filen slik den er nå, så `entry.path` kan være nyere enn `path`.
public struct Endring: Equatable, Sendable {
    public var seq: Int64
    /// `upsert`, `delete` eller `move`.
    public var op: String
    public var path: String
    public var fromPath: String?
    /// Id-en til filen linja gjelder (også for `delete`). Eldre servere sender den ikke.
    public var fileId: String?
    public var entry: Entry?

    public init(seq: Int64 = 0, op: String, path: String, fromPath: String? = nil, fileId: String? = nil, entry: Entry? = nil) {
        self.seq = seq
        self.op = op
        self.path = path
        self.fromPath = fromPath
        self.fileId = fileId
        self.entry = entry
    }
}

extension Endring: Decodable {
    enum K: String, CodingKey { case seq, op, path, from_path, file_id, entry }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        self.init(
            seq: c.heltall(.seq) ?? 0,
            op: try c.decode(String.self, forKey: .op),
            path: try c.decode(String.self, forKey: .path),
            fromPath: c.verdi(String.self, .from_path),
            fileId: c.tekst(.file_id),
            // En linje vi ikke forstår, skal ikke stoppe resten.
            entry: c.verdi(Entry.self, .entry)
        )
    }
}

/// Svaret fra `GET /api/changes`.
public struct Endringer: Decodable, Sendable {
    public var cursor: Int64
    public var more: Bool
    /// Serveren kjente ikke cursoren (f.eks. etter gjenoppretting): `changes` er hele treet.
    public var reset: Bool
    public var changes: [Endring]

    enum K: String, CodingKey { case cursor, more, reset, changes }

    public init(cursor: Int64, more: Bool = false, reset: Bool = false, changes: [Endring] = []) {
        self.cursor = cursor
        self.more = more
        self.reset = reset
        self.changes = changes
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        cursor = c.heltall(.cursor) ?? 0
        more = c.verdi(Bool.self, .more) ?? false
        reset = c.verdi(Bool.self, .reset) ?? false
        changes = c.verdi([Endring].self, .changes) ?? []
    }
}

/// `GET /api/files` → `{folder, entries}`.
public struct Liste: Decodable, Sendable {
    public var folder: Entry?
    public var entries: [Entry]
}

/// `GET /api/auth/skjold/config`. Bare `enabled` er med når «Logg inn med Skjold» er slått av.
public struct SkjoldOppsett: Decodable, Sendable {
    public var enabled: Bool
    public var clientId: String
    public var authorizationEndpoint: String
    public var scope: String

    enum K: String, CodingKey { case enabled, client_id, authorization_endpoint, scope }

    public init(enabled: Bool, clientId: String = "", authorizationEndpoint: String = "", scope: String = "") {
        self.enabled = enabled
        self.clientId = clientId
        self.authorizationEndpoint = authorizationEndpoint
        self.scope = scope
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        enabled = c.verdi(Bool.self, .enabled) ?? false
        clientId = c.tekst(.client_id) ?? ""
        authorizationEndpoint = c.verdi(String.self, .authorization_endpoint) ?? ""
        scope = c.verdi(String.self, .scope) ?? ""
    }
}

/// `GET /api/me` (det vi trenger).
public struct Bruker: Decodable, Sendable, Equatable {
    public var id: String
    public var username: String
    public var name: String
    public var usedBytes: Int64?
    public var quotaBytes: Int64?

    enum K: String, CodingKey { case id, username, name, used_bytes, quota_bytes }

    public init(id: String, username: String, name: String, usedBytes: Int64? = nil, quotaBytes: Int64? = nil) {
        self.id = id
        self.username = username
        self.name = name
        self.usedBytes = usedBytes
        self.quotaBytes = quotaBytes
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        id = c.tekst(.id) ?? ""
        username = c.verdi(String.self, .username) ?? ""
        let n = c.verdi(String.self, .name) ?? ""
        name = n.isEmpty ? username : n
        usedBytes = c.heltall(.used_bytes)
        quotaBytes = c.heltall(.quota_bytes)
    }
}

/// `POST /api/auth/login` og `POST /api/auth/skjold/app` → `{token, user}`.
public struct Innlogging: Decodable, Sendable {
    public var token: String
    public var user: Bruker?
}

// MARK: - Tolerant dekoding

extension KeyedDecodingContainer {
    /// Verdien, eller nil når den mangler, er null eller har feil type.
    func verdi<T: Decodable>(_ t: T.Type, _ k: Key) -> T? {
        guard let v = try? decodeIfPresent(t, forKey: k) else { return nil }
        return v
    }

    /// Tekst, eller et tall gjort om til tekst.
    func tekst(_ k: Key) -> String? {
        if let s = try? decode(String.self, forKey: k) { return s }
        if let i = try? decode(Int64.self, forKey: k) { return String(i) }
        return nil
    }

    /// Heltall fra tall, desimaltall, tekst med tall eller en ISO-dato (gir millisekunder).
    func heltall(_ k: Key) -> Int64? {
        if let i = try? decode(Int64.self, forKey: k) { return i }
        if let d = try? decode(Double.self, forKey: k), d.isFinite { return Int64(d) }
        if let s = try? decode(String.self, forKey: k) {
            if let i = Int64(s.trimmingCharacters(in: .whitespaces)) { return i }
            return Dato.millisekunder(iso: s)
        }
        return nil
    }
}

public enum Dato {
    /// ISO 8601 (med eller uten brøkdel av sekunder) → millisekunder siden 1970.
    public static func millisekunder(iso: String) -> Int64? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return Int64((d.timeIntervalSince1970 * 1000).rounded()) }
        f.formatOptions = [.withInternetDateTime]
        if let d = f.date(from: iso) { return Int64((d.timeIntervalSince1970 * 1000).rounded()) }
        return nil
    }

    public static func dato(ms: Int64) -> Date {
        Date(timeIntervalSince1970: TimeInterval(ms) / 1000)
    }

    public static func ms(_ d: Date) -> Int64 {
        Int64((d.timeIntervalSince1970 * 1000).rounded())
    }
}
