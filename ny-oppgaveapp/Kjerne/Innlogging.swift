import Foundation

/// Det som kan gå galt når brukeren logger inn. Lukker brukeren vinduet, er det `avbrutt`, ikke en feil.
nonisolated enum Innloggingsfeil: Error, Equatable, LocalizedError {
    case avslaatt, utloept, ingenKontakt, ingenTilgang, forMange, ugyldigAdresse, ugyldigSvar, serverfeil, ingenTjeneste, ikkeKoblet, ikkeGodkjent, lagring, avbrutt

    var errorDescription: String? {
        switch self {
        case .avslaatt: "Innloggingen ble avslått. Prøv igjen, eller be den som eier serveren om tilgang."
        case .utloept: "Tiden gikk ut før innloggingen ble godkjent. Start på nytt."
        case .ingenKontakt: "Fikk ikke kontakt med serveren. Sjekk adressen og nettforbindelsen."
        case .ingenTilgang: "Huske har ikke tilgang på denne serveren."
        case .forMange: "For mange forsøk. Vent litt før du prøver igjen."
        case .ugyldigAdresse: "Skriv et domene som eksempel.no, uten sti."
        case .ugyldigSvar: "Serveren svarte med noe Huske ikke forstår. Kontroller at domenet tilhører Skjold."
        case .serverfeil: "Serveren har en feil akkurat nå. Prøv igjen om litt."
        case .ingenTjeneste: "Fant ingen Huske-server for denne kontoen. Be den som eier serveren om å sette opp Huske."
        case .ikkeKoblet: "Huske-serveren er ikke koblet til Skjold Cloud. Den som eier serveren, må koble den til i innstillingene."
        case .ikkeGodkjent: "Skjold Cloud kunne ikke godkjenne innloggingen. Kontroller at kontoen din har tilgang til Huske, og prøv igjen."
        case .lagring: "Kunne ikke lagre innloggingen. Lås opp telefonen og prøv igjen."
        case .avbrutt: nil
        }
    }
}

/// Domenet brukeren skriver én gang.
nonisolated enum Domene {
    /// Godtar «eksempel.no» og «https://eksempel.no/», og en adresse på hjemmenettet. Sti, brukernavn og http avvises.
    static func tolk(_ tekst: String) -> String? {
        var d = tekst.trimmet.lowercased()
        if d.hasPrefix("https://") { d.removeFirst(8) }
        if d.hasSuffix("/") { d.removeLast() }
        let regel = #"^(?:(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}|(?:[0-9]{1,3}\.){3}[0-9]{1,3})(?::[0-9]{1,5})?\z"#
        guard d.count <= 248, d.range(of: regel, options: .regularExpression) != nil,
              let c = URLComponents(string: "https://" + d), c.host != nil, (1...65535).contains(c.port ?? 443) else { return nil }
        return d
    }

    /// Et vanlig domene uten port. Bare slike kan ha Skjold Cloud.
    static func erVanlig(_ d: String) -> Bool { kanDeles(d) && !erLokalt(d) }

    /// Skjold OS ligger på domenet slik det er skrevet, eller på «sky.» foran det. nil når det siste ikke er aktuelt.
    static func sky(_ d: String) -> String? {
        let s = "sky." + d
        return erVanlig(d) && !d.hasPrefix("sky.") && kanDeles(s) ? s : nil
    }

    /// Kjennetegnet på Skjold OS: svaret på `/api/trust` er `null`, eller serverens kjennemerke.
    static func erKjennemerke(_ data: Data) -> Bool {
        guard let j = try? JSONSerialization.jsonObject(with: data, options: .fragmentsAllowed) else { return false }
        if j is NSNull { return true }
        guard let m = j as? [String: Any], let pin = m["pin"] as? String, m["short"] is String, m["issuer"] is String else { return false }
        return pin.range(of: #"^sha256:[a-f0-9]{64}\z"#, options: .regularExpression) != nil
    }

    /// Samme regel som i de andre Skjold-appene. Port og IP-adresse kan ikke deles.
    static func kanDeles(_ d: String) -> Bool {
        d.count <= 248 && d.range(of: #"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\z"#, options: .regularExpression) != nil
    }

    /// Hva det felles lageret svarte. Et lager som ikke kan leses, er ikke det samme som et tomt lager.
    enum Delt: Equatable, Sendable {
        case domene(String), tomt, ugyldig, ukjent

        static func les(_ tekst: String?) -> Delt { tekst.map { kanDeles($0) ? .domene($0) : .ugyldig } ?? .ugyldig }
    }

    /// Velger domenet for neste innlogging. `del` er appens domene når det skal legges i et tomt felles lager.
    static func velg(eget: String?, delt: Delt) -> (domene: String, del: String?) {
        // Port og IP-adresse finnes bare i denne appen, og blir stående til brukeren bytter.
        if let eget, !kanDeles(eget) { return (eget, nil) }
        return switch delt {
        case .domene(let d): (d, nil)
        case .tomt: (eget ?? "", eget)
        case .ugyldig, .ukjent: (eget ?? "", nil)
        }
    }

    /// Hører domenet til hjemmenettet?
    static func erLokalt(_ d: String) -> Bool {
        let vert = String(d.split(separator: ":").first ?? "")
        if vert.hasSuffix(".local") || vert.hasSuffix(".lan") || vert.hasSuffix(".home.arpa") { return true }
        let t = vert.split(separator: ".").compactMap { Int($0) }
        guard t.count == 4 else { return false }
        return t[0] == 10 || t[0] == 127 || (t[0] == 192 && t[1] == 168) || (t[0] == 172 && (16...31).contains(t[1]))
    }

    /// En ren HTTPS-adresse uten sti, bruker, søk eller anker.
    static func rentOpphav(_ s: String) -> String? {
        guard let c = URLComponents(string: s.trimmet), c.scheme?.lowercased() == "https", let vert = c.host, !vert.isEmpty,
              c.user == nil, c.password == nil, c.query == nil, c.fragment == nil, c.path.isEmpty || c.path == "/",
              (1...65535).contains(c.port ?? 443) else { return nil }
        return "https://" + vert.lowercased() + (c.port.map { ":\($0)" } ?? "")
    }
}

/// Statuskodene i paringen. nil betyr at appen skal fortsette.
nonisolated enum Paring {
    static let varighet: TimeInterval = 180

    enum Startsvar: Equatable { case skjoldOS, skjoldCloud, feil(Innloggingsfeil) }

    /// Hva svaret på `pair-start` betyr. `gyldig` er sann når svaret har feltene fra Skjold OS.
    /// Feil hos Skjold OS sender aldri brukeren videre til Skjold Cloud.
    static func start(_ status: Int, gyldig: Bool) -> Startsvar {
        switch status {
        case 200 where gyldig: .skjoldOS
        case 400, 403: .feil(.ingenTilgang)
        case 408: .feil(.ingenKontakt)
        case 429: .feil(.forMange)
        case 500...: .feil(.serverfeil)
        case 200..<500: .skjoldCloud
        default: .feil(.ugyldigSvar)
        }
    }

    static func hent(_ status: Int, brukt: TimeInterval) -> Innloggingsfeil? {
        switch status {
        case 200, 202: nil
        case 429: .forMange
        case 401: .utloept
        case 404: brukt >= varighet ? .utloept : .avslaatt
        case 500...: .serverfeil
        default: brukt >= varighet ? .utloept : .ugyldigSvar
        }
    }
}

/// Svaret nettleservinduet sender tilbake til appen fra Skjold Cloud.
nonisolated enum Retur {
    /// Leser svaret. Adressen, og `state` som appen laget selv, må stemme.
    static func les(_ u: URL, retur: String, state: String) throws -> [String: String] {
        guard let c = URLComponents(url: u, resolvingAgainstBaseURL: false), let r = URLComponents(string: retur), !state.isEmpty,
              c.scheme?.lowercased() == r.scheme, c.host == r.host, ["", "/"].contains(c.path),
              c.user == nil, c.password == nil, c.port == nil, c.fragment == nil else { throw Innloggingsfeil.ugyldigSvar }
        var ut: [String: String] = [:]
        for q in c.queryItems ?? [] {
            guard ut[q.name] == nil else { throw Innloggingsfeil.ugyldigSvar }
            ut[q.name] = q.value ?? ""
        }
        guard ut["state"] == state else { throw Innloggingsfeil.ugyldigSvar }
        return ut
    }

    /// Adressen til Huske-serveren kontoen har.
    static func server(_ felt: [String: String]) throws -> String {
        switch felt["error"] {
        case "ingen": throw Innloggingsfeil.ingenTjeneste
        case .some: throw Innloggingsfeil.avbrutt
        case nil: break
        }
        guard let s = felt["server"].flatMap(Domene.rentOpphav) else { throw Innloggingsfeil.ugyldigSvar }
        return s
    }

    /// Engangskoden som byttes mot en tilgang.
    static func kode(_ felt: [String: String]) throws -> String {
        switch felt["error"] {
        case "access_denied": throw Innloggingsfeil.avslaatt
        case .some: throw Innloggingsfeil.ikkeGodkjent
        case nil: break
        }
        guard let k = felt["code"], !k.isEmpty else { throw Innloggingsfeil.ugyldigSvar }
        return k
    }
}
