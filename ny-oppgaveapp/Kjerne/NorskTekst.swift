import Foundation

/// Det appen forstår av en setning som «ring mamma i morgen kl. 18».
nonisolated struct Tolket: Equatable, Sendable {
    enum Slag: String, Sendable { case dato, klokke, gjentakelse, prioritet, etikett, sted }

    /// Et uttrykk som er brukt, med plass i originalteksten (UTF-16).
    struct Spenn: Equatable, Sendable {
        var fra: Int
        var til: Int
        var slag: Slag
    }

    struct Datovalg: Equatable, Sendable, Identifiable {
        var dag: Dag
        var fra: Int
        var til: Int
        var id: Int { fra }
    }

    var tittel = ""
    var dag: Dag?
    var minutt: Int?
    var gjentakelse: Gjentakelse?
    var prioritet = 0
    var etiketter: [String] = []
    var spenn: [Spenn] = []
    /// ID-en til en liste brukeren har.
    var liste: String?
    /// To eller flere datoer som ikke stemmer med hverandre. Brukeren må velge.
    var valg: [Datovalg] = []
}

/// Et uttrykk brukeren har bedt om å beholde som tekst. `nr` er hvilken forekomst, fra 0.
nonisolated struct Avvist: Equatable, Sendable {
    var tekst: String
    var nr = 0
}

/// Mappene og listene tolkeren kan plassere oppgaven i.
nonisolated struct Steder: Equatable, Sendable {
    struct Mappe: Equatable, Sendable { var id: String; var navn: String }
    struct Liste: Equatable, Sendable { var id: String; var navn: String; var mappe: String?; var innboks = false }
    var mapper: [Mappe] = []
    var lister: [Liste] = []
    /// Listen brukeren har valgt selv. Den vinner over teksten.
    var valgt: String?
}

/// Samme regler og svar som `felles/tolk.js`. Fasiten er `vektorer.json`.
nonisolated enum NorskTekst {
    private static let tallord = [
        "en": 1, "én": 1, "ett": 1, "to": 2, "tre": 3, "fire": 4, "fem": 5, "seks": 6, "sju": 7, "syv": 7,
        "åtte": 8, "ni": 9, "ti": 10, "elleve": 11, "tolv": 12,
    ]
    private static let engelsk = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    fileprivate static let bokstav = "A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F"
    fileprivate static let foran = "(?<![\(bokstav)0-9#])"
    fileprivate static let etter = "(?![\(bokstav)0-9])"
    private static let ukedag = "(" + Norsk.ukedager.joined(separator: "|") + ")"
    private static let maaned = "(" + Norsk.maaneder.joined(separator: "|") + ")"
    private static let antall = "([0-9]{1,3}|" + tallord.keys.sorted().joined(separator: "|") + ")"

    static func tolk(_ tekst: String, idag: Dag, naa: Int, avvist: [Avvist] = [], steder: Steder = Steder()) -> Tolket {
        var t = Tolker(tekst: tekst, idag: idag, naa: naa)
        t.dekk(avvist)
        t.lesDatoer()
        t.lesResten()
        t.avgjorDato()
        t.finnListe(steder)
        return t.ferdig()
    }

    /// Uttrykket på denne plassen, slik det må oppgis for å bli avvist.
    static func avvis(fra: Int, til: Int, i tekst: String) -> Avvist? {
        let hele = tekst as NSString
        guard fra >= 0, fra < til, til <= hele.length else { return nil }
        let s = hele.substring(with: NSRange(location: fra, length: til - fra))
        let treff = Regler.hent(NSRegularExpression.escapedPattern(for: s))?.matches(in: tekst, range: NSRange(location: 0, length: hele.length)) ?? []
        guard let nr = treff.firstIndex(where: { $0.range.location == fra }) else { return nil }
        return Avvist(tekst: s, nr: nr)
    }

    /// Finnes uttrykket fortsatt i teksten?
    static func finnes(_ a: Avvist, i tekst: String) -> Bool {
        let hele = NSRange(location: 0, length: (tekst as NSString).length)
        return (Regler.hent(NSRegularExpression.escapedPattern(for: a.tekst))?.numberOfMatches(in: tekst, range: hele) ?? 0) > a.nr
    }

    private static func tall(_ s: String) -> Int { Int(s) ?? tallord[s.lowercased()] ?? 0 }

    // MARK: Tolkeren

    private struct Tolker {
        enum Art { case dato, skrevet, ukedag }
        struct Funnet { var dag: Dag, fra: Int, til: Int, art: Art }
        static let brukt = "\u{1}", skjult = "\u{2}"

        let tekst: String
        let idag: Dag
        let naa: Int
        var u: NSString
        var r = Tolket()
        var datoer: [Funnet] = []
        var repDag: Dag?
        var kveld = false
        var retting = false

        init(tekst: String, idag: Dag, naa: Int) {
            self.tekst = tekst
            self.idag = idag
            self.naa = naa
            u = tekst as NSString
        }

        /// Uttrykk brukeren har avvist, dekkes til. Da kan heller ikke en del av dem tolkes.
        mutating func dekk(_ avvist: [Avvist]) {
            let hele = tekst as NSString
            for a in avvist where !a.tekst.isEmpty {
                guard let re = Regler.hent(NSRegularExpression.escapedPattern(for: a.tekst)) else { continue }
                let treff = re.matches(in: tekst, range: NSRange(location: 0, length: hele.length))
                guard treff.indices.contains(a.nr) else { continue }
                erstatt(treff[a.nr].range, med: Self.skjult)
            }
        }

        private mutating func erstatt(_ o: NSRange, med tegn: String) {
            u = u.replacingCharacters(in: o, with: String(repeating: tegn, count: o.length)) as NSString
        }

        /// Finner uttrykket, bruker det og dekker det til. `alle` tar flere treff.
        @discardableResult
        private mutating func ta(
            _ uttrykk: String, _ slag: Tolket.Slag, alle: Bool = false, grenser: Bool = true,
            _ bruk: (inout Self, [String], NSRange) -> Bool
        ) -> Int {
            let m = grenser ? foran + "(?:" + uttrykk + ")" + etter : uttrykk
            guard let re = Regler.hent(m) else { return 0 }
            var fra = 0, antall = 0
            while fra <= u.length,
                  let treff = re.firstMatch(in: u as String, options: [.withTransparentBounds, .withoutAnchoringBounds],
                                            range: NSRange(location: fra, length: u.length - fra)) {
                let o = treff.range
                guard o.length > 0 else { fra = o.location + 1; continue }
                fra = o.location + o.length
                let grupper = (0..<treff.numberOfRanges).map { i -> String in
                    let g = treff.range(at: i)
                    return g.location == NSNotFound ? "" : u.substring(with: g)
                }
                guard bruk(&self, grupper, o) else {
                    if alle { continue }
                    return antall
                }
                r.spenn.append(.init(fra: o.location, til: fra, slag: slag))
                erstatt(o, med: Self.brukt)
                antall += 1
                if !alle || antall >= 10 { return antall }
            }
            return antall
        }

        private mutating func dato(_ uttrykk: String, _ art: Art = .dato, _ finn: (inout Self, [String]) -> Dag?) {
            ta(uttrykk, .dato, alle: true) { t, g, o in
                guard let dag = finn(&t, g) else { return false }
                t.datoer.append(Funnet(dag: dag, fra: o.location, til: o.location + o.length, art: art))
                return true
            }
        }

        // MARK: Kalender

        private func nr(_ navn: String) -> Int { Norsk.ukedager.firstIndex(of: navn.lowercased()) ?? 0 }
        /// Første kommende, aldri i dag.
        private func forste(_ navn: String) -> Dag {
            let d = (nr(navn) - idag.ukedag + 7) % 7
            return idag.pluss(d == 0 ? 7 : d)
        }
        /// I neste kalenderuke, regnet fra mandag.
        private func nesteUke(_ i: Int) -> Dag { idag.pluss(7 - idag.ukedag + i) }
        private func paaEllerEtter(_ d: Dag, _ navn: String) -> Dag {
            navn.isEmpty ? d : d.pluss((nr(navn) - d.ukedag + 7) % 7)
        }
        private func omMaaneder(_ n: String, _ navn: String) -> Dag? {
            tall(n) >= 1 ? paaEllerEtter(idag.plussMaaneder(tall(n), anker: idag.dag), navn) : nil
        }
        private func omUker(_ n: String, _ navn: String) -> Dag? {
            tall(n) >= 1 ? paaEllerEtter(idag.pluss(tall(n) * 7), navn) : nil
        }

        /// Første gyldige dato fra og med i dag. 29. februar gir neste skuddår.
        private func skrevet(_ dag: Int, _ m: Int, _ aar: String) -> Dag? {
            guard (1...12).contains(m), dag >= 1 else { return nil }
            if let a = Int(aar) { return a >= 1900 && dag <= Dag.dagerI(maaned: m, aar: a) ? Dag(a, m, dag) : nil }
            for a in idag.aar...(idag.aar + 8) where dag <= Dag.dagerI(maaned: m, aar: a) && Dag(a, m, dag) >= idag {
                return Dag(a, m, dag)
            }
            return nil
        }

        mutating func lesDatoer() {
            let U = ukedag, M = maaned, N = antall
            // Kalendermåneder og uker, også med ukedag. Må leses før «på tirsdag».
            let mnd = "om +\(N) +(?:måned(?:er)?|måender|mnd)", uker = "om +\(N) +(?:uker|uke)"
            dato("(?:på +)?\(U) +\(mnd)") { t, g in t.omMaaneder(g[2], g[1]) }
            dato("\(mnd)(?: +(?:på +)?\(U))?") { t, g in t.omMaaneder(g[1], g[2]) }
            dato("(?:på +)?\(U) +\(uker)") { t, g in t.omUker(g[2], g[1]) }
            dato("\(uker)(?: +(?:på +)?\(U))?") { t, g in t.omUker(g[1], g[2]) }

            ta("annenhver uke|hverdager|hver dag|hver uke|hver måned|hvert år", .gjentakelse) { t, g, _ in
                t.r.gjentakelse = Gjentakelse(rawValue: g[0].lowercased())
                return true
            }
            if r.gjentakelse == nil {
                ta("(hver|annenhver) \(U)", .gjentakelse) { t, g, _ in
                    t.r.gjentakelse = g[1].lowercased() == "hver" ? .ukentlig : .annenhverUke
                    t.repDag = t.idag.pluss((t.nr(g[2]) - t.idag.ukedag + 7) % 7)
                    return true
                }
            }

            // Frister. «Før» er kalenderdagen før, «innen» tar med dagen.
            dato("(før|innen) (?:den )?(?:(neste|enste|førstkommende|kommende) )?\(U)( som kommer)?") { t, g in
                let neste = ["neste", "enste"].contains(g[2].lowercased()) && g[4].isEmpty
                let d = neste ? t.nesteUke(t.nr(g[3])) : t.forste(g[3])
                return g[1].lowercased() == "før" ? d.pluss(-1) : d
            }
            dato("(?:på +)?\(U) (?:i )?neste uke|neste uke (?:på )?\(U)") { t, g in t.nesteUke(t.nr(g[1].isEmpty ? g[2] : g[1])) }
            dato("(?:til |på |nå )?(?:neste|enste) \(U)( som kommer)?") { t, g in g[2].isEmpty ? t.nesteUke(t.nr(g[1])) : t.forste(g[1]) }
            dato("(?:til |på )?(?:nå )?(?:førstkommende|kommende) \(U)(?: som kommer)?") { t, g in t.forste(g[1]) }
            dato("(?:til |på )?\(U) som kommer") { t, g in t.forste(g[1]) }
            dato("(?:til |i )?neste helg(?:en|a)?") { t, _ in t.idag.pluss(12 - t.idag.ukedag) }
            dato("(?:(?:til |i |nå )(?:nå )?(?:førstkommende |kommende )?|(?:førstkommende |kommende ))helg(?:en|a)?(?: som kommer)?|helg(?:en|a)? som kommer") { t, _ in
                t.idag.pluss(max(0, 5 - t.idag.ukedag)) // i dag når det alt er helg
            }
            dato("(?:on )?next (" + engelsk.joined(separator: "|") + ")") { t, g in
                t.nesteUke(engelsk.firstIndex(of: g[1].lowercased()) ?? 0)
            }

            // Avstand i dager, timer og minutter.
            dato("om \(N) (?:dager|dag)") { t, g in t.idag.pluss(tall(g[1])) }
            dato("om \(N) (timer|time|minutter|minutt|min)") { t, g in
                let m = t.naa + tall(g[1]) * (g[2].lowercased().hasPrefix("t") ? 60 : 1)
                if t.r.minutt == nil { t.r.minutt = m % 1440 }
                return t.idag.pluss(m / 1440)
            }
            dato("i overmorgen") { t, _ in t.idag.pluss(2) }
            dato("i morgen tidlig") { t, _ in
                if t.r.minutt == nil { t.r.minutt = 480 }
                return t.idag.pluss(1)
            }
            dato("i morgen") { t, _ in t.idag.pluss(1) }
            dato("i dag") { t, _ in t.idag }
            dato("i kveld") { t, _ in t.kveld = true; return t.idag }
            dato("neste uke") { t, _ in t.nesteUke(0) }

            // Skrevne datoer. En dato som ikke finnes, blir stående som tekst.
            let mengde = "(?! ?(?:kg|g|gram|l|liter|dl|cl|ml|ss|ts|stk|kopp|pakke|boks)(?![A-Za-zæøåÆØÅ]))"
            dato("(?:den )?([0-9]{1,2})\\.? ?\(M)(?: ([0-9]{4}))?", .skrevet) { t, g in
                t.skrevet(Int(g[1]) ?? 0, (Norsk.maaneder.firstIndex(of: g[2].lowercased()) ?? -1) + 1, g[3])
            }
            dato("([0-9]{4})-([0-9]{2})-([0-9]{2})", .skrevet) { t, g in t.skrevet(Int(g[3]) ?? 0, Int(g[2]) ?? 0, g[1]) }
            dato("([0-9]{1,2})\\.([0-9]{1,2})\\.([0-9]{4})", .skrevet) { t, g in t.skrevet(Int(g[1]) ?? 0, Int(g[2]) ?? 0, g[3]) }
            dato("([0-9]{1,2})/([0-9]{1,2})(?:/([0-9]{4}))?(?!/)\(mengde)", .skrevet) { t, g in
                t.skrevet(Int(g[1]) ?? 0, Int(g[2]) ?? 0, g[3])
            }
            dato("(?:på |til )?\(U)", .ukedag) { t, g in t.forste(g[1]) }
        }

        mutating func lesResten() {
            var klokke: Int?
            func tid(_ a: String, _ b: String) -> Bool {
                guard let t = Int(a), t < 24, let m = b.isEmpty ? 0 : Int(b), m < 60 else { return false }
                klokke = t * 60 + m
                return true
            }
            ta("(?:kl\\.?|klokka|klokken) ?([0-9]{1,2})(?:[.:]([0-9]{2}))?", .klokke) { _, g, _ in tid(g[1], g[2]) }
            if klokke == nil { ta("([0-9]{1,2}):([0-9]{2})", .klokke) { _, g, _ in tid(g[1], g[2]) } }
            if let klokke { r.minutt = klokke } else if kveld { r.minutt = 1140 }

            ta("haster|viktig", .prioritet) { t, _, _ in t.r.prioritet = 3; return true }
            ta("(?<![\(bokstav)0-9])#([\(bokstav)0-9_-]+)", .etikett, alle: true, grenser: false) { t, g, _ in
                let e = g[1].lowercased()
                if !t.r.etiketter.contains(e) { t.r.etiketter.append(e) }
                return true
            }
        }

        /// «Fredag 12. mars» er én dato når ukedagen stemmer. Ellers må brukeren velge.
        mutating func avgjorDato() {
            let faste = datoer.filter { $0.art != .ukedag }
            var ulike: [Funnet] = []
            for d in datoer where d.art != .ukedag || !faste.contains(where: { $0.dag.ukedag == d.dag.ukedag }) {
                if let i = ulike.firstIndex(where: { $0.dag == d.dag }) { ulike[i] = d } else { ulike.append(d) }
            }
            if ulike.count > 1 {
                r.valg = ulike.sorted { $0.fra < $1.fra }.map { .init(dag: $0.dag, fra: $0.fra, til: $0.til) }
                // Ingenting er valgt ennå, så datoene blir stående i tittelen.
                r.spenn.removeAll { $0.slag == .dato }
                return
            }
            r.dag = ulike.first?.dag
            guard r.dag == nil else { return }
            // Startdag når bare klokkeslett eller gjentakelse er skrevet.
            let passert = (r.minutt ?? 1440) <= naa
            if let g = r.gjentakelse {
                var d = repDag ?? (g == .hverdager && idag.erHelg ? g.neste(etter: idag, anker: idag.dag) : idag)
                if d == idag && passert { d = g.neste(etter: idag, anker: idag.dag) }
                r.dag = d
            } else if r.minutt != nil {
                r.dag = passert ? idag.pluss(1) : idag
            }
        }

        // MARK: Plassering

        private static let emner = [
            "garasje": "^(garasje(n|r|dør.*|port.*|tak.*)?|garsasjen?)$",
            "hage": "^(hagen?|gress(et)?|plen(en)?|hekk(en)?|blomsterkass(e|er|ene)|gressplen(en)?)$",
            "museer": "museum(et|er)?$|museer$|museet$",
            "vedlikehold": "^(vannpump[ae]|taket|vedlikehold|takrenne(r|ne)?)$",
            "ut på tur": "^(tur|turen|fjelltur|skogstur|gåtur)$",
        ]

        private func finn(_ m: String, i s: String) -> NSRange? {
            Regler.hent(m)?.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length))?.range
        }

        private func sted(_ navn: String, _ ledd: String) -> NSRange? {
            finn("\(foran)(?:\(ledd)) (?:(?:mappen|listen) )?\(NSRegularExpression.escapedPattern(for: navn))\(etter)", i: u as String)
        }

        /// Slår opp i brukerens egne mapper og lister ved navn. Ingen faste ID-er.
        mutating func finnListe(_ s: Steder) {
            let lavt = tekst.lowercased(), hele = lavt as NSString, alleLedd = "på|i|under|til"
            let ord = (Regler.hent("[\(bokstav)0-9]+")?.matches(in: lavt, range: NSRange(location: 0, length: hele.length)) ?? [])
                .map { hele.substring(with: $0.range) }
            func lav(_ n: String) -> String { n.trimmet.lowercased() }

            if finn("^(?:hente?|levere?)\\s+.+\\shoss?\\s+", i: tekst) != nil {
                retting = finn("\\shoss\\s", i: tekst) != nil
                let arend = s.lister.filter { lav($0.navn) == "ærend" }
                if arend.count == 1 && s.valgt == nil { r.liste = arend[0].id }
            }

            let harAvvist = u.range(of: Self.skjult).location != NSNotFound
            var treff: [(mappe: Steder.Mappe, del: NSRange?)] = []
            for f in s.mapper {
                let navn = lav(f.navn)
                if let del = sted(navn, alleLedd) {
                    treff.append((f, del))
                } else if harAvvist, finn("\(foran)(?:\(alleLedd)) (?:(?:mappen|listen) )?\(NSRegularExpression.escapedPattern(for: navn))\(etter)", i: lavt) != nil {
                    continue
                } else if let med = navn.range(of: " med ") {
                    let hvem = String(navn[med.upperBound...])
                    if !hvem.isEmpty, finn("\(foran)med \(NSRegularExpression.escapedPattern(for: hvem))\(etter)", i: u as String) != nil { treff.append((f, nil)) }
                }
            }
            if treff.count > 1 { return }

            var liste: Steder.Liste?, del: NSRange?
            if let t = treff.first {
                del = t.del
                let inne = s.lister.filter { $0.mappe == t.mappe.id }
                let samlet = " " + ord.joined(separator: " ") + " "
                let passer = inne.filter { l in
                    let navn = lav(l.navn)
                    return ord.contains { w in
                        w == navn || w == navn + "n" || w == navn + "en" || (Self.emner[navn].map { finn($0, i: w) != nil } ?? false)
                    } || samlet.contains(" " + navn + " ")
                }
                liste = if let valgt = s.valgt { inne.first { $0.id == valgt } }
                    else if passer.count == 1 { passer[0] } else if inne.count == 1 { inne[0] } else { nil }
            } else {
                // En liste uten mappe kan nevnes direkte: «på jobb», «i hagen».
                let direkte = s.lister.filter { $0.mappe == nil && !$0.innboks }
                    .compactMap { l in sted(lav(l.navn), "på|i").map { (l, $0) } }
                guard direkte.count == 1, s.valgt == nil || direkte[0].0.id == s.valgt else { return }
                (liste, del) = (direkte[0].0, direkte[0].1)
            }
            guard let liste else { return }
            if let del {
                let sted = Tolket.Spenn(fra: del.location, til: del.location + del.length, slag: .sted)
                guard !uten(r.spenn + [sted]).trimmet.isEmpty else { return }
                r.spenn.append(sted)
            }
            r.liste = liste.id
        }

        private func uten(_ spenn: [Tolket.Spenn]) -> String {
            spenn.sorted { $0.fra > $1.fra }.reduce(tekst as NSString) { t, s in
                t.replacingCharacters(in: NSRange(location: s.fra, length: s.til - s.fra), with: " ") as NSString
            } as String
        }

        mutating func ferdig() -> Tolket {
            r.spenn.sort { $0.fra < $1.fra }
            var t = uten(r.spenn)
            if retting, let o = finn("\\bhoss(?=\\s)", i: t) { t = (t as NSString).replacingCharacters(in: o, with: "hos") }
            r.tittel = t.split(whereSeparator: \.isWhitespace).joined(separator: " ").medStorForbokstav
            return r
        }
    }

    /// Uttrykkene lages én gang. Tolkeren kjører ved hvert tastetrykk.
    private enum Regler {
        // NSCache kan brukes fra flere tråder samtidig.
        nonisolated(unsafe) private static let lager = NSCache<NSString, NSRegularExpression>()
        static func hent(_ m: String) -> NSRegularExpression? {
            if let r = lager.object(forKey: m as NSString) { return r }
            guard let r = try? NSRegularExpression(pattern: m, options: .caseInsensitive) else { return nil }
            lager.setObject(r, forKey: m as NSString)
            return r
        }
    }
}
