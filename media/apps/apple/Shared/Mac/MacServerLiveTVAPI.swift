#if os(macOS)
import Foundation

// API-et bak Innstillinger › Server › Direkte-TV på Mac (docs/API.md § Direkte-TV, web/src/api/livetv.ts `livetvApi.admin`
// og `livetvApi.recordings.settings`). Alle felt er valgfrie der eldre servere kan mangle dem.

// MARK: - Oversikten (GET /api/admin/livetv)

struct MSCLiveSource: Decodable, Sendable, Identifiable {
    var id: String
    var kind: String?
    var name: String
    var m3uUrl: String?
    var xmltvUrl: String?
    var userAgent: String?
    var enabled: Bool?
    var channelCount: Int?
    var enabledCount: Int?
    var lastError: String?

    var isOn: Bool { enabled ?? false }
}

struct MSCLiveChannel: Decodable, Sendable, Identifiable {
    struct Via: Decodable, Sendable {
        var relayId: String?
        var name: String?
        var kind: String?
        var own: Bool?
    }

    var id: String
    var sourceId: String?
    var sourceName: String?
    var presetId: String?
    var name: String
    var number: Int?
    var enabled: Bool?
    var group: String?
    var geoLabel: String?
    var kids: Bool?
    var color: String?
    var logoUrl: String?
    var logoBackground: String?
    var hasGuide: Bool?
    var streamError: String?
    var pluto: Bool?
    var via: Via?

    var isOn: Bool { enabled ?? false }
}

struct MSCWgTunnel: Decodable, Sendable {
    /// stoppet, starter, kjører, feil, mangler
    var state: String?
    var message: String?
    var handshakeAt: String?
    var startedAt: String?
    var restarts: Int?
    var log: [String]?
}

struct MSCWgInfo: Decodable, Sendable {
    var server: String?
    var endpoint: String?
    var addresses: [String]?
    var presharedKeySet: Bool?
    var tunnel: MSCWgTunnel?
}

/// En utgang kanaler kan hentes gjennom: «wireguard» (innebygd Proton VPN), «proxy» (Gluetun o.l.) eller «node».
struct MSCLiveRelay: Decodable, Sendable, Identifiable {
    var id: String
    var kind: String?
    var name: String
    var url: String?
    var tokenSet: Bool?
    var username: String?
    var passwordSet: Bool?
    var wireguard: MSCWgInfo?
    var country: String?
    var countryName: String?

    /// Eldre servere sender ikke typen: da er det en node.
    var relayKind: String { kind ?? "node" }
    var isVpn: Bool { relayKind == "proxy" || relayKind == "wireguard" }

    /// «Hytta (Sverige)», «Danmark (VPN)»: typen og landet bare når navnet ikke sier det selv (`relayLabel` på web).
    var label: String {
        var s = name
        if isVpn && name.range(of: "vpn|proton", options: [.regularExpression, .caseInsensitive]) == nil { s += " · VPN" }
        if let c = countryName, !name.contains(c) { s += " (\(c))" }
        return s
    }
}

struct MSCLiveRoutes: Decodable, Sendable {
    var groups: [String: String]?
    var sources: [String: String]?
    var channels: [String: String]?
}

struct MSCLiveOverview: Decodable, Sendable {
    struct Engine: Decodable, Sendable { var mode: String?; var ready: Bool? }
    struct Settings: Decodable, Sendable { var internalUrl: String?; var internalUrlDefault: String?; var svtApiKeySet: Bool? }
    struct Group: Decodable, Sendable, Identifiable { var id: String; var label: String }
    struct Status: Decodable, Sendable {
        struct Logos: Decodable, Sendable {
            struct Missing: Decodable, Sendable { var id: String?; var name: String }
            var withLogo: Int?
            var channels: Int?
            var missing: [Missing]?
        }
        struct Guide: Decodable, Sendable {
            var updatedAt: String?
            var programmes: Int?
            var withGuide: Int?
            var errors: [String]?
        }
        struct GuideTask: Decodable, Sendable {
            var state: String?
            var progress: Double?
            var lastRunAt: String?
            var lastStatus: String?
            var lastError: String?
        }
        var channels: Int?
        var jellyfinChannels: Int?
        var logos: Logos?
        var guide: Guide?
        var guideTask: GuideTask?
    }

    var engine: Engine?
    var settings: Settings?
    var relays: [MSCLiveRelay]?
    var routes: MSCLiveRoutes?
    var groups: [Group]?
    var sources: [MSCLiveSource]?
    var channels: [MSCLiveChannel]?
    var status: Status?

    var usesJellyfin: Bool { engine?.mode == "jellyfin" }
    var customSources: [MSCLiveSource] { (sources ?? []).filter { $0.kind == "m3u" } }
}

// MARK: - Test av kanal (POST /api/admin/livetv/channels/:id/test)

struct MSCLiveDiagnosis: Decodable, Sendable {
    struct Step: Decodable, Sendable { var label: String?; var ok: Bool?; var detail: String? }
    struct Variant: Decodable, Sendable {
        var bandwidth: Double?
        var resolution: String?
        var codecs: String?
        var audioOnly: Bool?
        var separateAudio: Bool?
        var chosen: Bool?
    }
    struct Audio: Decodable, Sendable { var name: String?; var language: String?; var chosen: Bool? }
    struct Playlist: Decodable, Sendable {
        var type: String?
        var mediaSequence: Int?
        var segments: Int?
        var discontinuities: Int?
    }
    struct Discontinuity: Decodable, Sendable {
        struct Part: Decodable, Sendable {
            var index: Int?
            var segments: Int?
            var seconds: Double?
            var format: String?
            var video: String?
            var audio: [String]?
        }
        var count: Int?
        var parts: [Part]?
        var differentCodecs: Bool?
    }
    struct Key: Decodable, Sendable {
        struct Attempt: Decodable, Sendable {
            var label: String?
            var status: Int?
            var bytes: Double?
            var ok: Bool?
            var error: String?
        }
        var method: String?
        var address: String?
        var iv: String?
        var attempts: [Attempt]?
        var works: String?
    }

    var ok: Bool?
    var source: String?
    var address: String?
    var steps: [Step]?
    var variants: [Variant]?
    var audioTracks: [Audio]?
    var hasVideo: Bool?
    var playlist: Playlist?
    var discontinuity: Discontinuity?
    var key: Key?
    var verdict: String?
}

/// «Jellyfin-veien» i testen. Serveren sender enten hele sjekken (med `verdict`) eller bare `{ error }`.
struct MSCJellyfinCheck: Decodable, Sendable {
    struct Tuner: Decodable, Sendable { var ok: Bool?; var detail: String? }
    struct Ffmpeg: Decodable, Sendable {
        var name: String?
        var at: String?
        var command: String?
        var input: String?
        var inputKind: String?
        var kind: String?
        var errorLines: [String]?
    }
    struct Hits: Decodable, Sendable { var feed: String?; var media: String?; var key: String? }
    var tuner: Tuner?
    var ffmpeg: Ffmpeg?
    var hits: Hits?
    var needsRefresh: Bool?
    var verdict: String?
    var error: String?
}

struct MSCChannelTest: Decodable, Sendable {
    struct Transcoding: Decodable, Sendable { var hwAccel: String?; var hwFallback: Bool? }
    struct Direct: Decodable, Sendable { var ok: Bool?; var codecs: [String]?; var reason: String? }
    struct Relay: Decodable, Sendable { var kind: String?; var name: String?; var countryName: String? }
    var ok: Bool
    var ms: Double?
    var error: String?
    var diagnosis: MSCLiveDiagnosis?
    var transcoding: Transcoding?
    var direct: Direct?
    var jellyfin: MSCJellyfinCheck?
    var relay: Relay?

    init(ok: Bool, error: String?) {
        self.ok = ok
        self.error = error
    }

    enum CodingKeys: String, CodingKey { case ok, ms, error, diagnosis, transcoding, direct, jellyfin, relay }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = c.value(.ok, false)
        ms = c.optional(.ms)
        error = c.optional(.error)
        diagnosis = c.optional(.diagnosis)
        transcoding = c.optional(.transcoding)
        direct = c.optional(.direct)
        jellyfin = c.optional(.jellyfin)
        relay = c.optional(.relay)
    }
}

// MARK: - Test av utgang (POST /api/admin/livetv/relays/:id/test)

struct MSCRelayTest: Decodable, Sendable {
    var ok: Bool?
    var node: String?
    var countryName: String?
    var homeName: String?
    var hosts: [String]?
    var svt: String?
    var kind: String?
    var dr: String?
    var warning: String?
    var tunnel: MSCWgTunnel?
    var error: String?
    var ms: Double?
}

// MARK: - Ferdige kanaler og Free-TV

struct MSCPreset: Decodable, Sendable, Identifiable {
    var id: String
    var name: String
    var number: Int?
    var geoLabel: String?
    var kids: Bool?
    var color: String?
    var guideNote: String?
    var sourceUrl: String?
    var termsNote: String?
    var added: Bool?
}

struct MSCPresetList: Decodable, Sendable {
    struct Group: Decodable, Sendable, Identifiable {
        var id: String
        var label: String
        var note: String?
        var channels: [MSCPreset]?
    }
    struct NotAvailable: Decodable, Sendable, Identifiable {
        var name: String
        var reason: String?
        var alternative: String?
        var id: String { name }
    }
    var groups: [Group]?
    var notAvailable: [NotAvailable]?
}

struct MSCFreeTvCountry: Decodable, Sendable, Identifiable {
    var id: String
    var name: String
    var guide: Bool?
    var added: Bool?
    var pluto: Bool?
}

private struct MSCLiveRefresh: Decodable {
    var errors: [String]?
    var overview: MSCLiveOverview
}

private struct MSCIdsBody: Encodable { var ids: [String] }
private struct MSCPresetIdsBody: Encodable { var presetIds: [String] }

// MARK: - Opptak (GET/PATCH /api/admin/livetv/dvr)

struct MSCDvrSettings: Decodable, Sendable {
    struct SeriesFolder: Decodable, Sendable, Identifiable {
        var library: String
        var folder: String
        var id: String { folder }
    }
    struct Status: Decodable, Sendable {
        struct Disk: Decodable, Sendable { var free: Double?; var total: Double?; var used: Double? }
        struct Estimate: Decodable, Sendable {
            var hours: Double?
            var compress: String?
            var uncompressedHours: Double?
        }
        struct Compression: Decodable, Sendable {
            struct Running: Decodable, Sendable { var title: String?; var progress: Double? }
            var customMin: Double?
            var customMax: Double?
            var codecUsed: String?
            var encoder: String?
            var hardware: String?
            var hardwareProblem: String?
            var queued: Int?
            var running: Running?
        }
        var folder: String?
        var folderFallback: Bool?
        var folderProblem: String?
        var disk: Disk?
        var comskip: Bool?
        var recordingNow: Int?
        var scheduled: Int?
        var failedRecently: Int?
        var estimate: Estimate?
        var compression: Compression?
    }

    var folder: String?
    var prePad: Int?
    var postPad: Int?
    var commercials: String?
    var quality: String?
    var maxConcurrent: Int?
    var compress: String?
    var compressMbPerHour: Double?
    var compressCodec: String?
    var status: Status?
    var seriesFolders: [SeriesFolder]?
}

// MARK: - Kallene

extension APIClient {
    func mscLiveOverview() async throws -> MSCLiveOverview { try await get("/api/admin/livetv") }

    func mscLivePresets() async throws -> MSCPresetList { try await get("/api/admin/livetv/presets") }

    func mscLiveAddPresets(_ ids: [String]) async throws -> MSCLiveOverview {
        try await send("POST", "/api/admin/livetv/presets", body: MSCPresetIdsBody(presetIds: ids))
    }

    /// `internalUrl` og/eller `svtApiKey`.
    func mscLiveSettings(_ patch: [String: MSCJSON]) async throws -> MSCLiveOverview {
        try await send("PATCH", "/api/admin/livetv/settings", body: patch)
    }

    func mscLiveAddSource(_ body: [String: MSCJSON]) async throws -> MSCLiveOverview {
        try await send("POST", "/api/admin/livetv/sources", body: body)
    }

    func mscLiveFreeTv() async throws -> [MSCFreeTvCountry] { try await get("/api/admin/livetv/freetv") }

    func mscLiveAddFreeTv(_ country: String) async throws -> MSCLiveOverview {
        let body: [String: MSCJSON] = ["country": .string(country)]
        return try await send("POST", "/api/admin/livetv/freetv", body: body)
    }

    func mscLivePatchSource(_ id: String, _ patch: [String: MSCJSON]) async throws -> MSCLiveOverview {
        try await send("PATCH", "/api/admin/livetv/sources/\(APIClient.pathComponent(id))", body: patch)
    }

    func mscLiveReloadSource(_ id: String) async throws -> MSCLiveOverview {
        try await send("POST", "/api/admin/livetv/sources/\(APIClient.pathComponent(id))/reload")
    }

    func mscLiveDeleteSource(_ id: String) async throws -> MSCLiveOverview {
        try await send("DELETE", "/api/admin/livetv/sources/\(APIClient.pathComponent(id))")
    }

    func mscLivePatchChannel(_ id: String, _ patch: [String: MSCJSON]) async throws -> MSCLiveOverview {
        try await send("PATCH", "/api/admin/livetv/channels/\(APIClient.pathComponent(id))", body: patch)
    }

    func mscLiveDeleteChannel(_ id: String) async throws -> MSCLiveOverview {
        try await send("DELETE", "/api/admin/livetv/channels/\(APIClient.pathComponent(id))")
    }

    func mscLiveOrder(_ ids: [String]) async throws -> MSCLiveOverview {
        try await send("PUT", "/api/admin/livetv/channels/order", body: MSCIdsBody(ids: ids))
    }

    func mscLiveTestChannel(_ id: String) async throws -> MSCChannelTest {
        try await send("POST", "/api/admin/livetv/channels/\(APIClient.pathComponent(id))/test")
    }

    func mscLiveRefreshLogos() async throws -> MSCLiveOverview {
        try await send("POST", "/api/admin/livetv/logos/refresh")
    }

    /// «Oppdater tablå nå»: feilene og den nye oversikten.
    func mscLiveRefresh() async throws -> ([String], MSCLiveOverview) {
        let r: MSCLiveRefresh = try await send("POST", "/api/admin/livetv/refresh")
        return (r.errors ?? [], r.overview)
    }

    func mscLiveAddRelay(_ body: [String: MSCJSON]) async throws -> MSCLiveOverview {
        try await send("POST", "/api/admin/livetv/relays", body: body)
    }

    func mscLivePatchRelay(_ id: String, _ body: [String: MSCJSON]) async throws -> MSCLiveOverview {
        try await send("PATCH", "/api/admin/livetv/relays/\(APIClient.pathComponent(id))", body: body)
    }

    func mscLiveDeleteRelay(_ id: String) async throws -> MSCLiveOverview {
        try await send("DELETE", "/api/admin/livetv/relays/\(APIClient.pathComponent(id))")
    }

    func mscLiveTestRelay(_ id: String) async throws -> MSCRelayTest {
        try await send("POST", "/api/admin/livetv/relays/\(APIClient.pathComponent(id))/test")
    }

    /// `kind` = group, source eller channel; `relayId` = utgangen, «direkte» (bare kanal) eller nil (arv).
    func mscLiveRoute(_ kind: String, _ key: String, _ relayId: String?) async throws -> MSCLiveOverview {
        let body: [String: MSCJSON] = ["kind": .string(kind), "key": .string(key), "relayId": .optional(relayId)]
        return try await send("PUT", "/api/admin/livetv/routes", body: body)
    }

    func mscDvrSettings() async throws -> MSCDvrSettings { try await get("/api/admin/livetv/dvr") }

    func mscSaveDvrSettings(_ patch: [String: MSCJSON]) async throws -> MSCDvrSettings {
        try await send("PATCH", "/api/admin/livetv/dvr", body: patch)
    }
}
#endif
