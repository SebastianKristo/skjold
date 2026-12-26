import Foundation
import SwiftData

/// Legger oppgaver laget uten konto inn i kontoen. De blir liggende i gjestelageret til serveren har bekreftet dem.
@MainActor
enum Gjestflytt {
    enum Tilstand: String { case venter, kopiert, ferdig }

    private static func nokkel(_ konto: String) -> String { "huske.gjest." + konto }
    static func tilstand(_ konto: String) -> Tilstand? { UserDefaults.standard.string(forKey: nokkel(konto)).flatMap(Tilstand.init(rawValue:)) }
    static func sett(_ t: Tilstand, _ konto: String) { UserDefaults.standard.set(t.rawValue, forKey: nokkel(konto)) }

    static func antall(_ gjest: ModelContext) -> Int {
        (try? gjest.fetchCount(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.slettet == nil }))) ?? 0
    }

    private static func lik(_ a: String, _ b: String) -> Bool { a.trimmet.lowercased() == b.trimmet.lowercased() }

    /// Kopiene får samme ID som originalen, så et nytt forsøk aldri lager to.
    static func kopier(fra gjest: ModelContext, til k: ModelContext) throws {
        func alle<T: PersistentModel>(_ t: T.Type, _ c: ModelContext) throws -> [T] { try c.fetch(FetchDescriptor<T>()) }
        do {
            let innboks = Lager.innboks(i: k)
            var harMapper = try alle(Mappe.self, k), harLister = try alle(Liste.self, k)
            let harOppgaver = Set(try alle(Oppgave.self, k).map(\.id)), harSmarte = try alle(Smartliste.self, k)
            var lister: [UUID: Liste] = [:], seksjoner: [UUID: Seksjon] = [:]

            for l in try alle(Liste.self, gjest) where l.slettet == nil {
                let ny: Liste
                if l.erInnboks { ny = innboks }
                else if let f = harLister.first(where: { $0.id == l.id || ($0.slettet == nil && !$0.erInnboks && lik($0.navn, l.navn)) }) { ny = f }
                else {
                    ny = Liste(navn: l.navn, ikon: l.ikon)
                    (ny.id, ny.rekkefoelge, ny.sorteringRaa, ny.kolonner, ny.visFullfoerte) = (l.id, l.rekkefoelge, l.sorteringRaa, l.kolonner, l.visFullfoerte)
                    k.insert(ny)
                    harLister.append(ny)
                    if let m = l.mappe, m.slettet == nil {
                        if let f = harMapper.first(where: { $0.id == m.id || ($0.slettet == nil && lik($0.navn, m.navn)) }) { ny.mappe = f }
                        else {
                            let n = Mappe(navn: m.navn)
                            (n.id, n.rekkefoelge) = (m.id, m.rekkefoelge)
                            k.insert(n)
                            harMapper.append(n)
                            ny.mappe = n
                        }
                    }
                }
                lister[l.id] = ny
                for s in l.seksjoner ?? [] {
                    if let f = ny.seksjoner?.first(where: { $0.id == s.id || lik($0.navn, s.navn) }) { seksjoner[s.id] = f; continue }
                    let n = Seksjon(navn: s.navn, rekkefoelge: s.rekkefoelge)
                    n.id = s.id
                    k.insert(n)
                    n.liste = ny
                    seksjoner[s.id] = n
                }
            }
            for o in try alle(Oppgave.self, gjest) where o.slettet == nil && !harOppgaver.contains(o.id) {
                let n = Oppgave(tittel: o.tittel)
                k.insert(n)
                (n.id, n.fjernId, n.notat, n.lenke, n.dagTall, n.minutt) = (o.id, o.fjernId, o.notat, o.lenke, o.dagTall, o.minutt)
                (n.ankerDag, n.varselFoer, n.gjentakelseRaa, n.prioritet, n.flagget) = (o.ankerDag, o.varselFoer, o.gjentakelseRaa, o.prioritet, o.flagget)
                (n.fullfoert, n.opprettet, n.rekkefoelge, n.antallUtsatt, n.utsattTil) = (o.fullfoert, o.opprettet, o.rekkefoelge, o.antallUtsatt, o.utsattTil)
                n.liste = o.liste.flatMap { lister[$0.id] } ?? innboks
                n.seksjon = o.seksjon.flatMap { seksjoner[$0.id] }
                n.etiketter = o.etikettNavn.map { Utkast.etikett($0, i: k) }
                for d in o.sorterteDeloppgaver {
                    let x = Deloppgave(id: d.id, tittel: d.tittel, fullfoert: d.fullfoert, rekkefoelge: d.rekkefoelge)
                    x.fjernId = d.fjernId
                    k.insert(x)
                    x.oppgave = n
                }
                for b in o.sorterteBilder {
                    let x = Bilde(id: b.id, data: b.data, rekkefoelge: b.rekkefoelge)
                    (x.fjernId, x.navn, x.mime, x.stoerrelse) = (b.fjernId, b.navn, b.mime, b.data.count)
                    k.insert(x)
                    x.oppgave = n
                }
            }
            for s in try alle(Smartliste.self, gjest) where !harSmarte.contains(where: { $0.id == s.id || lik($0.navn, s.navn) }) {
                let n = Smartliste(navn: s.navn, regler: s.regler)
                (n.id, n.rekkefoelge) = (s.id, s.rekkefoelge)
                k.insert(n)
            }
            try k.save()
        } catch {
            k.rollback()
            throw error
        }
    }

    /// Fjerner det serveren har bekreftet. Sann når ingenting er igjen å flytte.
    static func rydd(_ gjest: ModelContext, konto: ModelContext, bekreftet: (Slag, String) -> Bool) throws -> Bool {
        var igjen = false
        do {
            for o in try gjest.fetch(FetchDescriptor<Oppgave>()) where o.slettet == nil {
                let alt = bekreftet(.task, o.fjern) && (o.bilder ?? []).allSatisfy { bekreftet(.file, $0.fjern) }
                if alt { gjest.delete(o) } else { igjen = true }
            }
            gjest.processPendingChanges()
            if !igjen {
                for l in try gjest.fetch(FetchDescriptor<Liste>()) where !l.erInnboks && l.synligeOppgaver.isEmpty { gjest.delete(l) }
                for m in try gjest.fetch(FetchDescriptor<Mappe>()) { gjest.delete(m) }
                let har = try konto.fetch(FetchDescriptor<Smartliste>()).map(\.navn)
                for s in try gjest.fetch(FetchDescriptor<Smartliste>()) where har.contains(where: { lik($0, s.navn) }) { gjest.delete(s) }
            }
            if gjest.hasChanges { try gjest.save() }
        } catch {
            gjest.rollback()
            throw error
        }
        return !igjen
    }
}
