import Foundation

/// En ny oppgave mens den skrives. Teksten fyller ut feltene, og det brukeren velger selv, vinner alltid.
/// Forhåndsvisningen og lagringen bruker det samme resultatet.
nonisolated struct Skriving: Equatable, Sendable {
    enum Felt: Hashable, Sendable { case dag, minutt, gjentakelse, varsel, prioritet, liste }

    /// Verdiene siden oppgaven lages fra, for eksempel datoen i dag eller en liste.
    let start: Utkast
    private(set) var tekst = ""
    private(set) var utkast: Utkast
    private(set) var tolket = Tolket()
    private(set) var avvist: [Avvist] = []
    private(set) var egne: Set<Felt> = []
    private var egneEtiketter: [String]?
    private var tekstetiketter: [String] = []

    init(start: Utkast) {
        self.start = start
        utkast = start
    }

    /// Grensen er den samme på alle enhetene.
    static let maks = 200
    var forLang: Bool { utkast.tittel.utf16.count > Self.maks }
    var kanLagres: Bool { !utkast.tittel.trimmet.isEmpty && !forLang && tolket.valg.isEmpty }
    var urort: Bool { tekst.trimmet.isEmpty && utkast == start }

    /// Det tolkeren trenger fra omgivelsene. Bytt den når minuttet skifter eller listene endres.
    struct Omgivelser: Equatable, Sendable {
        var idag: Dag
        var naa: Int
        var steder = Steder()
        /// Varselet en oppgave får når teksten har et klokkeslett. Uten verdi er det av.
        var vanligVarsel: Int?
    }

    mutating func skriv(_ ny: String, _ o: Omgivelser) {
        guard ny != tekst else { return }
        tekst = ny
        avvist.removeAll { !NorskTekst.finnes($0, i: ny) }
        beregn(o)
    }

    /// Beholder uttrykket på denne plassen som vanlig tekst.
    mutating func avvis(_ s: Tolket.Spenn, _ o: Omgivelser) {
        guard let a = NorskTekst.avvis(fra: s.fra, til: s.til, i: tekst) else { return }
        avvist.append(a)
        beregn(o)
    }

    /// Brukeren velger én av datoene som ikke stemmer med hverandre. De andre blir stående i tittelen.
    mutating func velg(_ v: Tolket.Datovalg, _ o: Omgivelser) {
        let andre = tolket.valg.filter { $0 != v }.compactMap { NorskTekst.avvis(fra: $0.fra, til: $0.til, i: tekst) }
        avvist += andre
        egne.remove(.dag)
        beregn(o)
    }

    /// Endringer brukeren gjør i feltene.
    mutating func endre(_ ny: Utkast, _ o: Omgivelser) {
        let g = utkast
        if ny.dag != g.dag { egne.insert(.dag) }
        if ny.minutt != g.minutt { egne.insert(.minutt) }
        if ny.gjentakelse != g.gjentakelse { egne.insert(.gjentakelse) }
        if ny.varselFoer != g.varselFoer { egne.insert(.varsel) }
        if ny.prioritet != g.prioritet { egne.insert(.prioritet) }
        if ny.listeId != g.listeId || ny.seksjonId != g.seksjonId { egne.insert(.liste) }
        if ny.etiketter != g.etiketter { egneEtiketter = ny.etiketter.filter { !tekstetiketter.contains($0) } }
        let tittel = utkast.tittel
        utkast = ny
        utkast.tittel = tittel
        beregn(o)
    }

    /// Regner ut alt på nytt fra teksten og valgene.
    mutating func beregn(_ o: Omgivelser) {
        var steder = o.steder
        if egne.contains(.liste) { steder.valgt = utkast.listeId?.uuidString }
        var vern: Set<Tolket.Slag> = []
        if egne.contains(.dag) {
            vern.insert(.dato)
            // Uten dato kan oppgaven heller ikke ha klokkeslett eller gjentas.
            if utkast.dag == nil { vern.formUnion([.klokke, .gjentakelse]) }
        }
        if egne.contains(.minutt) { vern.insert(.klokke) }
        if egne.contains(.gjentakelse) { vern.insert(.gjentakelse) }
        if egne.contains(.prioritet) { vern.insert(.prioritet) }

        var alle = avvist
        var t = NorskTekst.tolk(tekst, idag: o.idag, naa: o.naa, avvist: alle, steder: steder)
        for _ in 0..<8 {
            var bort = t.spenn.filter { vern.contains($0.slag) }.compactMap { NorskTekst.avvis(fra: $0.fra, til: $0.til, i: tekst) }
            if vern.contains(.dato) { bort += t.valg.compactMap { NorskTekst.avvis(fra: $0.fra, til: $0.til, i: tekst) } }
            bort.removeAll { alle.contains($0) }
            if bort.isEmpty { break }
            alle += bort
            t = NorskTekst.tolk(tekst, idag: o.idag, naa: o.naa, avvist: alle, steder: steder)
        }
        tolket = t

        utkast.tittel = t.tittel
        if !egne.contains(.dag) { utkast.dag = t.valg.isEmpty ? t.dag ?? start.dag : nil }
        if !egne.contains(.minutt) { utkast.minutt = t.minutt ?? start.minutt }
        if !egne.contains(.gjentakelse) { utkast.gjentakelse = t.gjentakelse ?? start.gjentakelse }
        if !egne.contains(.prioritet) { utkast.prioritet = t.prioritet > 0 ? t.prioritet : start.prioritet }
        if !egne.contains(.liste) {
            let funnet = t.liste.flatMap(UUID.init(uuidString:))
            utkast.listeId = funnet ?? start.listeId
            utkast.seksjonId = funnet == nil || funnet == start.listeId ? start.seksjonId : nil
        }
        if !egne.contains(.varsel) { utkast.varselFoer = t.minutt == nil ? start.varselFoer : o.vanligVarsel }
        if egne.contains(.dag), utkast.dag == nil {
            if !egne.contains(.minutt) { utkast.minutt = nil }
            if !egne.contains(.gjentakelse) { utkast.gjentakelse = nil }
            if !egne.contains(.varsel) { utkast.varselFoer = nil }
        }
        tekstetiketter = t.etiketter
        utkast.etiketter = Array(Set((egneEtiketter ?? start.etiketter) + t.etiketter)).sorted()
        if t.valg.isEmpty { utkast.rett(idag: o.idag) }
    }
}
