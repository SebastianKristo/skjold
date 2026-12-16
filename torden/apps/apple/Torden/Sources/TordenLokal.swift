import Foundation
import JavaScriptCore

/* ---------------- Skjold Torden: værlaget i appen (uten server) ---------------- */
// Uten innlogging bruker appen ingen Torden-server. Da kjører den de samme modulene som serveren (torden/src: hent, kilder,
// met, varsel, vaer, vaerappen, steder, bad …) i JavaScriptCore, og svarer på de samme /api-rutene med den samme JSON-en
// (Torden/Lokal/lokal.js). Resten av appen merker ingen forskjell. Kallene går rett til MET Norway og Open-Meteo med
// Tordens User-Agent, cache etter Expires og If-Modified-Since (src/hent.js). Stedene og valgene lagres i UserDefaults,
// cachen i en fil under Caches.
//
// All JavaScript kjøres på én seriell kø. Nettkallene gjøres med URLSession og svares tilbake på den samme køen.

final class TordenLokal: @unchecked Sendable {
    static let delt = TordenLokal()

    /// Modulene fra torden/src som appen har med seg (project.yml). Bare disse kan lastes.
    private static let moduler: Set<String> = ["hent", "tid", "met", "varsel", "kilder", "sammenligning", "nordlys", "vaerside", "vaer", "vaerappen", "steder", "bad"]
    private static let lagerPrefiks = "torden.lokal."

    private let ko = DispatchQueue(label: "no.kristo.skjold.torden.lokal", qos: .userInitiated)
    private var ctx: JSContext?
    private var nr: Int32 = 0
    private var ventende: [Int32: CheckedContinuation<(Int, Data), Error>] = [:]

    private var cache: [String: String] = [:]
    private var cacheLastet = false
    private var lagrerCache = false

    private let nett: URLSession = {
        let c = URLSessionConfiguration.default
        // Cachen styres av src/hent.js (Expires og If-Modified-Since), så URLSession skal ikke ha sin egen.
        c.urlCache = nil
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.waitsForConnectivity = false
        return URLSession(configuration: c)
    }()

    private var cacheFil: URL? {
        guard let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        return d.appendingPathComponent("torden-lokal-cache.json")
    }

    // ── kallet fra TordenAPI ──────────────────────────────────────────────────

    /// Svarer på ett /api-kall. Gir statuskoden og JSON-kroppen.
    func kall(_ metode: String, _ sti: String, query: [String: String], kropp: Data?) async throws -> (Int, Data) {
        let q = (try? JSONSerialization.data(withJSONObject: query)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        let k = kropp.flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        return try await withCheckedThrowingContinuation { (fortsett: CheckedContinuation<(Int, Data), Error>) in
            ko.async {
                guard let ctx = self.klargjor(), let rute = ctx.objectForKeyedSubscript("__rute"), !rute.isUndefined else {
                    fortsett.resume(throwing: TordenFeil(melding: "Værlaget i appen startet ikke."))
                    return
                }
                self.nr &+= 1
                let id = self.nr
                self.ventende[id] = fortsett
                rute.call(withArguments: [id, metode, sti, q, k])
                // Sikkerhetsnett: et kall som aldri får svar, gir feil etter et minutt.
                self.ko.asyncAfter(deadline: .now() + 60) {
                    self.ventende.removeValue(forKey: id)?.resume(throwing: TordenFeil(melding: "Kildene svarte ikke i tide. Prøv igjen."))
                }
            }
        }
    }

    // ── oppstarten av JavaScript-motoren ─────────────────────────────────────

    private func klargjor() -> JSContext? {
        if let ctx { return ctx }
        guard let c = JSContext(), let vert = JSValue(newObjectIn: c), let lim = Self.tekst("lokal") else { return nil }
        c.name = "Skjold Torden · værlaget"
        c.exceptionHandler = { _, e in
            #if DEBUG
            print("Torden lokal: \(e?.toString() ?? "ukjent feil")")
            #endif
        }
        let hent: @convention(block) (JSValue, String, String, Double) -> Void = { [weak self] id, url, hoder, tid in
            self?.hent(id.toInt32(), url, hoder, tid)
        }
        let vent: @convention(block) (JSValue, Double) -> Void = { [weak self] id, ms in
            let n = id.toInt32()
            self?.ko.asyncAfter(deadline: .now() + ms / 1000) { self?.ring("__vekk", [n]) }
        }
        let kilde: @convention(block) (String) -> JSValue = { navn in
            guard Self.moduler.contains(navn), let t = Self.tekst(navn) else { return JSValue(nullIn: JSContext.current()) }
            return JSValue(object: t, in: JSContext.current())
        }
        let les: @convention(block) (String) -> JSValue = { k in
            guard let v = UserDefaults.standard.string(forKey: Self.lagerPrefiks + k) else { return JSValue(nullIn: JSContext.current()) }
            return JSValue(object: v, in: JSContext.current())
        }
        let skriv: @convention(block) (String, String) -> Void = { k, v in
            UserDefaults.standard.set(v, forKey: Self.lagerPrefiks + k)
        }
        let cacheLes: @convention(block) (String) -> JSValue = { [weak self] url in
            guard let v = self?.cacheHent(url) else { return JSValue(nullIn: JSContext.current()) }
            return JSValue(object: v, in: JSContext.current())
        }
        let cacheSkriv: @convention(block) (String, String) -> Void = { [weak self] url, v in
            self?.cacheLagre(url, v)
        }
        let svar: @convention(block) (JSValue, JSValue, String) -> Void = { [weak self] id, status, json in
            self?.ventende.removeValue(forKey: id.toInt32())?.resume(returning: (Int(status.toInt32()), Data(json.utf8)))
        }
        let logg: @convention(block) (String) -> Void = { t in
            #if DEBUG
            print("Torden lokal: \(t)")
            #endif
        }
        vert.setObject(hent, forKeyedSubscript: "hent" as NSString)
        vert.setObject(vent, forKeyedSubscript: "vent" as NSString)
        vert.setObject(kilde, forKeyedSubscript: "kilde" as NSString)
        vert.setObject(les, forKeyedSubscript: "les" as NSString)
        vert.setObject(skriv, forKeyedSubscript: "skriv" as NSString)
        vert.setObject(cacheLes, forKeyedSubscript: "cacheLes" as NSString)
        vert.setObject(cacheSkriv, forKeyedSubscript: "cacheSkriv" as NSString)
        vert.setObject(svar, forKeyedSubscript: "svar" as NSString)
        vert.setObject(logg, forKeyedSubscript: "logg" as NSString)
        vert.setObject(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "", forKeyedSubscript: "versjon" as NSString)
        c.setObject(vert, forKeyedSubscript: "__vert" as NSString)
        c.evaluateScript(lim, withSourceURL: URL(string: "lokal.js"))
        if c.exception != nil { c.exception = nil; return nil }
        ctx = c
        return c
    }

    /// En .js-fil i appen (lokal.js og modulene fra torden/src).
    private static func tekst(_ navn: String) -> String? {
        guard let u = Bundle.main.url(forResource: navn, withExtension: "js") else { return nil }
        return try? String(contentsOf: u, encoding: .utf8)
    }

    /// Kaller en global funksjon i JavaScript. Må kjøres på køen.
    private func ring(_ funksjon: String, _ argumenter: [Any]) {
        guard let f = ctx?.objectForKeyedSubscript(funksjon), !f.isUndefined else { return }
        f.call(withArguments: argumenter)
    }

    // ── nettet ───────────────────────────────────────────────────────────────

    private func hent(_ id: Int32, _ url: String, _ hoder: String, _ tidMs: Double) {
        guard let u = URL(string: url), u.scheme == "https" else {
            ko.async { self.ring("__hentFeil", [id, "Ugyldig adresse"]) }
            return
        }
        var r = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: max(3, tidMs / 1000))
        if let d = hoder.data(using: .utf8), let h = try? JSONSerialization.jsonObject(with: d) as? [String: Any] {
            for (k, v) in h { r.setValue("\(v)", forHTTPHeaderField: k) }
        }
        nett.dataTask(with: r) { [weak self] data, svar, feil in
            guard let self else { return }
            guard let h = svar as? HTTPURLResponse else {
                let melding = feil?.localizedDescription ?? "Ingen kontakt"
                self.ko.async { self.ring("__hentFeil", [id, melding]) }
                return
            }
            var felt: [String: String] = [:]
            for (k, v) in h.allHeaderFields { felt[String(describing: k)] = String(describing: v) }
            let hoderJson = (try? JSONSerialization.data(withJSONObject: felt)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
            let kropp = data.map { String(decoding: $0, as: UTF8.self) } ?? ""
            self.ko.async { self.ring("__hentet", [id, h.statusCode, hoderJson, kropp]) }
        }.resume()
    }

    // ── cachen (src/hent.js), lagret i Caches ────────────────────────────────

    private func cacheHent(_ url: String) -> String? {
        lastCache()
        return cache[url]
    }

    private func cacheLagre(_ url: String, _ verdi: String) {
        lastCache()
        cache[url] = verdi
        guard !lagrerCache else { return }
        lagrerCache = true
        // Skriver samlet etter noen sekunder, så mange svar på rad gir én skriving.
        ko.asyncAfter(deadline: .now() + 4) { self.skrivCache() }
    }

    private func lastCache() {
        guard !cacheLastet else { return }
        cacheLastet = true
        guard let f = cacheFil, let d = try? Data(contentsOf: f), let alt = try? JSONSerialization.jsonObject(with: d) as? [String: String] else { return }
        cache = alt
    }

    private func skrivCache() {
        lagrerCache = false
        // Rydder: svar som gikk ut for mer enn to døgn siden, og høyst 250 adresser (de nyeste beholdes).
        let naa = Date().timeIntervalSince1970 * 1000
        var rader: [(String, String, Double)] = []
        for (url, v) in cache {
            let j = (try? JSONSerialization.jsonObject(with: Data(v.utf8))) as? [String: Any]
            let utloper = (j?["utloper"] as? NSNumber)?.doubleValue ?? 0
            let hentet = (j?["hentet"] as? NSNumber)?.doubleValue ?? 0
            if utloper > naa - 2 * 86_400_000 { rader.append((url, v, hentet)) }
        }
        rader.sort { $0.2 > $1.2 }
        cache = Dictionary(uniqueKeysWithValues: rader.prefix(250).map { ($0.0, $0.1) })
        guard let f = cacheFil, let d = try? JSONSerialization.data(withJSONObject: cache) else { return }
        try? d.write(to: f, options: .atomic)
    }
}
