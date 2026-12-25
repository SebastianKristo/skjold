import Foundation

/// Det appen forstår av en setning som «ring mamma i morgen kl. 18».
nonisolated struct Tolket: Equatable, Sendable {
    var tittel = ""
    var dag: Dag?
    var minutt: Int?
    var gjentakelse: Gjentakelse?
    var prioritet = 0
    var etiketter: [String] = []
}

nonisolated enum NorskTekst {
    private static let tallord = ["en": 1, "ett": 1, "to": 2, "tre": 3, "fire": 4, "fem": 5, "seks": 6]
    private static let ukedag = "(" + Norsk.ukedager.joined(separator: "|") + ")"
    private static let maaned = "(" + Norsk.maaneder.joined(separator: "|") + ")"
    private static let antall = "(\\d{1,3}|en|ett|to|tre|fire|fem|seks)"

    static func tolk(_ tekst: String, idag: Dag, naa: Int) -> Tolket {
        var r = Tolket()
        var rest = Rest(tekst)
        var fastUkedag = false

        // Gjentakelse først, så «hver uke» ikke leses som noe annet.
        rest.ta("(annenhver uke|hverdager|hver dag|hver uke|hver måned|hvert år)") {
            r.gjentakelse = Gjentakelse(rawValue: $0[1].lowercased())
            return r.gjentakelse != nil
        }
        rest.ta("(hver|annenhver) " + ukedag) {
            guard let u = Norsk.ukedager.firstIndex(of: $0[2].lowercased()) else { return false }
            r.gjentakelse = $0[1].lowercased() == "hver" ? .ukentlig : .annenhverUke
            r.dag = idag.pluss((u - idag.ukedag + 7) % 7)
            fastUkedag = true
            return true
        }

        rest.ta("om " + antall + " (dager|dag|uker|uke)") {
            guard let n = tall($0[1]) else { return false }
            r.dag = idag.pluss(n * ($0[2].lowercased().hasPrefix("u") ? 7 : 1))
            return true
        }
        rest.ta("om " + antall + " (timer|time|minutter|minutt|min)") {
            guard let n = tall($0[1]) else { return false }
            let m = naa + n * ($0[2].lowercased().hasPrefix("t") ? 60 : 1)
            r.dag = idag.pluss(m / 1440)
            r.minutt = m % 1440
            return true
        }

        rest.ta("i overmorgen") { _ in r.dag = idag.pluss(2); return true }
        rest.ta("i morgen tidlig") { _ in r.dag = idag.pluss(1); r.minutt = 480; return true }
        rest.ta("i morgen") { _ in r.dag = idag.pluss(1); return true }
        rest.ta("i dag") { _ in r.dag = idag; return true }
        rest.ta("i kveld") { _ in r.dag = idag; r.minutt = 1140; return true }
        rest.ta("i helgen") { _ in r.dag = idag.erHelg ? idag : idag.pluss(5 - idag.ukedag); return true }
        rest.ta("neste uke") { _ in r.dag = idag.pluss(7 - idag.ukedag); return true }

        if !fastUkedag {
            rest.ta("(?:på |til )?" + ukedag) {
                guard let u = Norsk.ukedager.firstIndex(of: $0[1].lowercased()) else { return false }
                let d = (u - idag.ukedag + 7) % 7
                r.dag = idag.pluss(d == 0 ? 7 : d)
                return true
            }
        }
        rest.ta("(?:den )?(\\d{1,2})\\. ?" + maaned + "(?: (\\d{4}))?") {
            guard let dag = Int($0[1]),
                  let m = Norsk.maaneder.firstIndex(of: $0[2].lowercased()),
                  let dato = nesteDato(dag: dag, maaned: m + 1, aar: Int($0[3]), idag: idag)
            else { return false }
            r.dag = dato
            return true
        }

        rest.ta("(?:kl\\.?|klokka|klokken) ?(\\d{1,2})(?:[.:](\\d{2}))?") {
            guard let t = Int($0[1]), t < 24 else { return false }
            let m = Int($0[2]) ?? 0
            guard m < 60 else { return false }
            r.minutt = t * 60 + m
            return true
        }
        rest.ta("(haster|viktig)") { _ in r.prioritet = 3; return true }

        for _ in 0..<10 {
            let funnet = rest.ta("#([\\p{L}\\d_-]+)", medGrenser: false) {
                let navn = $0[1].lowercased()
                if !r.etiketter.contains(navn) { r.etiketter.append(navn) }
                return true
            }
            if !funnet { break }
        }

        settStart(&r, idag: idag, naa: naa)
        r.tittel = rest.tittel
        return r
    }

    /// Gir oppgaven en startdag når bare klokkeslett eller gjentakelse er skrevet.
    private static func settStart(_ r: inout Tolket, idag: Dag, naa: Int) {
        let passert = (r.minutt ?? 1440) <= naa
        if let g = r.gjentakelse {
            if r.dag == nil { r.dag = g == .hverdager && idag.erHelg ? g.neste(etter: idag, anker: idag.dag) : idag }
            if r.dag == idag && passert { r.dag = g.neste(etter: idag, anker: idag.dag) }
        } else if r.minutt != nil && r.dag == nil {
            r.dag = passert ? idag.pluss(1) : idag
        }
    }

    private static func tall(_ s: String) -> Int? { Int(s) ?? tallord[s.lowercased()] }

    /// Første gyldige dato fra og med i dag. 29. februar gir neste skuddår.
    private static func nesteDato(dag: Int, maaned: Int, aar: Int?, idag: Dag) -> Dag? {
        if let aar {
            guard (1...Dag.dagerI(maaned: maaned, aar: aar)).contains(dag) else { return nil }
            return Dag(aar, maaned, dag)
        }
        for a in idag.aar...(idag.aar + 8) {
            guard (1...Dag.dagerI(maaned: maaned, aar: a)).contains(dag) else { continue }
            let d = Dag(a, maaned, dag)
            if d >= idag { return d }
        }
        return nil
    }

    /// Teksten som gjenstår når datoer og etiketter er lest ut.
    private struct Rest {
        private var s: String
        init(_ s: String) { self.s = s }

        @discardableResult
        mutating func ta(_ moenster: String, medGrenser: Bool = true, _ bruk: ([String]) -> Bool) -> Bool {
            let m = medGrenser ? "(?<![\\p{L}\\d#])" + moenster + "(?![\\p{L}\\d])" : moenster
            guard let re = try? NSRegularExpression(pattern: m, options: .caseInsensitive) else { return false }
            let ns = s as NSString
            guard let treff = re.firstMatch(in: s, range: NSRange(location: 0, length: ns.length)) else { return false }
            let grupper = (0..<treff.numberOfRanges).map { i -> String in
                let o = treff.range(at: i)
                return o.location == NSNotFound ? "" : ns.substring(with: o)
            }
            guard bruk(grupper) else { return false }
            s = ns.replacingCharacters(in: treff.range, with: "\u{1}")
            return true
        }

        var tittel: String {
            s.replacingOccurrences(of: "\u{1}", with: " ")
                .split(whereSeparator: \.isWhitespace)
                .joined(separator: " ")
                .medStorForbokstav
        }
    }
}
