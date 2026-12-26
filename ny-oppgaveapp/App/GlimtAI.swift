import Foundation

enum GlimtAIFeil: Error, LocalizedError, Equatable {
    case adresse, tilgang, kode, modell, svar, stor, nett, tid, lagring, utdatert
    var errorDescription: String? {
        switch self {
        case .adresse: "Bruk en HTTPS-adresse uten sti, brukernavn eller omdirigering."
        case .tilgang: "Tilgangen har utløpt. Koble til Glimt på nytt i Innstillinger."
        case .kode: "Koden er ugyldig eller utløpt. Hent en ny kode."
        case .modell: "Valgt lokal modell er ikke klar. Sjekk Glimt i Innstillinger."
        case .svar: "Glimt ga ikke et gyldig forslag. Prøv med en annen formulering."
        case .stor: "For mye tekst. Kort ned teksten eller velg færre oppgaver."
        case .nett: "Får ikke kontakt med Glimt. Sjekk adressen, sertifikatet og nettet."
        case .tid: "Glimt brukte for lang tid. Prøv igjen."
        case .lagring: "Kunne ikke lagre. Prøv igjen."
        case .utdatert: "Grunnlaget er endret. Be om et nytt forslag."
        }
    }
}

enum GlimtAIValg: String, Codable, Sendable {
    case tolk, del_opp, planlegg, spor
    var navn: String {
        switch self {
        case .tolk: "Spør Glimt"
        case .del_opp: "Del opp"
        case .planlegg: "Planlegg dagen"
        case .spor: "Spør om oppgavene"
        }
    }
}

struct GlimtAIRad: Codable, Sendable, Equatable {
    var ref: String?
    var tittel: String
    var dag: String?
    var minutt: Int?
    var liste: String?
    var prioritet: Int?
    var deler: [String]?
    var notat: String?
}

struct GlimtAIKall: Codable, Sendable {
    let model: String
    let handling: GlimtAIValg
    let tekst: String
    let idag: String
    let minutt: Int
    let tidssone: String
    let lister: [String]
    let oppgaver: [GlimtAIRad]

    func data() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        let data = try encoder.encode(self)
        guard tekst.utf16.count <= 3000, oppgaver.count <= 60, lister.count <= 100,
              String(decoding: data, as: UTF8.self).utf16.count <= 10000 else { throw GlimtAIFeil.stor }
        return data
    }

    static func rens(_ tekst: String) -> String {
        var s = tekst
        #if canImport(Darwin)
        if let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) {
            s = detector.stringByReplacingMatches(in: s, range: NSRange(s.startIndex..., in: s), withTemplate: "[fjernet]")
        }
        #endif
        return s.replacingOccurrences(of: #"(?i)(?:[a-z][\w+.-]*://|www\.|data:|mailto:|(?:[\p{L}\d-]+\.)+[\p{L}]{2,}\b)\S*"#,
                                      with: "[fjernet]", options: .regularExpression)
    }

    static func iso(_ d: Dag) -> String { String(format: "%04d-%02d-%02d", d.aar, d.maaned, d.dag) }

    static func dato(_ s: String?, _ m: Int?, _ sone: String) throws -> Dag? {
        guard let s else {
            if m != nil { throw GlimtAIFeil.svar }
            return nil
        }
        let a = s.split(separator: "-").compactMap { Int($0) }
        guard a.count == 3, (1900...9999).contains(a[0]), (1...12).contains(a[1]),
              (1...Dag.dagerI(maaned: a[1], aar: a[0])).contains(a[2]),
              let tz = TimeZone(identifier: sone) else { throw GlimtAIFeil.svar }
        let dag = Dag(a[0], a[1], a[2])
        var k = Calendar(identifier: .gregorian)
        k.timeZone = tz
        let tid = m ?? 720
        guard iso(dag) == s, (0..<1440).contains(tid), let d = dag.tidspunkt(minutt: tid, kalender: k),
              Dag(d, kalender: k) == dag, Klokke.minutt(d, kalender: k) == tid else { throw GlimtAIFeil.svar }
        return dag
    }
}

struct GlimtAIFlytt: Codable, Sendable {
    let ref: String
    let dag: String
    let minutt: Int?
    let grunn: String
}

struct GlimtAISvar: Codable, Sendable {
    var nye: [GlimtAIRad]?
    var endringer: [GlimtAIFlytt]?
    var rekkefolge: [String]?
    var svar: String?
    var kilder: [String]?
    var usikkert: [String]?

    static func les(_ tekst: String, for kall: GlimtAIKall) throws -> Self {
        guard tekst.utf8.count <= 65536 else { throw GlimtAIFeil.svar }
        let decoder = JSONDecoder()
        var dybde = 0, sitat = false, flukt = false
        var start = tekst.startIndex
        for i in tekst.indices {
            let c = tekst[i]
            if dybde == 0 && c != "{" { continue }
            if flukt { flukt = false; continue }
            if sitat && c == "\\" { flukt = true; continue }
            if c == "\"" { sitat.toggle() }
            if sitat { continue }
            if c == "{" {
                if dybde == 0 { start = i }
                dybde += 1
            } else if c == "}" {
                dybde -= 1
                if dybde == 0, let forslag = try? decoder.decode(Self.self, from: Data(tekst[start...i].utf8)) {
                    return try forslag.sjekk(kall)
                }
            }
        }
        throw GlimtAIFeil.svar
    }

    func sjekk(_ k: GlimtAIKall) throws -> Self {
        let kjent = Set(k.oppgaver.compactMap(\.ref))
        func gyldig(_ s: String, _ maks: Int) -> Bool { !s.trimmet.isEmpty && !["…", "..."].contains(s.trimmet) && s.utf16.count <= maks }
        func filtrer(_ a: [String]) throws -> [String] {
            guard a.count <= 60 else { throw GlimtAIFeil.svar }
            var sett = Set<String>()
            return a.filter { kjent.contains($0) && sett.insert($0).inserted }
        }
        var r = Self()
        guard (usikkert ?? []).count <= 10, (usikkert ?? []).allSatisfy({ gyldig($0, 250) }) else { throw GlimtAIFeil.svar }
        r.usikkert = usikkert
        switch k.handling {
        case .tolk, .del_opp:
            guard let nye, (1...20).contains(nye.count) else { throw GlimtAIFeil.svar }
            r.nye = try nye.map { rad in
                var n = rad
                guard gyldig(n.tittel, 250), (0...3).contains(n.prioritet ?? 0),
                      (n.deler ?? []).count <= 20, (n.deler ?? []).allSatisfy({ gyldig($0, 200) }) else { throw GlimtAIFeil.svar }
                _ = try GlimtAIKall.dato(n.dag, n.minutt, k.tidssone)
                // Små modeller kan gjenta eksemplet i instruksen ordrett.
                if k.handling == .tolk && ["bak brød", "vask vinduer"].contains(n.tittel.trimmet.lowercased())
                    && !k.tekst.localizedCaseInsensitiveContains(n.tittel.trimmet) { throw GlimtAIFeil.svar }
                n.ref = nil
                n.notat = nil
                if !k.lister.contains(n.liste ?? "") { n.liste = nil }
                return n
            }
            if k.handling == .del_opp {
                guard nye.count == 1, (3...7).contains(nye[0].deler?.count ?? 0) else { throw GlimtAIFeil.svar }
            }
        case .planlegg:
            guard (endringer ?? []).count <= 60 else { throw GlimtAIFeil.svar }
            var brukt = Set<String>()
            r.endringer = try (endringer ?? []).filter { f in
                guard kjent.contains(f.ref) else { return false }
                guard brukt.insert(f.ref).inserted, gyldig(f.grunn, 250),
                      try GlimtAIKall.dato(f.dag, f.minutt, k.tidssone) != nil else { throw GlimtAIFeil.svar }
                return true
            }
            r.rekkefolge = try filtrer(rekkefolge ?? [])
            if let svar, gyldig(svar, 400) { r.svar = svar }
            guard r.endringer?.isEmpty == false || r.rekkefolge?.isEmpty == false else { throw GlimtAIFeil.svar }
        case .spor:
            guard let svar, gyldig(svar, 900) else { throw GlimtAIFeil.svar }
            r.kilder = try filtrer(kilder ?? [])
            guard r.kilder?.isEmpty == false || (kilder ?? []).isEmpty else { throw GlimtAIFeil.svar }
            r.svar = svar
        }
        return r
    }
}

protocol GlimtAI: Sendable {
    func forslag(_ kall: GlimtAIKall) async throws -> GlimtAISvar
}

#if DEBUG
struct GlimtAISimulert: GlimtAI {
    var svar: @Sendable (GlimtAIKall) async throws -> GlimtAISvar
    func forslag(_ kall: GlimtAIKall) async throws -> GlimtAISvar {
        let r = try await svar(kall)
        try Task.checkCancellation()
        return try r.sjekk(kall)
    }
}
#endif
