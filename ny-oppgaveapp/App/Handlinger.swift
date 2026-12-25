import Observation
import SwiftData
import SwiftUI
import WidgetKit

struct Melding: Identifiable {
    let id = UUID()
    let tekst: String
    var angre: (() -> Void)?
}

/// Alt som endrer oppgaver går gjennom her, så hver handling lagres, varsles og kan angres likt.
@MainActor
@Observable
final class Handlinger {
    static let delt = Handlinger()

    let lager: ModelContainer
    var melding: Melding?
    /// Lageret kunne ikke åpnes. Endringer varer bare til appen lukkes.
    let midlertidig: Bool
    /// Oppgaver som er krysset av, men som ennå kan avbrytes med et nytt trykk.
    private(set) var ventende: Set<UUID> = []
    @ObservationIgnored private var oppdrag: [UUID: Task<Void, Never>] = [:]
    @ObservationIgnored private var skjul: Task<Void, Never>?

    var kontekst: ModelContext { lager.mainContext }

    private init() {
        let iMinnet = Demo.aktiv
        if let l = try? Lager.lag(iMinnet: iMinnet) {
            lager = l
            midlertidig = false
        } else if let l = try? Lager.lag(iMinnet: true) {
            lager = l
            midlertidig = true
        } else {
            fatalError("Databasen kunne ikke opprettes")
        }
        Lager.rydd(kontekst)
        Lager.innboks(i: kontekst)
        try? kontekst.save()
    }

    // MARK: Lagring og meldinger

    func lagre() {
        do { try kontekst.save() } catch { meld("Endringen kunne ikke lagres") }
        WidgetCenter.shared.reloadAllTimelines()
        Varsler.delt.planleggSnart()
    }

    func meld(_ tekst: String, angre: (() -> Void)? = nil) {
        skjul?.cancel()
        let ny = Melding(tekst: tekst, angre: angre)
        withAnimation(.snappy(duration: 0.25)) { melding = ny }
        AccessibilityNotification.Announcement(tekst).post()
        var tid = UIAccessibility.isVoiceOverRunning ? 12.0 : 5.0
        #if DEBUG
        if Demo.aktiv { tid = 40 } // testmaskinen kan bruke lang tid på ett trykk
        #endif
        skjul = Task { [weak self, tid] in
            try? await Task.sleep(for: .seconds(tid))
            guard !Task.isCancelled else { return }
            withAnimation(.snappy(duration: 0.25)) { self?.melding = nil }
        }
    }

    func angre() {
        guard let a = melding?.angre else { return }
        skjul?.cancel()
        withAnimation(.snappy(duration: 0.25)) {
            melding = nil
            a()
        }
        lagre()
    }

    /// Husker verdiene som kan endres, og gir tilbake en funksjon som setter dem slik de var.
    private func minne(_ oppgaver: [Oppgave]) -> () -> Void {
        let foer = oppgaver.map { o in
            (o, o.dagTall, o.minutt, o.ankerDag, o.varselFoer, o.flagget, o.fullfoert, o.antallUtsatt, o.rekkefoelge, o.slettet)
        }
        let sted = oppgaver.map { ($0.liste, $0.seksjon, $0.etiketter) }
        return {
            for (f, s) in zip(foer, sted) {
                let o = f.0
                (o.dagTall, o.minutt, o.ankerDag, o.varselFoer) = (f.1, f.2, f.3, f.4)
                (o.flagget, o.fullfoert, o.antallUtsatt, o.rekkefoelge, o.slettet) = (f.5, f.6, f.7, f.8, f.9)
                (o.liste, o.seksjon, o.etiketter) = s
            }
        }
    }

    private func endre(_ oppgaver: [Oppgave], _ tekst: String, _ gjor: (Oppgave) -> Void) {
        guard !oppgaver.isEmpty else { return }
        let angre = minne(oppgaver)
        withAnimation(.snappy(duration: 0.28)) { oppgaver.forEach(gjor) }
        lagre()
        meld(tekst, angre: angre)
    }

    // MARK: Fullføre

    func erMerket(_ o: Oppgave) -> Bool { o.erFullfoert || ventende.contains(o.id) }

    /// Raden blir stående et øyeblikk, og et nytt trykk avbryter.
    func trykkHake(_ o: Oppgave) {
        let id = o.id
        if ventende.contains(id) {
            oppdrag.removeValue(forKey: id)?.cancel()
            withAnimation(.snappy(duration: 0.2)) { _ = ventende.remove(id) }
            return
        }
        if o.erFullfoert {
            Haptikk.spill(.lett)
            endre([o], "Åpnet igjen") { $0.fullfoert = nil }
            return
        }
        Haptikk.spill(.fullfoert)
        withAnimation(.snappy(duration: 0.2)) { _ = ventende.insert(id) }
        oppdrag[id] = Task { [weak self] in
            try? await Task.sleep(for: .seconds(0.7))
            guard !Task.isCancelled else { return }
            self?.avslutt([o])
        }
    }

    func fullforVentende() {
        guard !ventende.isEmpty else { return }
        let ider = ventende
        oppdrag.values.forEach { $0.cancel() }
        let alle = (try? kontekst.fetch(FetchDescriptor<Oppgave>())) ?? []
        avslutt(alle.filter { ider.contains($0.id) })
    }

    func fullfor(_ oppgaver: [Oppgave]) {
        Haptikk.spill(.fullfoert)
        avslutt(oppgaver.filter { !$0.erFullfoert })
    }

    private func avslutt(_ oppgaver: [Oppgave]) {
        guard !oppgaver.isEmpty else { return }
        let angre = minne(oppgaver)
        var neste: [Oppgave] = []
        withAnimation(.smooth(duration: 0.4)) {
            for o in oppgaver {
                if let n = o.fullfoer(i: kontekst) { neste.append(n) }
                ventende.remove(o.id)
                oppdrag[o.id] = nil
            }
        }
        lagre()
        let tekst = if oppgaver.count > 1 {
            "\(oppgaver.count) er fullført"
        } else if let d = neste.first?.dag {
            "Fullført. Kommer igjen \(Norsk.relativ(d, idag: .idag).lowercased())"
        } else {
            "Fullført"
        }
        meld(tekst) { [kontekst] in
            angre()
            neste.forEach { kontekst.delete($0) }
        }
    }

    // MARK: Andre handlinger

    func utsett(_ oppgaver: [Oppgave], til dag: Dag) {
        endre(oppgaver, "Utsatt til \(Norsk.relativ(dag, idag: .idag).lowercased())") {
            $0.dag = dag
            $0.ankerDag = $0.ankerDag ?? dag.dag
            $0.antallUtsatt += 1
        }
    }

    func utsettEnTime(_ o: Oppgave, naa: Date = .now) {
        let t = naa.addingTimeInterval(3600)
        endre([o], "Utsatt til kl. \(Norsk.klokke(Klokke.minutt(t)))") {
            $0.dag = Dag(t)
            $0.minutt = Klokke.minutt(t)
            $0.varselFoer = 0
            $0.antallUtsatt += 1
        }
    }

    func settDato(_ oppgaver: [Oppgave], dag: Dag?, minutt: Int?) {
        endre(oppgaver, "\(Norsk.antall(oppgaver.count, "oppgave", "oppgaver")) er endret") {
            $0.dag = dag
            $0.ankerDag = dag?.dag
            $0.minutt = dag == nil ? nil : minutt
            if dag == nil {
                $0.varselFoer = nil
                $0.gjentakelse = nil
            }
        }
    }

    func flagg(_ oppgaver: [Oppgave], _ paa: Bool) {
        Haptikk.spill(.lett)
        endre(oppgaver, paa ? "Flagget" : "Flagget er fjernet") { $0.flagget = paa }
    }

    func flytt(_ oppgaver: [Oppgave], til liste: Liste, seksjon: Seksjon? = nil) {
        endre(oppgaver, "Flyttet til \(seksjon?.navn ?? liste.navn)") {
            $0.liste = liste
            $0.seksjon = seksjon
        }
    }

    func merk(_ oppgaver: [Oppgave], med navn: String) {
        let e = Utkast.etikett(navn, i: kontekst)
        endre(oppgaver, "Merket med #\(navn)") { o in
            if !o.etikettNavn.contains(navn) { o.etiketter = (o.etiketter ?? []) + [e] }
        }
    }

    func slett(_ oppgaver: [Oppgave]) {
        Haptikk.spill(.advarsel)
        let naa = Date.now
        endre(oppgaver, oppgaver.count == 1 ? "Slettet" : "\(oppgaver.count) oppgaver er slettet") { $0.slettet = naa }
    }

    func kopier(_ o: Oppgave) {
        let n = o.kopi(i: kontekst)
        lagre()
        meld("Kopiert") { [kontekst] in kontekst.delete(n) }
    }

    func sorterOm(_ oppgaver: [Oppgave], fra: IndexSet, til: Int) {
        var ny = oppgaver
        ny.move(fromOffsets: fra, toOffset: til)
        let plasser = oppgaver.map(\.rekkefoelge).sorted()
        let angre = minne(oppgaver)
        for (i, o) in ny.enumerated() {
            // Like verdier får et lite tillegg, så rekkefølgen alltid er entydig.
            o.rekkefoelge = plasser[i] + Double(i) * 0.000_1
        }
        Haptikk.spill(.lett)
        lagre()
        meld("Flyttet", angre: angre)
    }

    func leggTil(_ u: Utkast) {
        let o = Oppgave(tittel: u.tittel)
        kontekst.insert(o)
        u.bruk(paa: o, i: kontekst)
        Haptikk.spill(.lett)
        lagre()
        let sted = u.dag.map { Norsk.relativ($0, idag: .idag).lowercased() + (u.minutt.map { " kl. " + Norsk.klokke($0) } ?? "") }
        meld("Lagt til " + (sted ?? "i \(o.liste?.navn ?? "Innboks")")) { [kontekst] in kontekst.delete(o) }
        if u.varselFoer != nil { Varsler.delt.spoerVedBehov() }
    }

    // MARK: Lister

    func slettListe(_ l: Liste) {
        guard !l.erInnboks else { return }
        Haptikk.spill(.advarsel)
        let naa = Date.now, oppgaver = l.synligeOppgaver
        withAnimation {
            l.slettet = naa
            oppgaver.forEach { $0.slettet = naa }
        }
        lagre()
        meld("Listen er slettet") {
            l.slettet = nil
            oppgaver.forEach { $0.slettet = nil }
        }
    }

    func slettSeksjon(_ s: Seksjon) {
        let liste = s.liste, navn = s.navn, plass = s.rekkefoelge, oppgaver = s.oppgaver ?? []
        withAnimation {
            oppgaver.forEach { $0.seksjon = nil }
            kontekst.delete(s)
        }
        lagre()
        meld("Seksjonen er slettet, oppgavene er beholdt") { [kontekst] in
            let n = Seksjon(navn: navn, rekkefoelge: plass)
            kontekst.insert(n)
            n.liste = liste
            oppgaver.forEach { $0.seksjon = n }
        }
    }

    func slettSmart(_ s: Smartliste) {
        let navn = s.navn, regler = s.regler, plass = s.rekkefoelge
        withAnimation { kontekst.delete(s) }
        lagre()
        meld("Smartlisten er slettet") { [kontekst] in
            let n = Smartliste(navn: navn, regler: regler)
            n.rekkefoelge = plass
            kontekst.insert(n)
        }
    }

    // MARK: Widget

    /// Fullfører det som ble krysset av i widgeten mens appen var lukket.
    func hentFraWidget() {
        let ider = Set((UserDefaults.felles.stringArray(forKey: Fellesomraade.widgetFullfoert) ?? []).compactMap(UUID.init))
        guard !ider.isEmpty else {
            Varsler.delt.planleggSnart()
            return
        }
        let alle = (try? kontekst.fetch(FetchDescriptor<Oppgave>())) ?? []
        for o in alle where ider.contains(o.id) { o.fullfoer(i: kontekst) }
        try? kontekst.save()
        UserDefaults.felles.removeObject(forKey: Fellesomraade.widgetFullfoert)
        lagre()
    }
}
