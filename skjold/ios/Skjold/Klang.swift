import Foundation
import Security

// Skjold Klang (github.com/SebastianKristo/skjold-klang): musikkserveren som samler Navidrome, Jellyfin og Plex,
// og som har podkastene (Apple, NRK, Podme) med abonnementer og fremdrift. Skjold-appen bruker Klang som kilde når du
// har logget inn: samme bibliotek, spillelister, podkaster og «fortsett der du slapp» som i Klang-appen.
// Avspillingen går fortsatt til Skjold-enhetene og Lyrion-spillerne: strømmeadressen er Klangs egen
// (/api/stream/<id>?t=<token>), som Lyrion henter selv. Innloggingen (token) ligger i Nøkkelringen på telefonen.
//
// Delt oppsett: logger du inn her, får Skjold-enheten adressen og innloggingen (POST /api/musikk), så Podme og
// resten virker der også. Er du ikke logget inn, henter appen adressen og en innlogging fra Skjold-enheten
// (POST /api/musikk/app, bare på hjemmenettet). Enheten har den fra Skjold Cloud (samme konto) eller fra en annen
// telefon. Da står det «Hentet automatisk fra <enhet>» i kontomenyen.

nonisolated struct KlangTrack: Sendable, Hashable, Identifiable {
    var id = "", title = "", artist = "", album = "", albumId = "", artistId = "", coverId = ""
    var durationMs = 0

    init?(_ d: [String: Any]) {
        id = KlangAPI.str(d, "id")
        guard !id.isEmpty else { return nil }
        title = KlangAPI.str(d, "title"); artist = KlangAPI.str(d, "artist"); album = KlangAPI.str(d, "album")
        albumId = KlangAPI.str(d, "albumId"); artistId = KlangAPI.str(d, "artistId"); coverId = KlangAPI.str(d, "coverId")
        durationMs = KlangAPI.int(d, "durationMs")
    }
}

nonisolated struct KlangAlbum: Sendable, Hashable, Identifiable {
    var id = "", title = "", artist = "", artistId = "", coverId = ""
    var year = 0, trackCount = 0

    init?(_ d: [String: Any]) {
        id = KlangAPI.str(d, "id")
        guard !id.isEmpty else { return nil }
        title = KlangAPI.str(d, "title"); artist = KlangAPI.str(d, "artist"); artistId = KlangAPI.str(d, "artistId")
        coverId = KlangAPI.str(d, "coverId"); year = KlangAPI.int(d, "year"); trackCount = KlangAPI.int(d, "trackCount")
    }
}

nonisolated struct KlangPlaylist: Sendable, Hashable, Identifiable {
    var id = "", name = "", coverId = ""
    var trackCount = 0

    init?(_ d: [String: Any]) {
        id = KlangAPI.str(d, "id")
        guard !id.isEmpty else { return nil }
        name = KlangAPI.str(d, "name"); coverId = KlangAPI.str(d, "coverId"); trackCount = KlangAPI.int(d, "trackCount")
    }
}

nonisolated struct KlangArtist: Sendable, Hashable, Identifiable {
    var id = "", name = "", coverId = ""

    init?(_ d: [String: Any]) {
        id = KlangAPI.str(d, "id")
        name = KlangAPI.str(d, "name")
        guard !id.isEmpty, !name.isEmpty else { return nil }
        coverId = KlangAPI.str(d, "coverId")
    }
}

nonisolated struct KlangShow: Sendable, Hashable, Identifiable {
    var feedUrl = "", title = "", author = "", image = "", provider = ""
    var unplayed = 0
    var id: String { feedUrl }

    init?(_ d: [String: Any]) {
        feedUrl = KlangAPI.str(d, "feedUrl")
        guard !feedUrl.isEmpty else { return nil }
        title = KlangAPI.str(d, "title"); author = KlangAPI.str(d, "author"); image = KlangAPI.str(d, "image")
        provider = KlangAPI.str(d, "provider"); unplayed = KlangAPI.int(d, "unplayed")
    }
}

nonisolated struct KlangEpisode: Sendable, Hashable, Identifiable {
    var guid = "", feedUrl = "", title = "", description = "", publishedAt = "", audioUrl = "", image = "", show = ""
    var durationSec = 0, positionSec = 0
    var completed = false
    var id: String { guid }

    init?(_ d: [String: Any]) {
        guid = KlangAPI.str(d, "guid")
        audioUrl = KlangAPI.str(d, "audioUrl")
        guard !guid.isEmpty, !audioUrl.isEmpty else { return nil }
        feedUrl = KlangAPI.str(d, "feedUrl"); title = KlangAPI.str(d, "title"); publishedAt = KlangAPI.str(d, "publishedAt")
        description = KlangAPI.str(d, "description"); image = KlangAPI.str(d, "image"); show = KlangAPI.str(d, "show")
        durationSec = KlangAPI.int(d, "durationSec")
        if let p = d["progress"] as? [String: Any] {
            positionSec = KlangAPI.int(p, "positionSec"); completed = (p["completed"] as? Bool) ?? false
            if durationSec == 0 { durationSec = KlangAPI.int(p, "durationSec") }
        }
    }

    /// Fremdriften fra feed-svaret (progress[guid]) når episoden selv ikke har den.
    mutating func merge(_ p: [String: Any]?) {
        guard let p else { return }
        positionSec = KlangAPI.int(p, "positionSec"); completed = (p["completed"] as? Bool) ?? false
    }
}

nonisolated struct KlangHome: Sendable {
    var quick: [KlangTrack] = [], jump: [KlangAlbum] = [], recent: [KlangAlbum] = [], most: [KlangAlbum] = []
    var random: [KlangAlbum] = [], liked: [KlangAlbum] = [], playlists: [KlangPlaylist] = [], artists: [KlangArtist] = []
}

nonisolated struct KlangErr: Error, Sendable {
    var msg: String
    var status = 0
}

/// Nøkkelringen (generisk passord) for innloggingene. Verdien logges aldri.
nonisolated enum Nokkelring {
    static let tjeneste = "no.kristo.skjold.musikk"

    private static func sporring(_ konto: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: tjeneste, kSecAttrAccount as String: konto]
    }
    static func les(_ konto: String) -> String? {
        var q = sporring(konto)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var ut: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &ut) == errSecSuccess, let d = ut as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    @discardableResult
    static func skriv(_ verdi: String, _ konto: String) -> Bool {
        slett(konto)
        var q = sporring(konto)
        q[kSecValueData as String] = Data(verdi.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }
    static func slett(_ konto: String) {
        SecItemDelete(sporring(konto) as CFDictionary)
    }
}

/// Tokenet i minnet, så Nøkkelringen ikke leses for hver strømme- og bildeadresse.
nonisolated final class KlangHemmelighet: @unchecked Sendable {
    static let shared = KlangHemmelighet()
    private let lock = NSLock()
    private var verdi: String? = nil
    func hent() -> String {
        lock.lock(); defer { lock.unlock() }
        if let verdi { return verdi }
        let v = Nokkelring.les(KlangAPI.tokenKey) ?? ""
        verdi = v
        return v
    }
    func sett(_ v: String?) {
        lock.lock(); defer { lock.unlock() }
        if let v, !v.isEmpty { Nokkelring.skriv(v, KlangAPI.tokenKey); verdi = v } else { Nokkelring.slett(KlangAPI.tokenKey); verdi = "" }
    }
}

nonisolated enum KlangAPI {
    /// tokenKey er kontonavnet i Nøkkelringen (og den gamle UserDefaults-nøkkelen som flyttes dit).
    /// signedInKey er bare et flagg ("1") som visningene følger med på; tokenet står aldri i UserDefaults.
    static let urlKey = "skjold-klang-url", tokenKey = "skjold-klang-token", userKey = "skjold-klang-user"
    static let signedInKey = "skjold-klang-inne", kildeKey = "skjold-klang-kilde"

    static var base: String { UserDefaults.standard.string(forKey: urlKey) ?? "" }
    static var token: String { KlangHemmelighet.shared.hent() }
    static var ready: Bool { !base.isEmpty && !token.isEmpty }
    /// «Hentet automatisk fra Stue» når innloggingen kom fra en Skjold-enhet, ellers tom.
    static var kilde: String { UserDefaults.standard.string(forKey: kildeKey) ?? "" }

    /// Tokenet fra eldre versjoner (UserDefaults) flyttes til Nøkkelringen. Kalles ved oppstart.
    static func migrer() {
        let d = UserDefaults.standard
        if let gammel = d.string(forKey: tokenKey), !gammel.isEmpty {
            KlangHemmelighet.shared.sett(gammel)
            d.removeObject(forKey: tokenKey)
        }
        let inne = ready ? "1" : ""
        if (d.string(forKey: signedInKey) ?? "") != inne { d.set(inne, forKey: signedInKey) }
    }

    /// Lagre en innlogging: adressen og navnet i UserDefaults, tokenet i Nøkkelringen.
    static func lagre(url: String, token t: String, user: String, kilde k: String) {
        let d = UserDefaults.standard
        KlangHemmelighet.shared.sett(t)
        d.set(url, forKey: urlKey); d.set(user, forKey: userKey); d.set(k, forKey: kildeKey)
        d.set("1", forKey: signedInKey)
    }

    static func str(_ d: [String: Any], _ k: String) -> String {
        if let s = d[k] as? String { return s }
        if let n = d[k] as? NSNumber { return n.stringValue }
        return ""
    }
    static func int(_ d: [String: Any], _ k: String) -> Int {
        if let n = d[k] as? NSNumber { return n.intValue }
        if let s = d[k] as? String { return Int(Double(s) ?? 0) }
        return 0
    }

    /// «klang.example.no» → «https://klang.example.no», «10.0.0.5» → «http://10.0.0.5:4747».
    static func normalize(_ s: String) -> String {
        var u = s.trimmingCharacters(in: .whitespacesAndNewlines)
        while u.hasSuffix("/") { u.removeLast() }
        if u.isEmpty { return u }
        if !u.lowercased().hasPrefix("http") {
            let host = u.split(separator: "/").first.map(String.init) ?? u
            let lan = host.first?.isNumber == true || host.hasSuffix(".local") || !host.contains(".")
            u = (lan ? "http://" : "https://") + u
            if lan && !host.contains(":") { u += ":4747" }
        }
        return u
    }

    // MARK: Innlogging

    enum Login: Sendable { case ok(String), twoFactor }

    static func login(_ server: String, user: String, password: String, code: String = "") async -> Result<Login, KlangErr> {
        let b = normalize(server)
        guard let url = URL(string: b + "/api/auth/login") else { return .failure(KlangErr(msg: "Ugyldig adresse")) }
        var body: [String: Any] = ["password": password, "device": "Skjold iOS"]
        if !user.trimmingCharacters(in: .whitespaces).isEmpty { body["username"] = user.trimmingCharacters(in: .whitespaces) }
        if !code.trimmingCharacters(in: .whitespaces).isEmpty { body["code"] = code.trimmingCharacters(in: .whitespaces) }
        guard let r = await Net.data(url, method: "POST", body: try? JSONSerialization.data(withJSONObject: body), timeout: 10) else {
            return .failure(KlangErr(msg: "Fikk ikke kontakt med \(b). Sjekk adressen og at Klang-serveren kjører."))
        }
        let j = (try? JSONSerialization.jsonObject(with: r.0)) as? [String: Any] ?? [:]
        guard r.1 < 300 else { return .failure(KlangErr(msg: (j["error"] as? String) ?? "Innloggingen feilet (\(r.1))", status: r.1)) }
        if (j["twoFactor"] as? Bool) == true { return .success(.twoFactor) }
        let t = str(j, "token")
        guard !t.isEmpty else { return .failure(KlangErr(msg: "Serveren ga ingen nøkkel tilbake")) }
        let u = j["user"] as? [String: Any] ?? [:]
        let name = str(u, "displayName").isEmpty ? str(u, "username") : str(u, "displayName")
        lagre(url: b, token: t, user: name, kilde: "")
        return .success(.ok(name))
    }

    static func logout() {
        KlangHemmelighet.shared.sett(nil)
        let d = UserDefaults.standard
        d.removeObject(forKey: userKey); d.removeObject(forKey: kildeKey); d.set("", forKey: signedInKey)
    }

    // MARK: Delt oppsett med Skjold-enheten

    /// Er dette en adresse på hjemmenettet (ikke reléet via Skjold-hjem)? Innlogginger sendes bare dit.
    static func lokal(_ host: String) -> Bool { !host.contains("://") }

    /// Hent adressen og en innlogging fra Skjold-enheten. Gir enhetens navn når det virket.
    static func fraEnhet(_ host: String) async -> String? {
        guard lokal(host), let url = Net.url(host, "/api/musikk/app"),
              let r = await Net.data(url, method: "POST", body: try? JSONSerialization.data(withJSONObject: ["navn": "Skjold-appen"]), timeout: 15),
              r.1 == 200, let j = (try? JSONSerialization.jsonObject(with: r.0)) as? [String: Any] else { return nil }
        let t = str(j, "token")
        guard !t.isEmpty else { return nil }
        let enhet = str(j, "enhet").isEmpty ? "Skjold-enheten" : str(j, "enhet")
        // Den offentlige adressen virker også borte fra hjemmet; LAN-adressen er reserve.
        for kand in [str(j, "url"), str(j, "lan")].map({ normalize($0) }) where !kand.isEmpty {
            guard let me = URL(string: kand + "/api/me"),
                  let svar = await Net.data(me, timeout: 6, headers: ["Authorization": "Bearer " + t]), svar.1 == 200 else { continue }
            let u = (try? JSONSerialization.jsonObject(with: svar.0)) as? [String: Any] ?? [:]
            let name = str(u, "displayName").isEmpty ? str(u, "username") : str(u, "displayName")
            lagre(url: kand, token: t, user: name, kilde: "Hentet automatisk fra " + enhet + (str(j, "kilde") == "skjold-cloud" ? " (Skjold Cloud)" : ""))
            return enhet
        }
        return nil
    }

    /// Gi Skjold-enheten innloggingen fra appen når den ikke har funnet Musikk selv (deles med de andre enhetene).
    static func delMedEnhet(_ host: String) async {
        guard ready, kilde.isEmpty, lokal(host), let st = Net.url(host, "/api/musikk"),
              let r = await Net.data(st, timeout: 6), r.1 == 200,
              let j = (try? JSONSerialization.jsonObject(with: r.0)) as? [String: Any],
              (j["available"] as? Bool) == true, (j["koblet"] as? Bool) != true else { return }
        _ = await Net.data(st, method: "POST", body: try? JSONSerialization.data(withJSONObject: ["url": base, "token": token, "fra": "app"]), timeout: 10)
    }

    // MARK: Kall

    static func call(_ path: String, method: String = "GET", body: [String: Any]? = nil, timeout: TimeInterval = 15) async -> Result<Any, KlangErr> {
        guard ready, let url = URL(string: base + path) else { return .failure(KlangErr(msg: "Ikke logget inn på Skjold Musikk", status: 401)) }
        let data = body.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        guard let r = await Net.data(url, method: method, body: data, timeout: timeout, headers: ["Authorization": "Bearer " + token]) else {
            return .failure(KlangErr(msg: "Fikk ikke kontakt med Skjold Musikk"))
        }
        let empty: Any = [String: Any]()
        let j: Any = r.0.isEmpty ? empty : ((try? JSONSerialization.jsonObject(with: r.0)) ?? empty)
        if r.1 == 401 {
            logout()
            return .failure(KlangErr(msg: "Logget ut av Skjold Musikk. Logg inn på nytt.", status: 401))
        }
        guard r.1 < 300 else { return .failure(KlangErr(msg: ((j as? [String: Any])?["error"] as? String) ?? "Skjold Musikk svarte \(r.1)", status: r.1)) }
        return .success(j)
    }

    private static func obj(_ path: String) async -> Result<[String: Any], KlangErr> {
        await call(path).map { ($0 as? [String: Any]) ?? [:] }
    }
    private static func list<T>(_ d: [String: Any], _ k: String, _ f: ([String: Any]) -> T?) -> [T] {
        ((d[k] as? [[String: Any]]) ?? []).compactMap(f)
    }
    private static func q(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }

    static func home() async -> Result<KlangHome, KlangErr> {
        await obj("/api/home").map { d in
            KlangHome(quick: list(d, "quickTracks", KlangTrack.init), jump: list(d, "jumpBackIn", KlangAlbum.init),
                      recent: list(d, "recentlyAdded", KlangAlbum.init), most: list(d, "mostPlayed", KlangAlbum.init),
                      random: list(d, "random", KlangAlbum.init), liked: list(d, "likedAlbums", KlangAlbum.init),
                      playlists: list(d, "playlists", KlangPlaylist.init), artists: list(d, "favoriteArtists", KlangArtist.init))
        }
    }

    static func playlists() async -> Result<[KlangPlaylist], KlangErr> {
        await obj("/api/playlists").map { list($0, "playlists", KlangPlaylist.init) }
    }

    static func search(_ text: String) async -> Result<(tracks: [KlangTrack], albums: [KlangAlbum], artists: [KlangArtist]), KlangErr> {
        await obj("/api/search?remote=false&q=" + q(text)).map { d in
            (list(d, "tracks", KlangTrack.init), list(d, "albums", KlangAlbum.init), list(d, "artists", KlangArtist.init))
        }
    }

    /// Album eller spilleliste: tittel, undertittel, omslag og sangene.
    static func album(_ id: String) async -> Result<(KlangAlbum?, [KlangTrack]), KlangErr> {
        await obj("/api/albums/" + q(id)).map { (KlangAlbum($0), list($0, "tracks", KlangTrack.init)) }
    }
    static func playlist(_ id: String) async -> Result<(KlangPlaylist?, [KlangTrack]), KlangErr> {
        await obj("/api/playlists/" + q(id)).map { (KlangPlaylist($0), list($0, "tracks", KlangTrack.init)) }
    }
    static func artist(_ id: String) async -> Result<(KlangArtist?, [KlangAlbum]), KlangErr> {
        await obj("/api/artists/" + q(id) + "?fast=1").map { (KlangArtist($0), list($0, "albums", KlangAlbum.init)) }
    }
    static func favorites() async -> Result<[KlangTrack], KlangErr> {
        await obj("/api/favorites").map { list($0, "tracks", KlangTrack.init) }
    }

    // MARK: Podkaster

    static func podcasts() async -> Result<(shows: [KlangShow], latest: [KlangEpisode], inProgress: [KlangEpisode], podmeError: String), KlangErr> {
        await obj("/api/podcasts").map { d in
            (list(d, "shows", KlangShow.init), list(d, "latest", KlangEpisode.init), list(d, "inProgress", KlangEpisode.init), str(d, "podmeError"))
        }
    }
    static func podcastTop() async -> Result<[KlangShow], KlangErr> {
        await obj("/api/podcasts/top?country=no").map { list($0, "shows", KlangShow.init) }
    }
    static func podcastSearch(_ text: String) async -> Result<[KlangShow], KlangErr> {
        await obj("/api/podcasts/search?q=" + q(text)).map { list($0, "shows", KlangShow.init) }
    }
    static func feed(_ feedUrl: String) async -> Result<(show: KlangShow?, episodes: [KlangEpisode], subscribed: Bool), KlangErr> {
        await obj("/api/podcasts/feed?url=" + q(feedUrl)).map { d in
            let prog = d["progress"] as? [String: Any] ?? [:]
            let eps = list(d, "episodes", KlangEpisode.init).map { e -> KlangEpisode in
                var x = e
                if x.show.isEmpty { x.show = str(d, "title") }
                x.merge(prog[e.guid] as? [String: Any])
                return x
            }
            return (KlangShow(d), eps, (d["subscribed"] as? Bool) ?? false)
        }
    }
    static func subscribe(_ feedUrl: String, _ on: Bool) async -> Bool {
        let r = on ? await call("/api/podcasts", method: "POST", body: ["feedUrl": feedUrl])
                   : await call("/api/podcasts?url=" + q(feedUrl), method: "DELETE")
        if case .success = r { return true }
        return false
    }
    static func saveProgress(_ e: KlangEpisode, pos: Int, dur: Int, completed: Bool? = nil) async {
        var b: [String: Any] = ["guid": e.guid, "feedUrl": e.feedUrl, "positionSec": max(0, pos)]
        if dur > 0 { b["durationSec"] = dur }
        if let completed { b["completed"] = completed }
        _ = await call("/api/podcasts/progress", method: "PUT", body: b, timeout: 8)
    }

    /// Avspilling til Recap og «Mest spilt» (og scrobbling til kilden når halve sangen er hørt).
    static func reportPlay(id: String, title: String, artist: String, album: String, durSec: Int, playedMs: Int) async {
        guard !id.isEmpty, !title.isEmpty else { return }
        _ = await call("/api/plays", method: "POST", body: ["trackId": id, "title": title, "artist": artist.isEmpty ? "Ukjent" : artist,
                                                            "album": album, "durationMs": durSec * 1000, "playedMs": max(0, playedMs)], timeout: 8)
    }

    /// Stabil kort id (samme fra gang til gang, i motsetning til hashValue).
    static func stableId(_ s: String) -> String {
        var h: UInt64 = 5381
        for b in s.utf8 { h = (h &* 33) ^ UInt64(b) }
        return String(h, radix: 36)
    }

    // MARK: Adresser (token i adressen, for Lyrion og bilder)

    static func streamURL(_ id: String) -> String {
        base + "/api/stream/" + q(id) + "?t=" + q(token)
    }
    static func coverURL(_ coverId: String, size: Int = 300) -> URL? {
        guard !coverId.isEmpty else { return nil }
        if coverId.lowercased().hasPrefix("http") {
            // Podkast- og YouTube-bilder går via Klang (riktig størrelse, husket der)
            if coverId.range(of: "mzstatic.com|googleusercontent.com|ggpht.com|ytimg.com", options: .regularExpression) != nil {
                return URL(string: base + "/api/img?u=" + q(coverId) + "&s=\(size)&t=" + q(token))
            }
            return URL(string: coverId)
        }
        return URL(string: base + "/api/cover/" + q(coverId) + "?size=\(size)&t=" + q(token))
    }
    /// Podme- og NRK-lyd er relative adresser på Klang-serveren.
    static func absolute(_ u: String) -> String {
        guard u.hasPrefix("/") else { return u }
        return base + u + (u.contains("?") ? "&" : "?") + "t=" + q(token)
    }
}

extension KlangTrack {
    /// Som spor i Skjold-køen: strømmen fra Klang, omslaget som adresse.
    var appTrack: Track {
        Track(t: title, artist: artist, album: album, dur: durationMs / 1000, id: id,
              cover: KlangAPI.coverURL(coverId, size: 600)?.absoluteString ?? "", stream: KlangAPI.streamURL(id))
    }
}

/// Det som spilles fra Klang nå (for Recap og podkastfremdrift).
@MainActor final class KlangNow {
    static let shared = KlangNow()
    var track: Track? = nil
    var since = Date()
    var episode: KlangEpisode? = nil
    var watch: Task<Void, Never>? = nil
}

/// Enhetene appen allerede har provd delt oppsett mot i denne økten (ikke spør på nytt hvert sekund).
@MainActor enum KlangAuto {
    static var provd: Set<String> = []
}

extension AppModel {
    /// Delt oppsett med Skjold-enheten (kalles når appen kobler til en enhet): ikke logget inn → hent innloggingen
    /// fra enheten; logget inn selv → gi den til enheten hvis den ikke har funnet Musikk.
    func klangDeltOppsett(_ host: String) {
        guard live, KlangAPI.lokal(host), !KlangAuto.provd.contains(host) else { return }
        KlangAuto.provd.insert(host)
        Task { [weak self] in
            if KlangAPI.ready {
                await KlangAPI.delMedEnhet(host)
            } else if let enhet = await KlangAPI.fraEnhet(host) {
                self?.showNotice("Skjold Musikk er satt opp fra " + enhet)
            } else {
                KlangAuto.provd.remove(host)   // prøv igjen neste gang (f.eks. når enheten har funnet Musikk)
            }
        }
    }

    /// Spill sanger fra Klang i det aktive rommet (Skjold-enhet eller Lyrion-spiller).
    func klangPlay(_ list: [KlangTrack], _ i: Int, shuffled: Bool = false) {
        guard live, activeHost != nil || actLyrionOnly else {
            Haptics.warning(); showNotice("Koble til en Skjold-enhet for å spille"); return
        }
        guard list.indices.contains(i) else { return }
        var tracks = list.map(\.appTrack)
        var start = i
        if shuffled { tracks.shuffle(); start = 0 }
        Haptics.thump()
        lib = "klang"
        playLib(tracks, start, keepOpen: true)
    }

    /// Kalles fra playLib: rapporter forrige Klang-sang (hvor lenge den spilte) og husk den nye.
    func klangNoteSwitch(to tr: Track?) {
        let n = KlangNow.shared
        if let prev = n.track {
            let ms = Int(Date().timeIntervalSince(n.since) * 1000)
            let dur = prev.dur * 1000
            let (id, t, ar, al, d) = (prev.id, prev.t, prev.artist, prev.album, prev.dur)
            let played = dur > 0 ? min(ms, dur) : ms
            Task { await KlangAPI.reportPlay(id: id, title: t, artist: ar, album: al, durSec: d, playedMs: played) }
        }
        n.track = (tr != nil && lib == "klang" && KlangAPI.ready) ? tr : nil
        n.since = Date()
    }

    /// Spill en podkastepisode fra Klang via Skjold (fortsetter der du slapp i Klang), og lagre fremdriften i Klang.
    func klangPlayEpisode(_ e: KlangEpisode, restart: Bool = false) {
        var p = PodEpisode()
        p.id = "klang-" + KlangAPI.stableId(e.guid)
        p.url = KlangAPI.absolute(e.audioUrl)
        p.title = e.title; p.show = e.show; p.image = e.image.isEmpty ? "" : (KlangAPI.coverURL(e.image, size: 600)?.absoluteString ?? e.image)
        p.duration = e.durationSec
        let start = restart || e.completed ? 0 : e.positionSec
        klangNoteSwitch(to: nil)
        playPod(p, restart: restart, start: start)
        let n = KlangNow.shared
        n.episode = e
        n.watch?.cancel()
        n.watch = Task { [weak self] in
            var lastPos = -1
            var misses = 0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(15))
                guard let self, !Task.isCancelled else { return }
                let same = self.dev?.title == e.title || self.np.t == e.title || self.np.s.contains(e.title)
                if !same { misses += 1; if misses > 3 { return } else { continue } }   // noe annet spilles: stopp
                misses = 0
                guard self.playing, let pos = self.pos, pos > 0, pos != lastPos else { continue }
                lastPos = pos
                let dur = self.duration > 0 ? self.duration : e.durationSec
                await KlangAPI.saveProgress(e, pos: pos, dur: dur, completed: dur > 0 && pos >= dur - 60 ? true : nil)
            }
        }
    }
}
