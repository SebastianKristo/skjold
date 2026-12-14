import Foundation

/* ---------------- Innlimte meldinger i Kalender («GLIMT FORSTÅR») ---------------- */
// En SMS eller e-post om en time blir en kort avtale: «Frisørtime – Påhåret Studio Hoff», 📍 «Hoffsveien 4, Skøyen», dato fra
// meldingen, klokkeslett bare når meldingen sier det, og telefon, avbestilling og hele meldingen i notatet.
// Serveren gjør det samme (public/js/innlimt-melding.js). Denne kopien er reserven uten nett og forhåndsvisningen før serveren
// svarer. Fasit for begge: shared/testvektorer/innlimte-meldinger.json (HomelabTests/InnlimtMeldingTests.swift).

struct KalMelding: Equatable {
    /// Teksten ser ut som en innlimt melding (ellers brukes den vanlige tolkingen).
    var melding: Bool
    var type: String
    var label: String
    /// «Frisørtime – Påhåret Studio Hoff» (høyst ca. 40 tegn).
    var title: String
    var business: String?
    var address: String?
    var phone: String?
    var cancel: String?
    /// Klokkeslettet i meldingen (minutter etter midnatt), eller nil: tiden er ikke oppgitt og skal ikke gjettes.
    var start: Int?
    var end: Int?
    /// Telefon, avbestilling og hele meldingen.
    var note: String
}

enum KalMeldingCore {
    /// (mønster, type, tittel). Mer spesifikke først.
    static let types: [(String, String, String)] = [
        ("eu-?\\s?kontroll|periodisk\\s+kjøretøykontroll|(?<![a-zæøå])pkk(?![a-zæøå])", "eu-kontroll", "EU-kontroll"),
        ("teoriprøve", "teoriprøve", "Teoriprøve"),
        ("førerprøve|oppkjøring", "førerprøve", "Førerprøve"),
        ("blodprøve", "blodprøve", "Blodprøve"),
        ("tannlege|tannklinikk|tannhelse|tannpleier|tannbehandling|dental|kjeveortoped", "tannlege", "Tannlegetime"),
        ("veterinær|dyrlege|dyreklinikk|dyresykehus", "veterinær", "Veterinærtime"),
        ("fotterapeut|fotpleie|fotklinikk", "fotterapeut", "Fotterapeut"),
        ("fysio|kiropraktor|naprapat|osteopat|manuellterapeut", "fysio", "Fysioterapi"),
        ("psykolog", "psykolog", "Psykologtime"),
        ("optiker|synsam|specsavers|interoptik|brilleland", "optiker", "Optikertime"),
        ("massasje|massør", "massasje", "Massasje"),
        ("hudpleie|hudklinikk|hudterapeut|negl|vippe|bryn|ansiktsbehandling", "hudpleie", "Hudpleie"),
        ("vaksin", "vaksine", "Vaksinasjon"),
        ("fastlege|legetime|legekontor|legesenter|legevakt|helsestasjon|poliklinikk|(?<![a-zæøå])legen?(?![a-zæøå])", "lege", "Legetime"),
        ("verksted|bilverksted|bilservice|dekkskift|dekkhotell|hjulskift|mekaniker|(?<![a-zæøå])service\\s+på\\s+bilen|(?<![a-zæøå])bilen\\s+(?:din|deres)(?![a-zæøå])", "verksted", "Verkstedtime"),
        ("fris(?:ø|o)r|hårsalong|salong|klipp|barber|hair|cutters|(?<![a-zæøå])hår|påhår", "frisør", "Frisørtime"),
    ]

    static let phone: String = "(?:\\+47[\\s-]?)?(?<![\\d.:])\\d{2}[\\s-]?\\d{2}[\\s-]?\\d{2}[\\s-]?\\d{2}(?![\\d.:])|(?<![\\d.:])\\d{3}[\\s-]\\d{2}[\\s-]\\d{3}(?![\\d.:])"
    private static let street: String = "(?:veien|vegen|vei|veg|gata|gate|gaten|plass|plassen|allé|alle|torg|torget|bakken|stien|kaia|brygge|bryggen|løkka|haugen|ringen|svingen|lia)"
    private static let notPlace: String = "^(?:kl|klokka|klokken|i|på|den|og|til|fra|om|for|med|hos|kan|er|ved|etter|før|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|neste|tlf|telefon|vi|du|dere|husk|velkommen|avtale|time|timen|hilsen|mvh)$"
    private static let noise: String = "^(?:nb\\b|nb!|obs\\b|obs!|viktig|husk|merk\\b|ps\\b|unngå gebyr|avbestill|avbestilling|endring|svar\\s+stopp|ring\\s+oss|tlf|telefon)|kan ikke besvares|unngå gebyr|gebyr|(^|[^a-zæøå])avbestill|ikke møtt|svar\\s+(?:stopp|ja|nei)\\b"
    private static let keepUpper: Set<String> = ["AS", "ASA", "DA", "ANS", "SA", "BA", "AB", "OUS", "UNN", "NAV", "DNB"]

    /* ---------- Hele tolkningen ---------- */

    static func tolk(_ text: String) -> KalMelding {
        let orig: String = text.replacingOccurrences(of: "\r\n", with: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        let lo: String = orig.lowercased()
        let business: String? = avsender(orig)
        var kind: (String, String, String)? = nil
        if let b = business { kind = types.first(where: { (x: (String, String, String)) -> Bool in test(x.0, b.lowercased()) }) }
        if kind == nil { kind = types.first(where: { (x: (String, String, String)) -> Bool in test(x.0, lo) }) }
        let label: String = kind?.2 ?? ""
        let tid: (Int, Int?)? = klokkeslett(orig)
        let tlf: String? = telefon(orig)
        let avb: String? = avbestilling(orig)
        var lines: [String] = []
        if let tlf { lines.append("Tlf: " + tlf) }
        if let avb { lines.append("Avbestilling: " + avb) }
        let note: String = lines.isEmpty ? orig : lines.joined(separator: "\n") + "\n\n" + orig
        return KalMelding(melding: erMelding(orig), type: kind?.1 ?? "annet", label: label, title: tittel(label, business), business: business,
                          address: adresse(orig), phone: tlf, cancel: avb, start: tid?.0, end: tid?.1, note: note)
    }

    /// Ser teksten ut som en innlimt melding (SMS, e-post, påminnelse)?
    static func erMelding(_ text: String) -> Bool {
        let t: String = clean(text)
        if t.count < 50 { return false }
        let lo: String = t.lowercased()
        var score: Int = 0
        if t.count >= 80 { score += 1 }
        if sentences(text).count >= 2 { score += 1 }
        if test("(?<![a-zæøå])(hilsen|mvh|m\\.v\\.h)(?![a-zæøå])", lo) { score += 1 }
        if test("(?<![a-zæøå])(tlf|telefon|tel|ring\\s+oss)(?![a-zæøå])", lo) || test(phone, t) { score += 1 }
        if test("minner\\s+(?:deg\\s+|dere\\s+)?om|påminnelse|velkommen\\s+til|du\\s+har\\s+(?:en\\s+)?(?:time|avtale)|bekreft(?:else|er)", lo) { score += 1 }
        if test("(?<![a-zæøå])(avtale|avtalen|time|timen|timeavtale|bestilt|booket|booking)(?![a-zæøå])", lo) { score += 1 }
        if test("avbestill|avlys|kan\\s+ikke\\s+besvares|svar\\s+(?:ja|nei|stopp)|gebyr", lo) { score += 1 }
        if test("(?:(?<![\\p{L}])[A-ZÆØÅ]{2,}(?![\\p{L}])[\\s,.!:]+){3,}", t, ci: false) { score += 1 }
        return score >= 3
    }

    /// Klokkeslettet meldingen faktisk sier («kl 14», «kl. 09.30», «14:30»), som (start, slutt) i minutter. Telefonnumre teller ikke.
    static func klokkeslett(_ text: String) -> (Int, Int?)? {
        let t: String = " " + replace(phone, text, " ").replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression) + " "
        func ok(_ h: Int, _ m: Int) -> Bool { h >= 0 && h <= 23 && m >= 0 && m <= 59 }
        if let g = groups("(?:kl\\.?|klokka|klokken)?\\s*(?<![\\d.:])(\\d{1,2})[:.](\\d{2})\\s*(?:-|–|—|til)\\s*(\\d{1,2})[:.](\\d{2})(?![\\d.:])", t) {
            let a: Int = Int(g[1]) ?? 99, b: Int = Int(g[2]) ?? 99, c: Int = Int(g[3]) ?? 99, d: Int = Int(g[4]) ?? 99
            if ok(a, b) && ok(c, d) && (g[0].contains(":") || test("kl|klokk", g[0]) || b > 12) { return (a * 60 + b, c * 60 + d) }
        }
        if let g = groups("(?<![a-zæøå])(?:kl\\.?|klokka|klokken)\\s*(\\d{1,2})(?:[:.](\\d{2}))?(?!\\d)", t) {
            let a: Int = Int(g[1]) ?? 99, b: Int = Int(g[2]) ?? 0
            if ok(a, b) { return (a * 60 + b, nil) }
        }
        if let g = groups("(?<![\\d.:])(\\d{1,2}):(\\d{2})(?![\\d:])", t) {
            let a: Int = Int(g[1]) ?? 99, b: Int = Int(g[2]) ?? 99
            if ok(a, b) { return (a * 60 + b, nil) }
        }
        for g in allGroups("(?<![\\d.:])(\\d{1,2})\\.(\\d{2})(?![\\d.:]|\\.\\d)", t) {
            let a: Int = Int(g[1]) ?? 99, b: Int = Int(g[2]) ?? 99
            if b > 12 && ok(a, b) { return (a * 60 + b, nil) }
        }
        return nil
    }

    /// Adressen i meldingen («Hoffsveien 4, Skøyen»), eller nil.
    static func adresse(_ text: String) -> String? {
        let one: String = text.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "[ \\t]+", with: " ", options: .regularExpression)
        if let g = groups("(?:^|[^\\p{L}])(?:ny\\s+)?(?:adresse|adressen|oppmøtested|oppmøte|møtested)(?:\\s+er|\\s+blir|\\s*:)\\s*([^\\n;!?]+?)(?=\\s*(?:\\n|;|[.!?](?:\\s|$)|$))", one) {
            if let a = tidy(g[1]), !test(phone, a) { return a }
        }
        let st: String = "(?<![\\p{L}])([\\p{L}][\\p{L}.-]*" + street + "(?:\\s+[\\p{L}]+)?)\\s+(\\d{1,4}(?:\\s?[A-Za-z](?![\\p{L}]))?)(?![\\d:]|\\.\\d)(?:\\s*,?\\s*(\\d{4}\\s+)?([\\p{L}][\\p{L}-]+)(?=\\s*(?:[.,;!?\\n]|$)))?"
        if let g = groups(st, one) {
            var city: String = ""
            if !g[4].isEmpty && !test(notPlace, g[4]) { city = ", " + (g[3].isEmpty ? "" : g[3].trimmingCharacters(in: .whitespaces) + " ") + g[4] }
            return tidy(g[1] + " " + g[2] + city)
        }
        return nil
    }

    private static func tidy(_ s: String) -> String? {
        var a: String = replace("[\\s,.:;–-]+$", clean(s), "")
        if a.isEmpty { return nil }
        if let m = groups("^(.+?\\s\\d{1,4}(?:\\s?[A-Za-z](?![\\p{L}]))?)(?:\\s*,\\s*|\\s+)(?:(\\d{4})\\s+)?([\\p{L}][\\p{L}-]+(?:\\s[\\p{L}][\\p{L}-]+)?)$", a),
           !test(notPlace, m[3].components(separatedBy: " ").first ?? "") {
            a = m[1].trimmingCharacters(in: .whitespaces) + ", " + (m[2].isEmpty ? "" : m[2] + " ") + m[3]
        }
        let parts: [String] = a.components(separatedBy: ",").map { (p: String) -> String in p.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        a = parts.map { (p: String) -> String in (p == p.uppercased() && test("[A-ZÆØÅ]{2}", p, ci: false)) ? niceCase(p) : cap(p) }.joined(separator: ", ")
        return a.count > 80 ? String(a.prefix(80)).trimmingCharacters(in: .whitespaces) : a
    }

    /// Telefonnummeret («22 49 01 73»), eller nil.
    static func telefon(_ text: String) -> String? {
        guard let g = groups(phone, text) else { return nil }
        return clean(g[0])
    }

    /// Setningene om avbestilling eller gebyr, eller nil.
    static func avbestilling(_ text: String) -> String? {
        let s: [String] = sentences(text).filter { (x: String) -> Bool in test("avbestill|avlys|gebyr|ikke\\s+møtt", x) }
        if s.isEmpty { return nil }
        let out: String = s.map { (x: String) -> String in
            clean(replace("(?:^|\\s)(?:på\\s+)?(?:tlf|telefon)\\.?\\s*$", replace(phone, x, ""), ""))
        }.filter { !$0.isEmpty }.joined(separator: " ")
        if out.isEmpty { return nil }
        let end: String = test("[.!?]$", out) ? out : out + "."
        return cap(end)
    }

    /// Navnet på stedet: signaturen («Hilsen X», «Mvh X»), «fra X» eller «hos X».
    static func avsender(_ text: String) -> String? {
        let orig: String = text.replacingOccurrences(of: "\r\n", with: "\n")
        var found: String? = nil
        let sig: String = "(?:^|[\\s.!?,;])(med\\s+vennlig\\s+hilsen|vennlig\\s+hilsen|beste\\s+hilsen|hilsen\\s+fra|hilsen|mvh|m\\.v\\.h\\.?)(?![a-zæøå])\\.?[\\s,:]*"
        let ns: NSString = orig as NSString
        for r in ranges(sig, orig) {
            let rest: String = ns.substring(from: r.location + r.length)
            if let n = cleanName(rest) { found = n }
        }
        if found == nil, let g = groups("(?:påminnelse|melding|sms|varsel|beskjed|hilsen|time|timebekreftelse|bekreftelse)\\s+fra\\s+([^\\n:,!?()]{2,50})", orig) {
            found = cleanName(replace("\\s+(?:kl|på|den|om|i|til|for)(?![a-zæøå]).*$", g[1], ""))
        }
        if found == nil, let g = groups("(?<![\\p{L}])hos\\s+([A-ZÆØÅ][\\p{L}.&'-]*(?:\\s+[A-ZÆØÅ][\\p{L}.&'-]*){0,4})", orig, ci: false) {
            found = replace("[.,]+$", g[1], "")
        }
        guard let f = found, !f.isEmpty else { return nil }
        return niceCase(f)
    }

    private static func cleanName(_ s: String) -> String? {
        let first: String = split("\\n|[.!?](?:\\s|$)|\\s(?:tlf|telefon|tel|ring)\\b|\\s+-\\s+|[,;]", s).first ?? ""
        var n: String = clean(replace(phone, first, ""))
        n = replace("[\\s,.:;–-]+$", n, "").trimmingCharacters(in: .whitespaces)
        if n.count < 2 || n.count > 50 || n.split(separator: " ").count > 6 { return nil }
        if !test("^[A-ZÆØÅ0-9]", n, ci: false) || test("^(?:oss|meg|deg|dere|seg|vi|dem)$", n) || test("^\\d+$", n) { return nil }
        if test(noise, n) || test(phone, n) || test("^(?:ny\\s+)?adresse\\b", n) { return nil }
        return n
    }

    /// «PÅHÅRET Studio Hoff» → «Påhåret Studio Hoff».
    static func niceCase(_ name: String) -> String {
        let s: String = clean(name)
        var out: String = ""
        var word: String = ""
        func flush() {
            if word.isEmpty { return }
            let letters: String = word.filter { (c: Character) -> Bool in c.isLetter }
            if letters.count < 2 || letters != letters.uppercased() || keepUpper.contains(word) { out += word } else { out += String(word.prefix(1)) + word.dropFirst().lowercased() }
            word = ""
        }
        for c in s {
            if c.isLetter || c.isNumber { word.append(c) } else { flush(); out.append(c) }
        }
        flush()
        return cap(out)
    }

    /// «Frisørtime» + «Påhåret Studio Hoff» → «Frisørtime – Påhåret Studio Hoff», høyst ca. 40 tegn.
    static func tittel(_ label: String, _ business: String?) -> String {
        guard let b = business, !b.isEmpty else { return label.isEmpty ? "Avtale" : label }
        if label.isEmpty { return kort(b, 40) }
        let room: Int = 40 - label.count - 3
        return label + " – " + kort(b, Swift.max(12, room))
    }

    private static func kort(_ s: String, _ max: Int) -> String {
        let t: String = clean(s)
        if t.count <= max { return t }
        var out: String = ""
        for w in t.split(separator: " ") {
            let next: String = out.isEmpty ? String(w) : out + " " + String(w)
            if next.count > max - 1 { break }
            out = next
        }
        return (out.isEmpty ? String(t.prefix(max - 1)) : out) + "…"
    }

    /* ---------- Hjelpere ---------- */

    static func clean(_ s: String) -> String {
        s.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    }

    private static func cap(_ s: String) -> String {
        guard let f = s.first else { return s }
        return String(f).uppercased() + s.dropFirst()
    }

    static func sentences(_ text: String) -> [String] {
        let t: String = replace("(?<=[.!?])\\s+", text.replacingOccurrences(of: "\r\n", with: "\n"), "\n")
        return t.components(separatedBy: "\n").map { (x: String) -> String in clean(x) }.filter { !$0.isEmpty }
    }

    private static func rx(_ p: String, ci: Bool) -> NSRegularExpression? {
        try? NSRegularExpression(pattern: p, options: ci ? [.caseInsensitive] : [])
    }

    static func test(_ p: String, _ s: String, ci: Bool = true) -> Bool {
        guard let re = rx(p, ci: ci) else { return false }
        return re.firstMatch(in: s, options: [], range: NSRange(location: 0, length: (s as NSString).length)) != nil
    }

    private static func make(_ m: NSTextCheckingResult, _ ns: NSString) -> [String] {
        var g: [String] = []
        for i in 0..<m.numberOfRanges {
            let r: NSRange = m.range(at: i)
            g.append(r.location == NSNotFound ? "" : ns.substring(with: r))
        }
        return g
    }

    /// Gruppene i første treff ([0] = hele treffet, tomme grupper = ""), eller nil.
    static func groups(_ p: String, _ s: String, ci: Bool = true) -> [String]? {
        guard let re = rx(p, ci: ci) else { return nil }
        let ns: NSString = s as NSString
        guard let m = re.firstMatch(in: s, options: [], range: NSRange(location: 0, length: ns.length)) else { return nil }
        return make(m, ns)
    }

    private static func allGroups(_ p: String, _ s: String) -> [[String]] {
        guard let re = rx(p, ci: true) else { return [] }
        let ns: NSString = s as NSString
        return re.matches(in: s, options: [], range: NSRange(location: 0, length: ns.length)).map { (m: NSTextCheckingResult) -> [String] in make(m, ns) }
    }

    private static func ranges(_ p: String, _ s: String) -> [NSRange] {
        guard let re = rx(p, ci: true) else { return [] }
        return re.matches(in: s, options: [], range: NSRange(location: 0, length: (s as NSString).length)).map { (m: NSTextCheckingResult) -> NSRange in m.range }
    }

    static func replace(_ p: String, _ s: String, _ with: String) -> String {
        guard let re = rx(p, ci: true) else { return s }
        return re.stringByReplacingMatches(in: s, options: [], range: NSRange(location: 0, length: (s as NSString).length), withTemplate: NSRegularExpression.escapedTemplate(for: with))
    }

    private static func split(_ p: String, _ s: String) -> [String] {
        replace(p, s, "\u{1}").components(separatedBy: "\u{1}")
    }

    /// «14:30» (for testene og forhåndsvisningen).
    static func hm(_ m: Int) -> String {
        let h: Int = m / 60, mi: Int = m % 60
        return (h < 10 ? "0" : "") + String(h) + ":" + (mi < 10 ? "0" : "") + String(mi)
    }
}
