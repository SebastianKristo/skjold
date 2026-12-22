import Foundation
import Security
import CryptoKit

/* ---------------- Prompt 41: Kalender – innlogging med Homelab (PKCE), «Fortsett som», innlogging uten adresse ---------------- */
// Brukes av Kalender (iOS), Kalender for Mac og (lesing av delt enhets-token) Homelab-appen via SharedKal/Group.
// Fasit: Kalender App.dc.html → auVals (start · wait · err · pw) og linkRows (Server, Logg ut).
//
// 1. «Fortsett som …»: Homelab legger et kortlivet enhets-token i delt Nøkkelring (keychain-access-group
//    $(AppIdentifierPrefix)no.kristo.shared, krever Team ID) og/eller i App Group-en (KalShared41.save). Kalender bytter det
//    mot et eget token: POST /api/auth/device-exchange {device_token, app:"kalender"} → {token, refresh?, user}.
// 2. «Logg inn med Homelab-appen»: state + code_verifier lagres i Nøkkelringen FØR app-byttet (appen kan bli drept), så åpnes
//    https://home.kristo.no/app-auth?client=kalender&redirect=kalender://auth&state=…&cc=… (universal link) eller
//    homelab://app-auth?… (fungerer uten entitlements). Homelab godkjenner (Face ID), kaller POST /api/auth/app-code og åpner
//    kalender://auth?code=…&state=…(&server=…). Kalender sjekker state og bytter code + verifier: POST /api/auth/token.
// 3. Ingen adresse ved innlogging: https://os.smarthjemeksperten.no (prompt 47) som standard, adressene fra Homelab (App Group) og /api/discovery.

struct KalSession41 {
    let token: String
    let refresh: String
    let user: String
    let base: String
}

struct KalAuth41Error: Error {
    let message: String
    /// 0 = fikk ikke kontakt, ellers HTTP-koden.
    let status: Int
}

/// Venter på svar fra Homelab (lagret i Nøkkelringen mens Homelab er åpen).
struct KalPending41: Codable {
    var state: String
    var verifier: String
    var at: Double
    var base: String
    var cloud: Bool? = nil
}

enum KalAuth41 {
    /// Prompt 47: standardadressene (claude-code-standard-serveradresser.md). Info.plist kan overstyre.
    static var standardExternal47: String { SkjoldInstallasjon.server }

    /// Standardadressen appen leveres med (Info.plist KalDefaultServer41 kan overstyre).
    static var defaultBase: String {
        let v: String = (Bundle.main.object(forInfoDictionaryKey: "KalDefaultServer41") as? String) ?? ""
        if v.hasPrefix("http://") || v.hasPrefix("https://") { return trim(v) }
        return standardExternal47
    }

    /// Lokal standardadresse. C-S4: ingen fast verdi i appen – tom uten Info.plist KalDefaultLocal47. Den lokale adressen
    /// kommer fra serveren (/api/me/server, /api/discovery) eller QR, og det som er lagret beholdes.
    static var defaultLocal47: String {
        let v: String = (Bundle.main.object(forInfoDictionaryKey: "KalDefaultLocal47") as? String) ?? ""
        if v.hasPrefix("http://") || v.hasPrefix("https://") { return trim(v) }
        return ""
    }

    static let client: String = "kalender"
    static let redirect: String = "kalender://auth"
    /// Svaret må komme innen 60 s (koden fra Homelab er engangs og gyldig ≤ 60 s).
    static let timeout: Double = 60

    static func trim(_ s: String) -> String {
        var out: String = s.trimmingCharacters(in: .whitespacesAndNewlines)
        while out.hasSuffix("/") { out.removeLast() }
        return out
    }

    /* ---------- PKCE ---------- */

    static func random(_ bytes: Int) -> String {
        var b: [UInt8] = [UInt8](repeating: 0, count: bytes)
        let st: OSStatus = SecRandomCopyBytes(kSecRandomDefault, bytes, &b)
        if st != errSecSuccess {
            for i in 0..<bytes { b[i] = UInt8.random(in: 0...255) }
        }
        return b64url(Data(b))
    }

    static func b64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func challenge(_ verifier: String) -> String {
        let h: SHA256.Digest = SHA256.hash(data: Data(verifier.utf8))
        return b64url(Data(h))
    }

    /// Ny forespørsel: lagres i Nøkkelringen før Homelab åpnes.
    /// Prompt 44: «Åpne Homelab igjen» lagde en ny state hver gang – godkjente man den første forespørselen som allerede
    /// lå i Homelab, passet svaret ikke («state») og innloggingen feilet. Nå gjenbrukes en fersk forespørsel (< 5 min),
    /// og de tre siste huskes, så svaret på hvilken som helst av dem godtas.
    static func begin(base: String, cloud: Bool = false) -> KalPending41 {
        let now: Double = Date().timeIntervalSince1970
        var list: [KalPending41] = pendingList().filter { (p: KalPending41) -> Bool in now - p.at < 900 }
        if !cloud, let last = list.last, last.cloud != true, now - last.at < 300, last.base == base { return last }
        let p: KalPending41 = KalPending41(state: random(18), verifier: random(32), at: now, base: base, cloud: cloud)
        list.append(p)
        if list.count > 3 { list = Array(list.suffix(3)) }
        savePending(list)
        return p
    }

    private static func savePending(_ list: [KalPending41]) {
        guard let d = try? JSONEncoder().encode(list) else { return }
        #if os(macOS)
        // Prompt 43: på Mac i appens egne (sandkasse-)innstillinger – Nøkkelringen på hovedtråden kan vente på en dialog.
        UserDefaults.standard.set(d, forKey: "kal44.pending")
        #else
        KalKeychain41.write("pending44", d)
        #endif
    }

    static func pendingList() -> [KalPending41] {
        #if os(macOS)
        let d: Data? = UserDefaults.standard.data(forKey: "kal44.pending")
        #else
        let d: Data? = KalKeychain41.read("pending44")
        #endif
        if let d, let list = try? JSONDecoder().decode([KalPending41].self, from: d) { return list }
        // Eldre versjon (én forespørsel).
        #if os(macOS)
        guard let o = UserDefaults.standard.data(forKey: "kal43.pending") else { return [] }
        #else
        guard let o = KalKeychain41.read("pending") else { return [] }
        #endif
        if let one = try? JSONDecoder().decode(KalPending41.self, from: o) { return [one] }
        return []
    }

    /// Den siste forespørselen (eller den som passer state).
    static func pending(state: String? = nil) -> KalPending41? {
        let list: [KalPending41] = pendingList()
        if let state { return list.last { (p: KalPending41) -> Bool in p.state == state } }
        return list.last
    }

    static func clearPending() {
        #if os(macOS)
        UserDefaults.standard.removeObject(forKey: "kal43.pending")
        UserDefaults.standard.removeObject(forKey: "kal44.pending")
        #else
        KalKeychain41.delete("pending")
        KalKeychain41.delete("pending44")
        #endif
    }

    static func query(_ p: KalPending41) -> String {
        "client=" + client + "&redirect=" + enc(redirect) + "&state=" + enc(p.state) + "&cc=" + enc(challenge(p.verifier)) + "&cc_method=S256"
    }

    /// Universal link (Homelab fanger den med Associated Domains / App Links; uten appen åpnes web-godkjenningen).
    static func universalURL(_ p: KalPending41) -> URL? {
        guard let u = URL(string: p.base), u.scheme == "https", u.host != nil else { return nil }
        return webURL(p, base: p.base)
    }
    /// Eget URL-skjema – virker uten entitlements.
    static func schemeURL(_ p: KalPending41) -> URL? { URL(string: "homelab://app-auth?" + query(p)) }
    /// Web-godkjenning på serveren (Homelab ikke installert).
    static func webURL(_ p: KalPending41, base: String) -> URL? { URL(string: trim(base) + "/app-auth?" + query(p)) }

    static func enc(_ s: String) -> String {
        var allowed: CharacterSet = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s
    }

    /* ---------- Adresser ---------- */

    /// Adressene som prøves (uten å spørre brukeren): manuell, fra Homelab, forrige økt, lokal/ekstern fra serveren, standard.
    static func candidates(extra: [String] = []) -> [String] {
        var raw: [String] = []
        let manual: String = UserDefaults.standard.string(forKey: "kal41.manual") ?? ""
        if !manual.isEmpty { raw.append(manual) }
        raw.append(contentsOf: extra)
        raw.append(contentsOf: KalGroup.homelabBases)
        if let d = KalShared41.device() { raw.append(contentsOf: d.bases) }
        raw.append(contentsOf: KalServer41.ordered())
        raw.append(contentsOf: KalGroup.bases)
        let last: String = UserDefaults.standard.string(forKey: "kal.lastServer") ?? ""
        if !last.isEmpty { raw.append(last) }
        raw.append(defaultBase)
        // Prompt 47: standard lokal adresse til slutt (5G: ekstern først, så den svarer raskt; hjemme velger choose() lokal).
        // Tom uten Info.plist-verdi (C-S4) og filtreres bort under.
        raw.append(defaultLocal47)
        var out: [String] = []
        for r in raw {
            let s: String = trim(r)
            if s.hasPrefix("http://") || s.hasPrefix("https://"), !out.contains(s) { out.append(s) }
        }
        return out
    }

    /// Svarer serveren i det hele tatt (alle HTTP-svar teller)? Brukes for å velge adresse uten å spørre.
    static func reachable(_ base: String, timeout: TimeInterval) async -> Bool {
        guard let url = URL(string: trim(base) + "/api/discovery") else { return false }
        var r: URLRequest = URLRequest(url: url)
        r.timeoutInterval = timeout
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let pair = try? await HomelabHTTP.session.data(for: r) else { return false }
        return pair.1 is HTTPURLResponse
    }

    static func firstReachable(_ list: [String]) async -> String? {
        for b in list {
            let ok: Bool = await reachable(b, timeout: 5)
            if ok { return b }
        }
        return nil
    }

    /* ---------- Kall ---------- */

    static func post(_ base: String, _ path: String, _ body: [String: Any], token: String? = nil) async throws -> [String: Any] {
        do {
            let d: Data = try await KalNet.send("POST", path, json: body, timeout: 20, bases: [base], token: token)
            return ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? [:]
        } catch let e as KalNetError {
            throw KalAuth41Error(message: e.message, status: e.status)
        }
    }

    static func session(_ o: [String: Any], base: String) throws -> KalSession41 {
        guard let token = o["token"] as? String, !token.isEmpty else {
            throw KalAuth41Error(message: "Uventet svar fra Skjoldlab.", status: 502)
        }
        var name: String = ""
        if let u = o["user"] as? [String: Any] {
            name = (u["name"] as? String) ?? (u["displayName"] as? String) ?? (u["username"] as? String) ?? ""
        } else if let u = o["user"] as? String {
            name = u
        }
        return KalSession41(token: token, refresh: (o["refresh"] as? String) ?? "", user: name, base: base)
    }

    /// kalender://auth?code=…&state=… → tokens. Sjekker state mot Nøkkelringen.
    static func exchange(code: String, state: String, server: String?) async throws -> KalSession41 {
        if pendingList().isEmpty { throw KalAuth41Error(message: "Innloggingen er utløpt. Prøv igjen.", status: -1) }
        guard let p = pending(state: state) else { throw KalAuth41Error(message: "Svaret fra Skjoldlab passet ikke (state). Prøv igjen.", status: -1) }
        // Prompt 44: koden fra Homelab er selv gyldig i 60 s (serveren sjekker). Appens egen grense var 90 s fra man trykket
        // – brukte man lenger tid i Homelab (Face ID, innlogging der først), feilet svaret. Nå: 15 min.
        if Date().timeIntervalSince1970 - p.at > 900 {
            clearPending()
            throw KalAuth41Error(message: "Innloggingen er utløpt. Prøv igjen.", status: -1)
        }
        // Cloud-koden og PKCE-verifikatoren hører bare til serveren som startet innloggingen.
        var bases: [String] = []
        if p.cloud == true {
            bases = [p.base]
        } else {
            if let server, server.hasPrefix("http://") || server.hasPrefix("https://") { bases.append(trim(server)) }
            if !p.base.isEmpty && !bases.contains(p.base) { bases.append(p.base) }
            for b in candidates() where !bases.contains(b) { bases.append(b) }
        }
        // Prompt 44: eget enhetsnavn (ellers «iPhone» for alle, og innlogging på én enhet logget ut de andre).
        let body: [String: Any] = ["code": code, "code_verifier": p.verifier, "client": client, "redirect": redirect, "device": KalDev44.name]
        var last: KalAuth41Error = KalAuth41Error(message: "Får ikke kontakt med Skjoldlab", status: 0)
        for b in bases.prefix(4) {
            do {
                let o: [String: Any] = try await post(b, "/api/auth/token", body)
                clearPending()
                return try session(o, base: b)
            } catch let e as KalAuth41Error {
                last = e
                // Serveren svarte (feil kode/utløpt): ikke prøv neste adresse.
                if e.status != 0 { break }
            }
        }
        clearPending()
        throw last
    }

    /// «Fortsett som»: enhets-tokenet fra Homelab → eget token for Kalender.
    static func deviceExchange(_ d: KalDevice41) async throws -> KalSession41 {
        var bases: [String] = d.bases.map { (s: String) -> String in trim(s) }
        for b in candidates() where !bases.contains(b) { bases.append(b) }
        var last: KalAuth41Error = KalAuth41Error(message: "Får ikke kontakt med Skjoldlab", status: 0)
        for b in bases.prefix(4) {
            do {
                let o: [String: Any] = try await post(b, "/api/auth/device-exchange", ["device_token": d.token, "app": client, "device": KalDev44.name])
                var s: KalSession41 = try session(o, base: b)
                if s.user.isEmpty { s = KalSession41(token: s.token, refresh: s.refresh, user: d.display, base: b) }
                return s
            } catch let e as KalAuth41Error {
                last = e
                if e.status != 0 { break }
            }
        }
        throw last
    }

    /// Feiltekstene fra spesifikasjonen.
    static func message(_ e: KalAuth41Error) -> String {
        if e.status == 0 { return "Får ikke kontakt med Skjoldlab." }
        if e.status == -1 { return e.message }
        if e.status == 401 || e.status == 403 { return "Innloggingen ble avvist i Skjoldlab." }
        if e.status == 404 { return "Skjoldlab-serveren kjenner ikke denne innloggingen ennå (404). Oppdater serveren, eller bruk brukernavn og passord." }
        return e.message + " (HTTP " + String(e.status) + ")"
    }
}

/* ---------- Lokal og ekstern adresse (Innstillinger → Server, lesbar i Kalender) ---------- */

enum KalServer41 {
    /// Prompt 47: uten lagrede adresser (ny installasjon, eldre server) gjelder standardverdien – C-S4: bare når den er satt.
    static var local: [String] {
        let v: [String] = KalGroup.defaults.stringArray(forKey: "kal41.local") ?? []
        return v.isEmpty ? [KalAuth41.defaultLocal47].filter { (s: String) -> Bool in !s.isEmpty } : v
    }
    static var external: String {
        let v: String = KalGroup.defaults.string(forKey: "kal41.external") ?? ""
        return v.isEmpty ? KalAuth41.defaultBase : v
    }
    static var auto: Bool { (KalGroup.defaults.object(forKey: "kal41.auto") as? Bool) ?? true }
    /// «Lokal» eller «Ekstern» (sist valgt).
    static var now: String { KalGroup.defaults.string(forKey: "kal41.now") ?? "" }

    static func ordered() -> [String] {
        var out: [String] = []
        let ext: String = external
        if now == "Lokal" { out.append(contentsOf: local) }
        if !ext.isEmpty { out.append(ext) }
        if now != "Lokal" { out.append(contentsOf: local) }
        return out
    }

    /// Henter adressene (GET /api/me/server, ellers /api/discovery) og lagrer dem. nil = serveren har ikke endepunktene.
    @discardableResult
    static func refresh() async -> Bool {
        var loc: [String] = []
        var ext: String = ""
        var au: Bool = true
        var found: Bool = false
        if let d = try? await KalNet.get("/api/me/server", timeout: 8),
           let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] {
            if let l = o["local"] as? String, !l.isEmpty { loc.append(l) }
            if let l = o["local"] as? [String] { loc.append(contentsOf: l) }
            ext = (o["external"] as? String) ?? ""
            au = (o["auto"] as? Bool) ?? true
            found = !loc.isEmpty || !ext.isEmpty
            KalSrv47.noteServer(o)
        }
        if !found, let d = try? await KalNet.get("/api/discovery", timeout: 8),
           let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] {
            if let l = o["local"] as? [String] { loc.append(contentsOf: l) }
            if let l = o["local"] as? String, !l.isEmpty { loc.append(l) }
            ext = (o["external"] as? String) ?? ""
            found = !loc.isEmpty || !ext.isEmpty
        }
        if !found { return false }
        // Prompt 47: adressene ble endret i Innstillinger → Server mot en server uten synk – behold dem.
        if KalSrv47.localOnly { return true }
        // Prompt 46: containerens egen adresse (Docker-nett 172.16/12, loopback) kan aldri nås fra telefonen/Mac-en – forkastes.
        let cleanLoc: [String] = loc.map { (s: String) -> String in KalAuth41.trim(s) }.filter { (s: String) -> Bool in
            s.hasPrefix("http") && !KalSrv46.isContainerIP(KalSrv46.host(s))
        }
        if KalSrv46.isContainerIP(KalSrv46.host(ext)) { ext = "" }
        let d: UserDefaults = KalGroup.defaults
        // C-S4: fra internett svarer /api/discovery med local: [] – da beholdes den lokale adressen som er lagret.
        if !cleanLoc.isEmpty { d.set(cleanLoc, forKey: "kal41.local") }
        d.set(KalAuth41.trim(ext), forKey: "kal41.external")
        d.set(au, forKey: "kal41.auto")
        return true
    }

    /// Bytt automatisk: lokal når den svarer innen 1,5 s (prompt 47, før 300 ms), ellers ekstern. Returnerer adressene i rekkefølge.
    static func choose() async -> [String] {
        let loc: [String] = local
        let ext: String = external
        if loc.isEmpty && ext.isEmpty { return [] }
        var useLocal: Bool = false
        if auto || ext.isEmpty {
            for l in loc {
                let t0: Date = Date()
                if await KalAuth41.reachable(l, timeout: 1.5), Date().timeIntervalSince(t0) < 1.5 || ext.isEmpty {
                    useLocal = true
                    break
                }
            }
        }
        KalGroup.defaults.set(useLocal ? "Lokal" : "Ekstern", forKey: "kal41.now")
        return ordered()
    }

    /// «Lokal: 192.168.1.10:3000 · ekstern: os.smarthjemeksperten.no · hentes fra Homelab»
    static func summary() -> String {
        func host(_ s: String) -> String {
            var x: String = s
            if let r = x.range(of: "://") { x = String(x[r.upperBound...]) }
            return x
        }
        var parts: [String] = []
        if let l = local.first { parts.append("Lokal: " + host(l)) }
        if !external.isEmpty { parts.append((parts.isEmpty ? "Ekstern: " : "ekstern: ") + host(external)) }
        if parts.isEmpty {
            let b: [String] = KalNet.session().0
            if let f = b.first { parts.append(host(f)) }
        }
        if !now.isEmpty && auto { parts.append("nå: " + now) }
        parts.append("hentes fra Skjoldlab")
        return parts.joined(separator: " · ")
    }
}

/* ---------------- Prompt 44: Kalender – utlogging av seg selv, innlogging via Homelab ved kald start, raske data ---------------- */
// Spesifikasjon: prompts/prompt-44-pakke/claude-code-kalender-ipad-topp-innlogging-hastighet.md (punkt 2–4).
// Felles for Kalender (iPhone/iPad), widgetene og Kalender for Mac (SharedKal/Core).
//
// Årsaken til «jeg blir ofte logget ut» (funnet i prompt 44):
// 1. Serveren gir hvert Kalender-token en enhet (app + device), og et NYTT token for samme app + enhet trekker tilbake det gamle
//    (server/auth41.js issueCompanion41). Kalender sendte aldri `device` til /api/auth/token og /api/auth/device-exchange, så
//    iPhone, iPad, Mac og Android fikk alle enheten «iPhone» – innlogging på én enhet logget ut de andre. Homelab-appen lager
//    i tillegg sitt eget Kalender-token med device «iPhone» (KalCompanion33) og trakk dermed tilbake Kalenders eget.
//    Nå: hver installasjon har sitt eget, stabile enhetsnavn (KalDev44.name, «Min iPad 3F2A»).
// 2. Ethvert 401 ga utlogging med en gang – også et 401 fra feil adresse (lokal adresse på et annet nett) eller et token som
//    nettopp var byttet. Nå: KalNet sender 401 til KalAuthGate44 (én fornyelse om gangen, andre kall venter på samme svar):
//    nytt token fra Homelab (App Group) → «Fortsett som»-tokenet → refresh-token (når serveren har det) → samme token mot de
//    andre adressene. Bare når serveren avviser tokenet på alle måter regnes det som tilbakekalt (KalNetError.revoked44).
//    Tidsavbrudd, 5xx og ingen nett gir aldri utlogging.

/// Stabilt enhetsnavn per installasjon (serveren erstatter bare tokenet for samme navn).
enum KalDev44 {
    private static let lock: NSLock = NSLock()
    private static var cached: String? = nil

    /// «Min iPhone 3F2A» · «Min iPad 3F2A» · «Min Mac 3F2A». Serveren gjør «iPhone…»/«iPad…» om til bare «iPhone»/«iPad»,
    /// derfor «Min» foran (navnet vises slik i Innstillinger → Enheter).
    static var name: String {
        lock.lock()
        if let c = cached {
            lock.unlock()
            return c
        }
        lock.unlock()
        let n: String = "Min " + model + " " + installId
        lock.lock()
        cached = n
        lock.unlock()
        return n
    }

    /// iPhone | iPad | Mac (fra maskinvare-id-en, uten UIKit – virker også i widget-utvidelsen og utenfor hovedtråden).
    static var model: String {
        #if os(macOS)
        return "Mac"
        #else
        let m: String = machine.lowercased()
        if m.hasPrefix("ipad") { return "iPad" }
        if m.hasPrefix("iphone") { return "iPhone" }
        let sim: String = (ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] ?? "").lowercased()
        if sim.hasPrefix("ipad") { return "iPad" }
        return "iPhone"
        #endif
    }

    /// hw.machine («iPhone15,2», «iPad13,4»).
    static var machine: String {
        var size: Int = 0
        sysctlbyname("hw.machine", nil, &size, nil, 0)
        if size <= 0 { return "" }
        var buf: [CChar] = [CChar](repeating: 0, count: size)
        sysctlbyname("hw.machine", &buf, &size, nil, 0)
        return String(cString: buf)
    }

    /// Fire tegn, lagret én gang. iOS: Nøkkelringen (overlever ny installasjon og app-oppdatering, så serveren ikke får
    /// et nytt token per installasjon – maks 10 per bruker). Mac: appens egne innstillinger (ingen Nøkkelring på hovedtråden).
    static var installId: String {
        let key: String = "kal44.dev"
        #if os(macOS)
        if let v = UserDefaults.standard.string(forKey: key), v.count == 4 { return v }
        let n: String = fresh()
        UserDefaults.standard.set(n, forKey: key)
        return n
        #else
        if let d = KalKeychain41.read(key), let v = String(data: d, encoding: .utf8), v.count == 4 { return v }
        if let v = KalGroup.defaults.string(forKey: key), v.count == 4 {
            KalKeychain41.write(key, Data(v.utf8))
            return v
        }
        let n: String = fresh()
        KalKeychain41.write(key, Data(n.utf8))
        KalGroup.defaults.set(n, forKey: key)
        return n
        #endif
    }

    private static func fresh() -> String {
        let chars: [Character] = Array("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
        var out: String = ""
        for _ in 0..<4 { out.append(chars[Int.random(in: 0..<chars.count)]) }
        return out
    }
}

/// Resultatet av et forsøk på å reparere innloggingen etter 401.
enum KalRecover44: Equatable {
    /// Nytt (eller fortsatt gyldig) token er lagret: prøv kallet igjen.
    case renewed
    /// Serveren avviser tokenet på alle måter: logg ut.
    case revoked
    /// Fikk ikke svar: behold innloggingen og prøv senere.
    case offline
}

/// Én fornyelse om gangen. Kall som får 401 samtidig venter på samme svar (ingen kappløp som gjør det nye tokenet ugyldig).
actor KalAuthGate44 {
    static let shared: KalAuthGate44 = KalAuthGate44()

    /// Lagrer en ny økt (iOS: App Group-en som widgetene leser · Mac: MacSession). Settes av appen ved oppstart.
    nonisolated(unsafe) static var saver: ((KalSession41) -> Void)? = nil

    private var running: Task<KalRecover44, Never>? = nil
    private var lastAt: Date = .distantPast
    private var lastResult: KalRecover44 = .offline

    func recover(failedToken: String) async -> KalRecover44 {
        if let r = running { return await r.value }
        // Et annet kall har allerede byttet tokenet: bare prøv igjen.
        let cur: String = KalNet.session().1 ?? ""
        if !cur.isEmpty && cur != failedToken { return .renewed }
        // Samme token avvist for et øyeblikk siden: ikke spør serveren på nytt for hvert kall.
        if Date().timeIntervalSince(lastAt) < 20 && lastResult == .revoked { return .revoked }
        let t: Task<KalRecover44, Never> = Task { await KalAuthGate44.work(failedToken) }
        running = t
        let v: KalRecover44 = await t.value
        running = nil
        lastAt = Date()
        lastResult = v
        KalLog44.send("auth.recover", ["result": String(describing: v)])
        return v
    }

    /* ---------- Selve arbeidet (utenfor aktøren, så nettkallene ikke holder den) ---------- */

    private static func work(_ failed: String) async -> KalRecover44 {
        let s: ([String], String?) = KalNet.session()
        let bases: [String] = s.0
        var sawNet: Bool = false
        // 1. Var det feil adresse som svarte 401 (lokal adresse på et annet nett)? Samme token mot alle adressene først –
        //    da lages ikke et nytt token unødig.
        if !failed.isEmpty {
            if let base = await probe(bases, failed) {
                var ordered: [String] = [base]
                for b in bases where b != base { ordered.append(b) }
                store(KalSession41(token: failed, refresh: "", user: currentUser, base: base), bases: ordered)
                KalNet44.markGood(base)
                return .renewed
            }
            if lastProbeNet { sawNet = true }
        }
        // 2. Homelab-appen har skrevet et nytt Kalender-token i App Group-en (iOS).
        #if !os(macOS)
        if KalGroup.via != "cloud", let hl = KalGroup.homelabToken, hl != failed {
            let hb: [String] = KalGroup.homelabBases.isEmpty ? bases : KalGroup.homelabBases
            if let base = await probe(hb, hl) {
                store(KalSession41(token: hl, refresh: "", user: KalGroup.homelabUser, base: base), bases: hb)
                return .renewed
            }
            if lastProbeNet { sawNet = true }
        }
        #endif
        // 3. Ikke erstatt en Cloud-økt med en annen konto fra Lab.
        #if os(macOS)
        let allowDevice = true
        #else
        let allowDevice = KalGroup.via != "cloud"
        #endif
        if allowDevice, let d = KalShared41.device() {
            do {
                let n: KalSession41 = try await KalAuth41.deviceExchange(d)
                store(n, bases: [n.base] + bases)
                return .renewed
            } catch let e as KalAuth41Error {
                if e.status == 0 { sawNet = true }
            } catch {
                sawNet = true
            }
        }
        // 4. Refresh-token (POST /api/auth/refresh – tåles at serveren ikke har det: 404).
        if let rd = KalKeychain44.readRefresh(), !rd.isEmpty {
            switch await refresh(rd, bases: bases) {
            case .renewed: return .renewed
            case .offline: sawNet = true
            case .revoked: return .revoked
            }
        }
        return sawNet ? .offline : .revoked
    }

    nonisolated(unsafe) private static var lastProbeNet: Bool = false

    /// Første adresse der tokenet blir godtatt. Setter lastProbeNet når ingen adresse svarte i det hele tatt.
    private static func probe(_ bases: [String], _ token: String) async -> String? {
        var anyAnswer: Bool = false
        for b in bases {
            do {
                _ = try await KalNet.send("GET", "/api/kalender/calendars", json: nil, timeout: 8, bases: [b], token: token)
                lastProbeNet = false
                return b
            } catch let e as KalNetError {
                if e.status != 0 { anyAnswer = true }
                // 404: eldre server uten kalenderlista – tokenet er likevel godtatt (ellers 401).
                if e.status == 404 || e.status == 405 {
                    lastProbeNet = false
                    return b
                }
            } catch {}
        }
        lastProbeNet = !anyAnswer
        return nil
    }

    private static func refresh(_ rt: String, bases: [String]) async -> KalRecover44 {
        let body: [String: Any] = ["refresh_token": rt, "refresh": rt, "client": KalAuth41.client, "device": KalDev44.name]
        for b in bases {
            do {
                let d: Data = try await KalNet.send("POST", "/api/auth/refresh", json: body, timeout: 12, bases: [b], token: nil)
                let o: [String: Any] = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? [:]
                guard let n = try? KalAuth41.session(o, base: b) else { return .offline }
                store(KalSession41(token: n.token, refresh: n.refresh, user: n.user.isEmpty ? currentUser : n.user, base: b), bases: [b] + bases)
                return .renewed
            } catch let e as KalNetError {
                if e.status == 0 { continue }
                // Bare invalid_grant (eller 401 på selve fornyelsen) betyr at innloggingen er borte.
                if e.message.contains("invalid_grant") || e.status == 401 || e.status == 400 { return .revoked }
                // 404/405: serveren har ikke fornyelse – ikke et svar om innloggingen.
                if e.status == 404 || e.status == 405 { return .offline }
            } catch {}
        }
        return .offline
    }

    private static var currentUser: String {
        #if os(macOS)
        return UserDefaults.standard.string(forKey: "mac.user") ?? ""
        #else
        return KalGroup.user
        #endif
    }

    private static func store(_ s: KalSession41, bases: [String]) {
        if !s.refresh.isEmpty { KalKeychain44.writeRefresh(s.refresh) }
        var list: [String] = []
        for b in [s.base] + bases where !b.isEmpty && !list.contains(b) { list.append(b) }
        if let f = saver {
            f(KalSession41(token: s.token, refresh: s.refresh, user: s.user, base: list.first ?? s.base))
            return
        }
        #if !os(macOS)
        KalGroup.saveSession(bases: list, token: s.token, user: s.user.isEmpty ? KalGroup.user : s.user, via: KalGroup.via)
        #endif
    }
}

/// Refresh-tokenet (når serveren gir et). iOS: Nøkkelringen (etter første opplåsing, så bakgrunn/widget kan lese).
/// Mac: ingen Nøkkelring her (fornyelsen kan skje på hovedtråden) – appens egne innstillinger.
enum KalKeychain44 {
    static func readRefresh() -> String? {
        #if os(macOS)
        return UserDefaults.standard.string(forKey: "kal44.refresh")
        #else
        guard let d = KalKeychain41.read("refresh") else { return nil }
        return String(data: d, encoding: .utf8)
        #endif
    }

    static func writeRefresh(_ v: String) {
        #if os(macOS)
        UserDefaults.standard.set(v, forKey: "kal44.refresh")
        #else
        KalKeychain41.write("refresh", Data(v.utf8))
        #endif
    }
}

/// Adressen som sist svarte prøves først, og de andre får kort tidsavbrudd (ingen 25 s venting på en lokal adresse
/// som ikke finnes på dette nettet før den eksterne prøves).
enum KalNet44 {
    private static let lock: NSLock = NSLock()
    nonisolated(unsafe) private static var good: String = UserDefaults.standard.string(forKey: "kal44.good") ?? ""

    static func markGood(_ base: String) {
        lock.lock()
        let changed: Bool = good != base
        good = base
        lock.unlock()
        if changed { UserDefaults.standard.set(base, forKey: "kal44.good") }
    }

    static var goodBase: String {
        lock.lock()
        defer { lock.unlock() }
        return good
    }

    /// Den sist fungerende adressen først, ellers rekkefølgen som før.
    static func order(_ bases: [String]) -> [String] {
        let g: String = goodBase
        guard !g.isEmpty, bases.contains(g), bases.first != g else { return bases }
        var out: [String] = [g]
        for b in bases where b != g { out.append(b) }
        return out
    }
}

/// Prompt 44: «auth.handoff.start/return/ok/fail», «cal.firstFrame», «cal.syncDone» til serveren (Docker-loggen).
/// POST /api/apps/kalender/log {event, …} – best effort, 404 tåles. Lokalt også i konsollen.
enum KalLog44 {
    static func send(_ event: String, _ info: [String: String] = [:]) {
        var body: [String: Any] = ["event": event, "app": "kalender", "device": KalDev44.model, "at": Date().timeIntervalSince1970]
        for (k, v) in info { body[k] = v }
        #if DEBUG
        print("[kal44] " + event + " " + info.description)
        #endif
        let s: ([String], String?) = KalNet.session()
        guard let base = s.0.first, let tok = s.1, !tok.isEmpty else { return }
        Task.detached(priority: .background) {
            _ = try? await KalNet.send("POST", "/api/apps/kalender/log", json: body, timeout: 6, bases: [base], token: tok)
        }
    }
}
