import Foundation

/* ---------------- Skjold Huske: kallene mot Skjold Huske-serveren (eller Skjoldlab) ---------------- */
// Innlogging med `Authorization: Bearer <app-token>` (lab/docs/huske-kontrakt.md, «Innlogging»). Feil er {error: "Norsk tekst"},
// og teksten vises som den er.

struct HuskeFeil: Error, LocalizedError {
    let melding: String
    /// 0 = fikk ikke kontakt, ellers HTTP-koden.
    let status: Int

    var errorDescription: String? { melding }
    var utenNett: Bool { status == 0 }
}

struct HuskeAPI: Sendable {
    let base: String
    let token: String?

    static let okt: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 15
        c.waitsForConnectivity = false
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()

    /// Port Skjold Huske svarer på lokalt (huske/, Docker og Unraid).
    static let lokalPort = 8383

    /// Rydder adressen. Uten http(s):// blir det https://, unntatt for lokale adresser (localhost, .local, private IPv4
    /// og navn uten punktum): de får http:// og port 8383 når porten mangler.
    static func rydd(_ s: String) -> String {
        var t = s.trimmingCharacters(in: .whitespacesAndNewlines)
        while t.hasSuffix("/") { t.removeLast() }
        if !t.isEmpty && !t.hasPrefix("http://") && !t.hasPrefix("https://") {
            let vert = String(t.split(separator: "/", maxSplits: 1).first ?? "")
            let navn = String(vert.split(separator: ":", maxSplits: 1).first ?? "").lowercased()
            if erLokal(navn) {
                let resten = String(t.dropFirst(vert.count))
                t = "http://" + vert + (vert.contains(":") ? "" : ":\(lokalPort)") + resten
            } else {
                t = "https://" + t
            }
        }
        return t
    }

    static func erLokal(_ navn: String) -> Bool {
        if navn.isEmpty { return false }
        if navn == "localhost" || navn.hasSuffix(".local") || !navn.contains(".") { return true }
        let d = navn.split(separator: ".").compactMap { Int($0) }
        guard d.count == 4, navn.split(separator: ".").count == 4 else { return false }
        return d[0] == 10 || d[0] == 127 || (d[0] == 192 && d[1] == 168) || (d[0] == 172 && (16...31).contains(d[1]))
    }

    func forespørsel(_ metode: String, _ sti: String, kropp: [String: Any]? = nil) throws -> URLRequest {
        guard let url = URL(string: HuskeAPI.rydd(base) + sti) else { throw HuskeFeil(melding: "Ugyldig serveradresse.", status: 0) }
        var r = URLRequest(url: url)
        r.httpMethod = metode
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token, !token.isEmpty { r.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let kropp {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: kropp)
        }
        return r
    }

    /// Sender et kall og gir tilbake rådata. Kaster HuskeFeil med serverens norske tekst.
    func rå(_ metode: String, _ sti: String, kropp: [String: Any]? = nil) async throws -> Data {
        let r = try forespørsel(metode, sti, kropp: kropp)
        let par: (Data, URLResponse)
        do {
            par = try await HuskeAPI.okt.data(for: r)
        } catch {
            throw HuskeFeil(melding: "Får ikke kontakt med serveren.", status: 0)
        }
        let data: Data = par.0
        let svar: URLResponse = par.1
        let kode = (svar as? HTTPURLResponse)?.statusCode ?? 0
        if (200..<300).contains(kode) { return data }
        var melding = "Noe gikk galt (\(kode))."
        if let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any], let e = o["error"] as? String, !e.isEmpty {
            melding = e
        } else if kode == 401 {
            melding = "Du er logget ut. Logg inn på nytt."
        }
        if kode == 401 { NotificationCenter.default.post(name: HuskeAPI.utloggetVarsel, object: nil) }
        throw HuskeFeil(melding: melding, status: kode)
    }

    func hent<T: Decodable>(_ type: T.Type, _ metode: String, _ sti: String, kropp: [String: Any]? = nil) async throws -> T {
        let data = try await rå(metode, sti, kropp: kropp)
        do {
            return try JSONDecoder().decode(type, from: data)
        } catch {
            throw HuskeFeil(melding: "Uventet svar fra serveren.", status: 200)
        }
    }

    /// Sendes når serveren svarer 401 (tokenet er utløpt eller trukket tilbake).
    static let utloggetVarsel = Notification.Name("no.kristo.skjold.huske.utlogget")

    /* ---------- Huske ---------- */

    func oversikt() async throws -> (HuskeOversikt, Data) {
        let d = try await rå("GET", "/api/huske")
        guard let o = try? JSONDecoder().decode(HuskeOversikt.self, from: d) else {
            throw HuskeFeil(melding: "Uventet svar fra serveren.", status: 200)
        }
        return (o, d)
    }

    func tolk(_ tekst: String, liste: String?) async throws -> HuskeTolking {
        var b: [String: Any] = ["text": tekst]
        if let liste { b["list"] = liste }
        return try await hent(HuskeTolking.self, "POST", "/api/huske/parse", kropp: b)
    }

    func leggTil(_ tekst: String, liste: String?, visning: String?, forrige: Int?) async throws -> HuskeLagtTil {
        var b: [String: Any] = ["text": tekst]
        if let liste { b["list"] = liste }
        if let visning { b["view"] = visning }
        if let forrige { b["lastId"] = forrige }
        return try await hent(HuskeLagtTil.self, "POST", "/api/huske/add", kropp: b)
    }

    func endre(_ id: Int, _ felt: [String: Any]) async throws {
        _ = try await rå("PATCH", "/api/tasks/\(id)", kropp: felt)
    }

    func slett(_ id: Int) async throws {
        _ = try await rå("DELETE", "/api/tasks/\(id)")
    }

    func ferdig(_ id: Int) async throws -> HuskeHandlingSvar {
        try await hent(HuskeHandlingSvar.self, "POST", "/api/huske/tasks/\(id)/complete")
    }

    func utsett(_ id: Int, valg: String?) async throws -> HuskeHandlingSvar {
        var b: [String: Any] = [:]
        if let valg { b["preset"] = valg }
        return try await hent(HuskeHandlingSvar.self, "POST", "/api/huske/tasks/\(id)/snooze", kropp: b)
    }

    func fjernUtsettelse(_ id: Int) async throws {
        _ = try await rå("DELETE", "/api/huske/tasks/\(id)/snooze")
    }

    func utsettValg() async throws -> HuskeUtsettListe {
        try await hent(HuskeUtsettListe.self, "GET", "/api/huske/snooze-options")
    }

    func rekkefølge(liste: String, ids: [Int]) async throws {
        _ = try await rå("PUT", "/api/huske/lists/\(sti(liste))/order", kropp: ["ids": ids])
    }

    func flytt(_ id: Int, tilListe: String?, foran: Int? = nil, etter: Int? = nil) async throws {
        var b: [String: Any] = [:]
        if let tilListe { b["list"] = tilListe }
        if let foran { b["before"] = foran }
        if let etter { b["after"] = etter }
        _ = try await rå("POST", "/api/huske/tasks/\(id)/move", kropp: b)
    }

    func nyUnderoppgave(_ id: Int, _ tekst: String) async throws {
        _ = try await rå("POST", "/api/tasks/\(id)/subs", kropp: ["n": tekst])
    }

    func endreUnderoppgave(_ id: Int, _ sid: String, ferdig: Bool) async throws {
        _ = try await rå("PATCH", "/api/tasks/\(id)/subs/\(sti(sid))", kropp: ["done": ferdig])
    }

    func slettUnderoppgave(_ id: Int, _ sid: String) async throws {
        _ = try await rå("DELETE", "/api/tasks/\(id)/subs/\(sti(sid))")
    }

    /* ---------- Lister og grupper ---------- */

    func nyListe(_ navn: String, farge: String?) async throws {
        var b: [String: Any] = ["name": navn]
        if let farge { b["color"] = farge }
        _ = try await rå("POST", "/api/tasks/lists", kropp: b)
    }

    func endreListe(_ id: String, navn: String) async throws {
        _ = try await rå("PATCH", "/api/tasks/lists/\(sti(id))", kropp: ["name": navn])
    }

    func slettListe(_ id: String) async throws {
        _ = try await rå("DELETE", "/api/tasks/lists/\(sti(id))")
    }

    func delListe(_ id: String, med brukere: [String]) async throws {
        _ = try await rå("PUT", "/api/tasks/lists/\(sti(id))/members", kropp: ["userIds": brukere])
    }

    func forlatListe(_ id: String) async throws {
        _ = try await rå("POST", "/api/tasks/lists/\(sti(id))/leave")
    }

    func lagreOppsett(grupper: [(id: String, lister: [String])], utenGruppe: [String]) async throws {
        let g: [[String: Any]] = grupper.map { ["id": $0.id, "lists": $0.lister] }
        _ = try await rå("PUT", "/api/huske/layout", kropp: ["groups": g, "ungrouped": utenGruppe])
    }

    func nyGruppe(_ navn: String, lister: [String] = []) async throws {
        _ = try await rå("POST", "/api/huske/groups", kropp: ["name": navn, "lists": lister])
    }

    func endreGruppe(_ id: String, navn: String? = nil, lukket: Bool? = nil) async throws {
        var b: [String: Any] = [:]
        if let navn { b["name"] = navn }
        if let lukket { b["collapsed"] = lukket }
        _ = try await rå("PATCH", "/api/huske/groups/\(sti(id))", kropp: b)
    }

    func slettGruppe(_ id: String) async throws {
        _ = try await rå("DELETE", "/api/huske/groups/\(sti(id))")
    }

    /* ---------- Påminnelser, steder og innstillinger ---------- */

    func plan(dager: Int = 7) async throws -> HuskePlan {
        try await hent(HuskePlan.self, "GET", "/api/huske/plan?days=\(dager)")
    }

    func varselKo(siden: Int) async throws -> HuskeVarselKo {
        try await hent(HuskeVarselKo.self, "GET", "/api/notify/pending?since=\(siden)")
    }

    func steder() async throws -> [HuskeSted] {
        try await hent(HuskeSteder.self, "GET", "/api/huske/places").places
    }

    func nyttSted(navn: String, lat: Double, lon: Double, radius: Int, type: String?) async throws {
        var b: [String: Any] = ["name": navn, "lat": lat, "lon": lon, "radius": radius]
        if let type, !type.isEmpty { b["place"] = type }
        _ = try await rå("POST", "/api/huske/places", kropp: b)
    }

    func slettSted(_ id: String) async throws {
        _ = try await rå("DELETE", "/api/huske/places/\(sti(id))")
    }

    func geofencer() async throws -> [HuskeGeofence] {
        try await hent(HuskeGeofenceListe.self, "GET", "/api/huske/geofences").items
    }

    func geofenceTreff(oppgave: Int, på: String) async throws -> HuskeTreffSvar {
        try await hent(HuskeTreffSvar.self, "POST", "/api/huske/geofences/hit", kropp: ["taskId": oppgave, "on": på])
    }

    func innstillinger() async throws -> HuskeInnstillinger {
        try await hent(HuskeInnstillinger.self, "GET", "/api/huske/settings")
    }

    func lagreInnstillinger(_ felt: [String: Any]) async throws {
        _ = try await rå("PUT", "/api/huske/settings", kropp: felt)
    }

    func provevarsel() async throws {
        _ = try await rå("POST", "/api/huske/test-reminder")
    }

    /// «Utsett» og «Ferdig» fra et varsel uten innlogging (signert lenke i varselet).
    func handlingMedLenke(token: String, handling: String, valg: String?) async throws {
        var b: [String: Any] = ["token": token, "action": handling]
        if let valg { b["preset"] = valg }
        _ = try await rå("POST", "/api/huske/action", kropp: b)
    }

    private func sti(_ s: String) -> String {
        s.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? s
    }
}
