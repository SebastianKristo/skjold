import Foundation
import SwiftData

/// Oversetter mellom oppgavene på telefonen og feltene i kontrakten.
@MainActor
enum Feltkart {
    /// Ikonene nettsiden kaller noe annet.
    private static let ikoner = [
        "list.bullet": "liste", "house": "hus", "person.2": "folk", "bag": "pose", "mountain.2": "fjell", "briefcase": "koffert",
        "car": "bil", "heart": "hjerte", "book": "bok", "airplane": "fly", "tray": "skuff",
    ]
    static func ikonUt(_ s: String) -> String { ikoner[s] ?? s }
    static func ikonInn(_ s: String?) -> String {
        guard let s else { return "list.bullet" }
        if let sf = ikoner.first(where: { $0.value == s })?.key { return sf }
        if s == "inn" { return "tray" }
        return ListeArk.ikoner.contains { $0.0 == s } ? s : "list.bullet"
    }

    private static func ms(_ d: Date?) -> Verdi { d.map { .tall(($0.timeIntervalSince1970 * 1000).rounded()) } ?? .tom }
    private static func dato(_ v: Verdi) -> Date? { v.nummer.map { Date(timeIntervalSince1970: $0 / 1000) } }

    // MARK: Ut

    static func felt(_ m: Mappe) -> Felter { ["name": .tekst(m.navn.trimmet), "pos": .tall(m.rekkefoelge)] }

    static func felt(_ l: Liste) -> Felter {
        // Innboksen eies av serveren. Bare seksjonene er brukerens.
        var f: Felter = ["sections": .liste(l.sorterteSeksjoner.map { .objekt(["id": .tekst($0.fjern), "n": .tekst($0.navn.trimmet)]) })]
        if l.erInnboks { return f }
        f["name"] = .tekst(l.navn.trimmet)
        f["icon"] = .tekst(ikonUt(l.ikon))
        f["folder"] = Verdi(l.mappe?.slettet == nil ? l.mappe?.fjern : nil)
        f["pos"] = .tall(l.rekkefoelge)
        return f
    }

    static func felt(_ o: Oppgave, innboks: String) -> Felter {
        let deler = o.sorterteDeloppgaver.filter { !$0.tittel.trimmet.isEmpty }
        return [
            "title": .tekst(o.tittel.trimmet), "note": .tekst(o.notat.trimmet), "list": .tekst(o.liste?.fjern ?? innboks),
            "section": Verdi(o.seksjon?.fjern), "due": Verdi(o.dag?.iso),
            "time": Verdi(o.dag == nil ? nil : o.minutt.map { String(format: "%02d:%02d", $0 / 60, $0 % 60) }),
            "rep": .tekst(o.gjentakelse?.kode ?? "none"), "alarm": Verdi(o.varselFoer), "prio": Verdi(o.prioritet), "flag": .bryter(o.flagget),
            "tags": .liste(o.etikettNavn.map(Verdi.tekst)),
            "subs": .liste(deler.map { .objekt(["id": .tekst($0.fjern), "n": .tekst($0.tittel.trimmet), "done": .bryter($0.fullfoert)]) }),
            "link": Verdi(Lenke.url(o.lenke)?.absoluteString), "done": .bryter(o.erFullfoert), "doneAt": ms(o.fullfoert),
            "pos": .tall(o.rekkefoelge), "snoozeUntil": ms(o.utsattTil),
        ]
    }

    static func felt(_ k: Kommentar) -> Felter { ["task": Verdi(k.oppgave?.fjern), "text": .tekst(k.tekst.trimmet)] }
    static func felt(_ b: Bilde) -> Felter { ["task": Verdi(b.oppgave?.fjern), "name": .tekst(b.navn.isEmpty ? "Bilde.jpg" : b.navn)] }

    static func felt(_ s: Smartliste) -> Felter {
        let r = s.regler
        var regler: Felter = ["minPrio": Verdi(r.minstePrioritet), "flag": .bryter(r.flagget)]
        if let e = r.etikett { regler["tag"] = .tekst(e) }
        if r.nesteSjuDager { regler["days"] = .tall(7) }
        return ["name": .tekst(s.navn.trimmet), "rules": .objekt(regler), "pos": .tall(s.rekkefoelge)]
    }

    // MARK: Inn. Bare feltene i `velg` skrives.

    static func bruk(_ f: Felter, _ velg: Set<String>, paa m: Mappe) {
        if velg.contains("name"), let n = f.hent("name").streng { m.navn = n }
        if velg.contains("pos"), let p = f.hent("pos").nummer { m.rekkefoelge = p }
    }

    static func bruk(_ f: Felter, _ velg: Set<String>, paa l: Liste, mapper: [String: Mappe], i k: ModelContext) {
        if velg.contains("name"), let n = f.hent("name").streng { l.navn = n }
        if velg.contains("icon") { l.ikon = ikonInn(f.hent("icon").streng) }
        if velg.contains("pos"), let p = f.hent("pos").nummer { l.rekkefoelge = p }
        if velg.contains("folder") { l.mappe = f.hent("folder").streng.flatMap { mapper[$0] } }
        if let farge = f.hent("color").streng, l.farge != farge { l.farge = farge }
        let delt = f.hent("shared").sann
        if l.delt != delt { l.delt = delt }
        guard velg.contains("sections") else { return }
        let ny = f.hent("sections").rekke
        for s in l.seksjoner ?? [] where !ny.contains(where: { $0["id"].streng == s.fjern }) {
            for o in s.oppgaver ?? [] { o.seksjon = nil }
            l.seksjoner?.removeAll { $0 === s }
            k.delete(s)
        }
        for (i, v) in ny.enumerated() {
            guard let id = v["id"].streng, let navn = v["n"].streng else { continue }
            if let s = l.seksjoner?.first(where: { $0.fjern == id }) {
                if s.navn != navn { s.navn = navn }
                if s.rekkefoelge != Double(i) { s.rekkefoelge = Double(i) }
            } else {
                let s = Seksjon(navn: navn, rekkefoelge: Double(i))
                s.fjernId = id
                s.id = FjernID.lokal(id)
                k.insert(s)
                s.liste = l
            }
        }
    }

    static func bruk(_ f: Felter, _ velg: Set<String>, paa o: Oppgave, lister: [String: Liste], innboks: Liste?, i k: ModelContext) {
        func sett(_ n: String, _ gjor: (Verdi) -> Void) { if velg.contains(n) { gjor(f.hent(n)) } }
        sett("title") { if let s = $0.streng { o.tittel = s } }
        sett("note") { o.notat = $0.streng ?? "" }
        sett("list") { v in o.liste = v.streng.flatMap { lister[$0] } ?? innboks }
        if velg.contains("section") || velg.contains("list") {
            let id = f.hent("section").streng
            o.seksjon = id.flatMap { id in o.liste?.seksjoner?.first { $0.fjern == id } }
        }
        sett("due") { v in
            o.dag = v.streng.flatMap(Dag.init(iso:))
            o.ankerDag = o.dag?.dag
        }
        sett("time") { v in
            let t = (v.streng ?? "").split(separator: ":").compactMap { Int($0) }
            o.minutt = t.count == 2 ? t[0] * 60 + t[1] : nil
        }
        sett("rep") { o.gjentakelse = $0.streng.flatMap(Gjentakelse.init(kode:)) }
        sett("alarm") { o.varselFoer = $0.heltall }
        sett("prio") { o.prioritet = max(0, min(3, $0.heltall ?? 0)) }
        sett("flag") { o.flagget = $0.sann }
        sett("tags") { v in o.etiketter = Set(v.rekke.compactMap(\.streng)).sorted().map { Utkast.etikett($0, i: k) } }
        sett("link") { o.lenke = $0.streng ?? "" }
        sett("pos") { if let p = $0.nummer { o.rekkefoelge = p } }
        sett("snoozeUntil") { o.utsattTil = dato($0) }
        if velg.contains("done") || velg.contains("doneAt") { o.fullfoert = f.hent("done").sann ? dato(f.hent("doneAt")) ?? o.fullfoert ?? .now : nil }
        if let d = dato(f.hent("created")), abs(d.timeIntervalSince(o.opprettet)) > 1 { o.opprettet = d }
        sett("subs") { v in
            let ny = v.rekke
            for d in o.deloppgaver ?? [] where !ny.contains(where: { $0["id"].streng == d.fjern }) {
                o.deloppgaver?.removeAll { $0 === d }
                k.delete(d)
            }
            for (i, x) in ny.enumerated() {
                guard let id = x["id"].streng, let navn = x["n"].streng else { continue }
                if let d = o.deloppgaver?.first(where: { $0.fjern == id }) {
                    if d.tittel.trimmet != navn { d.tittel = navn }
                    if d.fullfoert != x["done"].sann { d.fullfoert = x["done"].sann }
                    if d.rekkefoelge != Double(i) { d.rekkefoelge = Double(i) }
                } else {
                    let d = Deloppgave(id: FjernID.lokal(id), tittel: navn, fullfoert: x["done"].sann, rekkefoelge: Double(i))
                    d.fjernId = id
                    k.insert(d)
                    d.oppgave = o
                }
            }
        }
    }

    static func bruk(_ f: Felter, _ velg: Set<String>, paa x: Kommentar, oppgaver: [String: Oppgave]) {
        if velg.contains("text"), let t = f.hent("text").streng { x.tekst = t }
        if velg.contains("task") || x.oppgave == nil { x.oppgave = f.hent("task").streng.flatMap { oppgaver[$0] } }
        x.min = f.hent("mine").sann
        x.avNavn = f.hent("byName").streng ?? ""
        if let d = dato(f.hent("created")) { x.opprettet = d }
        x.redigert = dato(f.hent("edited"))
    }

    static func bruk(_ f: Felter, _ velg: Set<String>, paa b: Bilde, oppgaver: [String: Oppgave]) {
        if velg.contains("name"), let n = f.hent("name").streng { b.navn = n }
        if velg.contains("task") || b.oppgave == nil { b.oppgave = f.hent("task").streng.flatMap { oppgaver[$0] } }
        b.mime = f.hent("mime").streng ?? b.mime
        b.stoerrelse = f.hent("size").heltall ?? b.stoerrelse
    }

    static func bruk(_ f: Felter, _ velg: Set<String>, paa s: Smartliste) {
        if velg.contains("name"), let n = f.hent("name").streng { s.navn = n }
        if velg.contains("pos"), let p = f.hent("pos").nummer { s.rekkefoelge = p }
        guard velg.contains("rules") else { return }
        let r = f.hent("rules")
        s.regler = SmartRegler(etikett: r["tag"].streng, minstePrioritet: r["minPrio"].heltall ?? 0, flagget: r["flag"].sann, nesteSjuDager: (r["days"].heltall ?? 0) > 0)
    }

    /// Navnet på et felt i en konflikt.
    static func navn(_ felt: String) -> String {
        ["title": "Tittel", "note": "Notat", "list": "Liste", "section": "Seksjon", "due": "Dato", "time": "Klokkeslett", "rep": "Gjentakelse",
         "alarm": "Varsel", "prio": "Prioritet", "flag": "Flagg", "tags": "Etiketter", "subs": "Deloppgaver", "link": "Lenke", "done": "Fullført",
         "name": "Navn", "icon": "Ikon", "folder": "Mappe", "sections": "Seksjoner", "text": "Tekst", "rules": "Regler", "snoozeUntil": "Utsatt"][felt] ?? felt
    }

    /// Verdien slik den kan vises for brukeren.
    static func vis(_ felt: String, _ v: Verdi, lister: [Liste]) -> String {
        switch v {
        case .tom: return "Ingen"
        case .bryter(let b): return b ? "Ja" : "Nei"
        case .tall(let t):
            if felt == "prio" { return Prioritet.tekst(Int(t)) }
            if felt == "alarm" { return Varseltid.tekst(Int(t)) }
            return "\(Int(t))"
        case .tekst(let s):
            if s.isEmpty { return "Ingen" }
            if felt == "due", let d = Dag(iso: s) { return Norsk.relativ(d, idag: .idag) }
            if felt == "time" { return s.replacingOccurrences(of: ":", with: ".") }
            if felt == "rep" { return Gjentakelse(kode: s)?.navn ?? "Aldri" }
            if felt == "list" { return lister.first { $0.fjern == s }?.navn ?? "En annen liste" }
            if felt == "section" { return lister.flatMap { $0.seksjoner ?? [] }.first { $0.fjern == s }?.navn ?? "En annen seksjon" }
            return s
        case .liste(let l): return l.isEmpty ? "Ingen" : l.compactMap { $0.streng ?? $0["n"].streng }.joined(separator: ", ")
        case .objekt: return "Endret"
        }
    }
}
