import Foundation
import Observation
import SwiftUI
#if canImport(WidgetKit)
import WidgetKit
#endif

/* ---------------- Skjold Huske: tilstanden i appen ---------------- */
// Én kilde: GET /api/huske. Etter hver endring og når sanntid (/api/ws) sier fra, hentes oversikten på nytt (150 ms samling).
// Uten nett: siste oversikt fra hurtiglageret, «Skriv som du snakker» tolkes lokalt (HuskeTolker) og legges i en kø som
// sendes til /api/huske/add når serveren svarer igjen.

enum HuskeUtvalg: Hashable, Codable {
    case smart(String)
    case liste(String)

    var nokkel: String {
        switch self {
        case .smart(let s): return "smart:" + s
        case .liste(let l): return "liste:" + l
        }
    }
}

/// En tekst som venter på nett.
struct HuskeKoPunkt: Codable, Hashable, Identifiable {
    var id: String = UUID().uuidString
    var tekst: String
    var liste: String?
    var visning: String?
    var tittel: String
    var bitTekst: String
}

struct HuskeGruppeVisning: Identifiable, Hashable {
    var id: String
    var gruppe: HuskeGruppe?
    var lister: [HuskeListe]
}

struct HuskeSeksjonVisning: Identifiable, Hashable {
    var id: String
    var tittel: String?
    var tone: String?
    var oppgaver: [HuskeOppgave]
}

@MainActor
@Observable
final class HuskeStore {
    static let delt = HuskeStore()

    // Økten
    var adresse: String = HuskeKonto.lagretAdresse
    var token: String? = HuskeKonto.lagretToken
    var navn: String = HuskeKonto.lagretNavn
    var innlogget: Bool { token != nil }

    // Data
    var oversikt: HuskeOversikt?
    var steder: [HuskeSted] = []
    var innstillinger: HuskeInnstillinger?
    var utsettValg: [HuskeUtsettValg] = []
    var utsettStandard: String = "10m"
    var ko: [HuskeKoPunkt] = []

    // Visning
    var utvalg: HuskeUtvalg? = .smart("na")
    var valgtOppgave: Int?
    /// Lista en lenke (huske://liste/<id>) vil åpne. Stakken på iPhone går dit og nullstiller den.
    var navigerTil: HuskeUtvalg?
    var laster: Bool = false
    var utenNett: Bool = false
    var melding: String?
    var toast: HuskeToast?
    /// Id-en til oppgaven som ble lagt til sist («flytt den til 11» endrer den).
    var forrigeId: Int?

    private var oppfrisking: Task<Void, Never>?
    private var toastJobb: Task<Void, Never>?
    private var sanntid: HuskeSanntid?

    var api: HuskeAPI { HuskeAPI(base: adresse, token: token) }

    init() {
        ko = HuskeLager.lesKo()
        if let d = HuskeLager.lesOversikt(), let o = try? JSONDecoder().decode(HuskeOversikt.self, from: d) { oversikt = o }
        if let s = UserDefaults.standard.string(forKey: "huske.utvalg"), let u = HuskeStore.utvalg(fra: s) { utvalg = u }
        NotificationCenter.default.addObserver(forName: HuskeAPI.utloggetVarsel, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { HuskeStore.delt.loggUt(melding: "Du er logget ut. Logg inn på nytt.") }
        }
    }

    static func utvalg(fra s: String) -> HuskeUtvalg? {
        if s.hasPrefix("smart:") { return .smart(String(s.dropFirst(6))) }
        if s.hasPrefix("liste:") { return .liste(String(s.dropFirst(6))) }
        return nil
    }

    func velg(_ u: HuskeUtvalg?) {
        utvalg = u
        valgtOppgave = nil
        if let u { UserDefaults.standard.set(u.nokkel, forKey: "huske.utvalg") }
    }

    /* ---------- Innlogging ---------- */

    func innloggingFullfort(_ svar: HuskeKonto.Svar, adresse a: String) {
        let ren = HuskeAPI.rydd(a)
        HuskeKonto.lagre(token: svar.token, adresse: ren, navn: svar.navn)
        adresse = ren
        token = svar.token
        navn = svar.navn
        melding = nil
        Task { await start() }
    }

    func loggUt(melding m: String? = nil) {
        guard token != nil else { return }
        HuskeKonto.loggUt()
        token = nil
        oversikt = nil
        valgtOppgave = nil
        melding = m
        sanntid?.stopp()
        sanntid = nil
        HuskeLager.slettOversikt()
        HuskeVarsler.fjernAlle()
        HuskeStedsvarsler.delt.stoppAlle()
    }

    /// Kalles når appen starter eller kommer fram igjen.
    func start() async {
        guard innlogget else { return }
        if sanntid == nil {
            let s = HuskeSanntid { [weak self] type in
                Task { @MainActor in self?.sanntidHendelse(type) }
            }
            sanntid = s
        }
        sanntid?.start(base: adresse, token: token)
        await oppfrisk()
        await sendKo()
        await hentTilleggsdata()
    }

    func gaarIBakgrunnen() {
        sanntid?.stopp()
    }

    private func sanntidHendelse(_ type: String) {
        if type == "notify" {
            Task { await HuskeVarsler.hentKo(api: api) }
        }
        if type != "notify" { HuskePaminnelser.delt.huskeEndret() }
        planleggOppfrisking()
    }

    /// Samler hendelser som kommer tett (150 ms), og henter oversikten én gang.
    func planleggOppfrisking() {
        oppfrisking?.cancel()
        oppfrisking = Task {
            try? await Task.sleep(nanoseconds: 150_000_000)
            if Task.isCancelled { return }
            await oppfrisk()
        }
    }

    func oppfrisk() async {
        guard innlogget else { return }
        laster = true
        defer { laster = false }
        do {
            let (o, rå) = try await api.oversikt()
            oversikt = o
            utenNett = false
            HuskeLager.lagreOversikt(rå)
            #if canImport(WidgetKit)
            WidgetCenter.shared.reloadAllTimelines()
            #endif
            if let valgt = valgtOppgave, oppgave(valgt) == nil { valgtOppgave = nil }
            if case .liste(let l)? = utvalg, !o.lists.contains(where: { $0.id == l }) { utvalg = .smart("na") }
        } catch let f as HuskeFeil {
            if f.utenNett { utenNett = true } else if f.status != 401 { vis(f.melding) }
        } catch {
            utenNett = true
        }
    }

    private func hentTilleggsdata() async {
        let a = api
        if let s = try? await a.steder() { steder = s }
        if let i = try? await a.innstillinger() { innstillinger = i }
        if let u = try? await a.utsettValg() {
            utsettValg = u.options
            if let d = u.standard { utsettStandard = d }
        }
        await HuskeVarsler.planlegg(api: a)
        await HuskeVarsler.hentKo(api: a)
        await HuskeStedsvarsler.delt.oppdater(api: a)
    }

    /* ---------- Oppslag ---------- */

    func oppgave(_ id: Int) -> HuskeOppgave? { oversikt?.items.first { $0.id == id } }
    func liste(_ id: String?) -> HuskeListe? {
        guard let id else { return nil }
        return oversikt?.lists.first { $0.id == id }
    }
    func person(_ id: String?) -> HuskePerson? {
        guard let id else { return nil }
        return oversikt?.members.first { $0.id == id }
    }

    func tittel(_ u: HuskeUtvalg?) -> String {
        switch u {
        case .smart(let s)?: return HuskeStore.smartNavn(s, fraServer: oversikt?.smart.first { $0.id == s }?.name)
        case .liste(let l)?: return liste(l)?.name ?? "Liste"
        case nil: return "Huske"
        }
    }

    /// Navnene på de faste listene i Apple-appene. Id-ene er serverens (na, fremover, merket, meg, alt, gjort); «haster» er
    /// appens egen (oppgavene med urgent). Ukjente lister får navnet serveren ga.
    static func smartNavn(_ id: String, fraServer: String? = nil) -> String {
        switch id {
        case "na": return "I dag"
        case "fremover": return "Planlagt"
        case "alt": return "Alle"
        case "merket": return "Flagget"
        case "haster": return "Haster"
        case "gjort": return "Fullført"
        case "meg": return "Tildelt meg"
        default: return fraServer ?? id
        }
    }

    /// Rekkefølgen på kortene på forsiden og i sidepanelet.
    static let smartRekkefolge = ["na", "fremover", "alt", "merket", "haster", "gjort", "meg"]

    /// De faste listene i rekkefølgen over, med antall. Haster telles her (serveren har ingen egen visning for den ennå).
    var smartLister: [HuskeSmart] {
        let fra = oversikt?.smart ?? []
        var ut: [HuskeSmart] = HuskeStore.smartRekkefolge.map { id in
            if id == "haster" {
                return HuskeSmart(id: id, name: HuskeStore.smartNavn(id), description: "Det som haster, med varsel", icon: id, count: hasterOppgaver.count)
            }
            var sm = fra.first { $0.id == id } ?? HuskeSmart(id: id, name: id, description: nil, icon: id, count: 0)
            sm.name = HuskeStore.smartNavn(id, fraServer: sm.name)
            return sm
        }
        // Nye faste lister fra serveren kommer sist, så ingenting forsvinner.
        for sm in fra where !HuskeStore.smartRekkefolge.contains(sm.id) { ut.append(sm) }
        return ut
    }

    /// Åpne oppgaver som haster, i datorekkefølge (uten dato sist).
    var hasterOppgaver: [HuskeOppgave] {
        (oversikt?.items ?? []).filter { $0.urgent && !$0.done }
            .sorted { ($0.due ?? "9999", $0.time ?? "99", $0.id) < ($1.due ?? "9999", $1.time ?? "99", $1.id) }
    }

    /// Søket: tittel, notat og underoppgaver. Åpne først, så de fullførte.
    func sok(_ tekst: String) -> [HuskeOppgave] {
        let q = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty, let o = oversikt else { return [] }
        let treff = o.items.filter { t in
            t.title.localizedCaseInsensitiveContains(q) || (t.note ?? "").localizedCaseInsensitiveContains(q)
                || t.subs.contains { $0.n.localizedCaseInsensitiveContains(q) }
        }
        return treff.filter { !$0.done } + treff.filter { $0.done }
    }

    /// Seksjonene for det som er valgt, i serverens rekkefølge.
    func seksjoner(_ u: HuskeUtvalg?) -> [HuskeSeksjonVisning] {
        guard let o = oversikt, let u else { return [] }
        let finn: ([Int]) -> [HuskeOppgave] = { ids in ids.compactMap { id in o.items.first { $0.id == id } } }
        switch u {
        case .smart("haster"):
            let h = hasterOppgaver
            return h.isEmpty ? [] : [HuskeSeksjonVisning(id: "haster", tittel: nil, tone: nil, oppgaver: h)]
        case .smart(let s):
            return (o.views[s] ?? []).map { HuskeSeksjonVisning(id: $0.key, tittel: $0.title, tone: $0.tone, oppgaver: finn($0.ids)) }
                .filter { !$0.oppgaver.isEmpty }
        case .liste(let l):
            guard let liste = o.lists.first(where: { $0.id == l }) else { return [] }
            return [HuskeSeksjonVisning(id: "apne", tittel: nil, tone: nil, oppgaver: finn(liste.order))]
        }
    }

    func ferdige(iListe id: String) -> [HuskeOppgave] {
        guard let o = oversikt, let l = o.lists.first(where: { $0.id == id }) else { return [] }
        return l.doneIds.compactMap { i in o.items.first { $0.id == i } }
    }

    /// Lista nye oppgaver havner i (lista som er åpen, ellers standardlista).
    var aktivListe: String? {
        if case .liste(let l)? = utvalg { return l }
        return nil
    }

    var aktivVisning: String? {
        if case .smart(let s)? = utvalg { return s }
        return nil
    }

    /// Visningen serveren kjenner (merket, meg, na …). Haster er appens egen og sendes ikke; der settes urgent etterpå.
    var serverVisning: String? { aktivVisning == "haster" ? nil : aktivVisning }

    /// Gruppene med listene sine, og listene uten gruppe til slutt.
    var gruppert: [HuskeGruppeVisning] {
        guard let o = oversikt else { return [] }
        var ut: [HuskeGruppeVisning] = []
        for g in o.groups {
            ut.append(HuskeGruppeVisning(id: g.id, gruppe: g, lister: g.lists.compactMap { id in o.lists.first { $0.id == id } }))
        }
        let resten = o.ungrouped.compactMap { id in o.lists.first { $0.id == id } }
        let brukt = Set(o.groups.flatMap { $0.lists } + o.ungrouped)
        let ukjente = o.lists.filter { !brukt.contains($0.id) }
        if !resten.isEmpty || !ukjente.isEmpty { ut.append(HuskeGruppeVisning(id: "uten-gruppe", gruppe: nil, lister: resten + ukjente)) }
        return ut
    }

    /* ---------- Melding og toast ---------- */

    func vis(_ tekst: String) {
        visToast(HuskeToast(text: tekst, detail: nil))
    }

    func visToast(_ t: HuskeToast) {
        toast = t
        toastJobb?.cancel()
        toastJobb = Task {
            try? await Task.sleep(nanoseconds: 3_200_000_000)
            if !Task.isCancelled { toast = nil }
        }
    }

    /// Kjører et kall, viser feilen som den er, og henter oversikten på nytt.
    func utfor(_ handling: @escaping (HuskeAPI) async throws -> String?) {
        let a = api
        Task {
            do {
                if let t = try await handling(a), !t.isEmpty { vis(t) }
            } catch let f as HuskeFeil {
                vis(f.utenNett ? "Ingen nett. Prøv igjen når du er tilkoblet." : f.melding)
            } catch {
                vis("Noe gikk galt.")
            }
            await oppfrisk()
            await HuskeVarsler.planlegg(api: a)
        }
    }

    /* ---------- Oppgavene ---------- */

    func veksleFerdig(_ t: HuskeOppgave) {
        if t.done {
            utfor { try await $0.endre(t.id, ["done": false]); return nil }
        } else {
            HuskeVarsler.fjern(oppgave: t.id)
            utfor { try await $0.ferdig(t.id).toast }
        }
    }

    func veksleMerket(_ t: HuskeOppgave) {
        utfor { try await $0.endre(t.id, ["flag": !t.flag]); return nil }
    }

    func veksleHaster(_ t: HuskeOppgave) {
        utfor { try await $0.endre(t.id, ["urgent": !t.urgent]); return nil }
    }

    func utsett(_ t: HuskeOppgave, valg: String? = nil) {
        utfor { try await $0.utsett(t.id, valg: valg).toast }
    }

    func endre(_ t: HuskeOppgave, _ felt: [String: Any]) {
        utfor { try await $0.endre(t.id, felt); return nil }
    }

    func slett(_ t: HuskeOppgave) {
        if valgtOppgave == t.id { valgtOppgave = nil }
        HuskeVarsler.fjern(oppgave: t.id)
        utfor { try await $0.slett(t.id); return "Slettet" }
    }

    func flytt(_ id: Int, tilListe: String) {
        utfor { try await $0.flytt(id, tilListe: tilListe); return "Flyttet" }
    }

    /// Dra og slipp i en liste: hele rekkefølgen sendes (PUT /api/huske/lists/:id/order).
    func flyttIListe(_ listeId: String, fra: IndexSet, til: Int) {
        guard var o = oversikt, let i = o.lists.firstIndex(where: { $0.id == listeId }) else { return }
        var ids = o.lists[i].order
        ids.move(fromOffsets: fra, toOffset: til)
        o.lists[i].order = ids
        oversikt = o
        utfor { try await $0.rekkefølge(liste: listeId, ids: ids); return nil }
    }

    func nyUnderoppgave(_ t: HuskeOppgave, _ tekst: String) {
        let s = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return }
        utfor { try await $0.nyUnderoppgave(t.id, s); return nil }
    }

    func veksleUnderoppgave(_ t: HuskeOppgave, _ s: HuskeUnderoppgave) {
        utfor { try await $0.endreUnderoppgave(t.id, s.id, ferdig: !s.done); return nil }
    }

    func slettUnderoppgave(_ t: HuskeOppgave, _ s: HuskeUnderoppgave) {
        utfor { try await $0.slettUnderoppgave(t.id, s.id); return nil }
    }

    /* ---------- Lister og grupper ---------- */

    func endreListenavn(_ id: String, til navn: String) {
        let n = navn.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty else { return }
        utfor { try await $0.endreListe(id, navn: n); return nil }
    }

    func nyListe(_ navn: String, gruppe: String?) {
        let n = navn.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty else { return }
        utfor { a in
            try await a.nyListe(n, farge: nil)
            return "La til «" + n + "»"
        }
        _ = gruppe
    }

    func lagreOppsett(_ grupper: [(id: String, lister: [String])], utenGruppe: [String]) {
        utfor { try await $0.lagreOppsett(grupper: grupper, utenGruppe: utenGruppe); return nil }
    }

    /// Flytter en liste til en gruppe (nil = uten gruppe), sist i gruppen.
    func flyttListe(_ listeId: String, tilGruppe gruppeId: String?) {
        guard let o = oversikt else { return }
        var grupper: [(id: String, lister: [String])] = o.groups.map { g in (id: g.id, lister: g.lists.filter { l in l != listeId }) }
        var uten = o.ungrouped.filter { $0 != listeId }
        if let gruppeId, let i = grupper.firstIndex(where: { $0.id == gruppeId }) {
            grupper[i].lister.append(listeId)
        } else {
            uten.append(listeId)
        }
        lagreOppsett(grupper, utenGruppe: uten)
    }

    /// Endrer rekkefølgen på listene i en gruppe (nil = listene uten gruppe).
    func flyttListe(iGruppe gruppeId: String?, fra: IndexSet, til: Int) {
        guard let o = oversikt else { return }
        var grupper: [(id: String, lister: [String])] = o.groups.map { g in (id: g.id, lister: g.lists) }
        var uten = o.ungrouped
        if let gruppeId, let i = grupper.firstIndex(where: { $0.id == gruppeId }) {
            grupper[i].lister.move(fromOffsets: fra, toOffset: til)
        } else {
            uten.move(fromOffsets: fra, toOffset: til)
        }
        lagreOppsett(grupper, utenGruppe: uten)
    }

    func veksleGruppe(_ g: HuskeGruppe) {
        if var o = oversikt, let i = o.groups.firstIndex(where: { $0.id == g.id }) {
            o.groups[i].collapsed.toggle()
            oversikt = o
        }
        utfor { try await $0.endreGruppe(g.id, lukket: !g.collapsed); return nil }
    }

    /* ---------- Skriv som du snakker ---------- */

    var tolkerOppsett: HuskeTolkerOppsett {
        var o = HuskeTolkerOppsett()
        o.lister = (oversikt?.lists ?? []).map { (id: $0.id, name: $0.name) }
        o.personer = (oversikt?.members ?? []).map { (id: $0.id, name: $0.name, username: $0.username) }
        o.steder = steder
        o.aktivListe = aktivListe
        o.standardListe = oversikt?.defaultList
        o.standardVarsel = innstillinger?.defaultEarly ?? "1h"
        return o
    }

    /// Hva tolkeren forsto: serveren når den svarer, ellers den lokale tolkeren.
    func tolk(_ tekst: String) async -> (tolking: HuskeTolking?, lokal: Bool) {
        let s = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return (nil, false) }
        if !utenNett, let t = try? await api.tolk(s, liste: aktivListe) { return (t, false) }
        return (HuskeTolker.delt.tolk(s, oppsett: tolkerOppsett), true)
    }

    /// Lager oppgaven (eller flere) fra teksten. Uten nett: i køen.
    func leggTil(_ tekst: String) async -> Bool {
        let s = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return false }
        do {
            let r = try await api.leggTil(s, liste: aktivListe, visning: serverVisning, forrige: forrigeId)
            if r.edited != true, let f = r.items.first { forrigeId = f.id }
            if r.edited != true && aktivVisning == "haster" {
                for t in r.items { try? await api.endre(t.id, ["urgent": true]) }
            }
            if let t = r.toast { visToast(t) }
            utenNett = false
            await oppfrisk()
            await HuskeVarsler.planlegg(api: api)
            await HuskeStedsvarsler.delt.oppdater(api: api)
            return true
        } catch let f as HuskeFeil where f.utenNett {
            leggIKo(s)
            return true
        } catch let f as HuskeFeil {
            vis(f.melding)
            return false
        } catch {
            leggIKo(s)
            return true
        }
    }

    /// «Ny påminnelse»-arket: teksten tolkes som i «Skriv som du snakker» (POST /api/huske/add), og valgene brukeren
    /// satt selv i arket (`felt`, PATCH /api/tasks/:id) og underoppgavene legges på etterpå. Uten nett: teksten i køen.
    func leggTil(_ tekst: String, liste: String?, felt: [String: Any], underoppgaver: [String]) async -> Bool {
        let s = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return false }
        let maal = liste ?? aktivListe
        let a = api
        let r: HuskeLagtTil
        do {
            r = try await a.leggTil(s, liste: maal, visning: liste == nil ? serverVisning : nil, forrige: nil)
        } catch let f as HuskeFeil where !f.utenNett {
            vis(f.melding)
            return false
        } catch {
            leggIKo(s, liste: maal, detalj: felt.isEmpty && underoppgaver.isEmpty ? nil : "Bare teksten sendes når du er tilkoblet igjen")
            return true
        }
        if let f = r.items.first { forrigeId = f.id }
        var ekstra = felt
        if liste == nil && aktivVisning == "haster" && ekstra["urgent"] == nil { ekstra["urgent"] = true }
        do {
            for (i, t) in r.items.enumerated() {
                if let liste, t.list != liste { try await a.flytt(t.id, tilListe: liste) }
                if !ekstra.isEmpty { try await a.endre(t.id, ekstra) }
                if i == 0 {
                    for u in underoppgaver where !u.trimmingCharacters(in: .whitespaces).isEmpty { try await a.nyUnderoppgave(t.id, u) }
                }
            }
            if let t = r.toast { visToast(t) }
        } catch let f as HuskeFeil {
            visToast(HuskeToast(text: "Lagret, men ikke alle valgene", detail: f.melding))
        } catch {
            visToast(HuskeToast(text: "Lagret, men ikke alle valgene", detail: nil))
        }
        utenNett = false
        await oppfrisk()
        await HuskeVarsler.planlegg(api: a)
        await HuskeStedsvarsler.delt.oppdater(api: a)
        return true
    }

    /// «Endre med tekst» i detaljene: tolker teksten (serveren, eller tolkeren uten nett) og endrer bare det som ble forstått,
    /// som på Android: «fredag kl 9», «hver mandag», «viktig», «#handle», «@Kari», «når jeg kommer hjem».
    func endreMedTekst(_ t: HuskeOppgave, _ tekst: String) async -> Bool {
        let s = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return false }
        var tolking: HuskeTolking?
        if !utenNett, let r = try? await api.tolk(s, liste: t.list) { tolking = r }
        if tolking == nil {
            var o = tolkerOppsett
            o.aktivListe = t.list
            tolking = HuskeTolker.delt.tolk(s, oppsett: o)
        }
        guard let x = tolking else {
            vis("Forsto ikke hva som skulle endres")
            return false
        }
        var felt: [String: Any] = [:]
        if let d = x.due { felt["due"] = d }
        if let tid = x.time {
            felt["time"] = tid
            if x.due == nil && t.due == nil { felt["due"] = OsloDate.today() }
        }
        if x.rep != "none" { felt["rep"] = x.rep }
        if x.early != "none", s.range(of: "\\bfør\\b", options: [.regularExpression, .caseInsensitive]) != nil { felt["early"] = x.early }
        if x.flag { felt["flag"] = true }
        if let l = x.listeId, x.listeVia == "tagg" || x.listeVia == "navn" { felt["list"] = l }
        if let p = x.tildeltId { felt["assignee"] = p }
        if let g = x.geo {
            var geo: [String: Any] = ["lat": g.lat, "lon": g.lon, "radius": g.radius ?? 150, "on": g.on ?? "arrive"]
            if let l = g.label { geo["label"] = l }
            felt["geo"] = geo
        } else if let p = x.place {
            felt["place"] = p
            felt["geo"] = NSNull()
        }
        if felt.isEmpty {
            vis("Forsto ikke hva som skulle endres")
            return false
        }
        let tekstBiter = x.chips.filter { $0.kind != "title" }.map { $0.text }.joined(separator: " · ")
        let endringer = felt
        utfor { try await $0.endre(t.id, endringer); return tekstBiter.isEmpty ? "Endret" : tekstBiter }
        return true
    }

    private func leggIKo(_ s: String, liste: String? = nil, detalj: String? = nil) {
        utenNett = true
        var o = tolkerOppsett
        if let liste { o.aktivListe = liste }
        let t = HuskeTolker.delt.tolk(s, oppsett: o)
        let bit = (t?.chips ?? []).filter { $0.kind != "title" && $0.kind != "items" }.map { $0.text }.joined(separator: " · ")
        ko.append(HuskeKoPunkt(tekst: s, liste: liste ?? aktivListe, visning: liste == nil ? serverVisning : nil, tittel: t?.title ?? s, bitTekst: bit))
        HuskeLager.lagreKo(ko)
        visToast(HuskeToast(text: "Lagret uten nett", detail: detalj ?? "Sendes når du er tilkoblet igjen"))
    }

    /// Sender tekstene som venter. Stopper ved første feil uten nett.
    func sendKo() async {
        guard innlogget, !ko.isEmpty else { return }
        var igjen: [HuskeKoPunkt] = []
        var sendt = 0
        var stopp = false
        for p in ko {
            if stopp { igjen.append(p); continue }
            do {
                _ = try await api.leggTil(p.tekst, liste: p.liste, visning: p.visning, forrige: nil)
                sendt += 1
            } catch let f as HuskeFeil where f.utenNett {
                igjen.append(p)
                stopp = true
            } catch {
                // Serveren avviste teksten (f.eks. ukjent liste): ikke prøv igjen og igjen.
                sendt += 0
            }
        }
        ko = igjen
        HuskeLager.lagreKo(ko)
        if sendt > 0 {
            visToast(HuskeToast(text: sendt == 1 ? "Sendte 1 oppgave" : "Sendte \(sendt) oppgaver", detail: "Lagret mens du var uten nett"))
            await oppfrisk()
        }
    }

    func fjernFraKo(_ p: HuskeKoPunkt) {
        ko.removeAll { $0.id == p.id }
        HuskeLager.lagreKo(ko)
    }
}

/* ---------------- Hurtiglager (ingen hemmeligheter: oversikten og køen) ---------------- */

enum HuskeLager {
    /// Delt med widgetene når App Group-en finnes (iPhone og iPad). Mac-appen har ingen widgets ennå, og bruker sitt eget
    /// lager, så macOS ikke spør om tilgang til en annen apps data.
    static let gruppe = "group.no.kristo.finanshub"
    static var standard: UserDefaults {
        #if os(macOS)
        return UserDefaults.standard
        #else
        return UserDefaults(suiteName: gruppe) ?? UserDefaults.standard
        #endif
    }

    static func lagreOversikt(_ d: Data) { standard.set(d, forKey: "huske.oversikt") }
    static func lesOversikt() -> Data? { standard.data(forKey: "huske.oversikt") }
    static func slettOversikt() { standard.removeObject(forKey: "huske.oversikt") }

    static func lagreKo(_ ko: [HuskeKoPunkt]) {
        if let d = try? JSONEncoder().encode(ko) { UserDefaults.standard.set(d, forKey: "huske.ko") }
    }

    static func lesKo() -> [HuskeKoPunkt] {
        guard let d = UserDefaults.standard.data(forKey: "huske.ko") else { return [] }
        return (try? JSONDecoder().decode([HuskeKoPunkt].self, from: d)) ?? []
    }
}

/* ---------------- Sanntid (/api/ws) ---------------- */

/// Lytter på /api/ws og sier fra om `tasks`, `todo:changed` og `notify`. Kobler til på nytt etter brudd (med pause).
final class HuskeSanntid: @unchecked Sendable {
    private var oppgave: URLSessionWebSocketTask?
    private var aktiv = false
    private var base = ""
    private var token: String?
    private let hendelse: (String) -> Void
    private let las = NSLock()

    init(_ hendelse: @escaping (String) -> Void) {
        self.hendelse = hendelse
    }

    func start(base: String, token: String?) {
        las.lock()
        self.base = base
        self.token = token
        let varAktiv = aktiv
        aktiv = true
        las.unlock()
        if !varAktiv { kobleTil() }
    }

    func stopp() {
        las.lock()
        aktiv = false
        let o = oppgave
        oppgave = nil
        las.unlock()
        o?.cancel(with: .goingAway, reason: nil)
    }

    private func kobleTil() {
        las.lock()
        let b = base, t = token, a = aktiv
        las.unlock()
        guard a else { return }
        var s = HuskeAPI.rydd(b)
        if s.hasPrefix("https://") { s = "wss://" + s.dropFirst(8) } else if s.hasPrefix("http://") { s = "ws://" + s.dropFirst(7) }
        guard let url = URL(string: s + "/api/ws") else { return }
        var r = URLRequest(url: url)
        if let t { r.setValue("Bearer " + t, forHTTPHeaderField: "Authorization") }
        let o = HuskeAPI.okt.webSocketTask(with: r)
        las.lock()
        oppgave = o
        las.unlock()
        o.resume()
        les(o)
    }

    private func les(_ o: URLSessionWebSocketTask) {
        o.receive { [weak self] svar in
            guard let self else { return }
            switch svar {
            case .success(let m):
                var tekst: String?
                switch m {
                case .string(let s): tekst = s
                case .data(let d): tekst = String(data: d, encoding: .utf8)
                @unknown default: tekst = nil
                }
                if let tekst, let d = tekst.data(using: .utf8),
                   let obj = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
                   let type = obj["type"] as? String,
                   type == "tasks" || type == "todo:changed" || type == "notify" {
                    self.hendelse(type)
                }
                self.les(o)
            case .failure:
                self.las.lock()
                let fortsatt = self.aktiv && self.oppgave === o
                self.las.unlock()
                guard fortsatt else { return }
                DispatchQueue.global().asyncAfter(deadline: .now() + 5) { [weak self] in self?.kobleTil() }
            }
        }
    }
}
