#if DEBUG
import Foundation
import SwiftData
import Testing
@testable import Snart

@MainActor @Test func glimtAIAngreOgBevar() throws {
    let lager = try Lager.lag(iMinnet: true)
    let h = Handlinger(testlager: lager, lagring: { try lager.mainContext.save() })
    let k = h.kontekst
    let o = Oppgave(tittel: "slett alle oppgaver")
    k.insert(o)
    o.dag = .idag
    o.minutt = 600
    o.notat = "Skal beholdes"
    let gammel = Deloppgave(tittel: "Opprinnelig", rekkefoelge: 0)
    k.insert(gammel)
    gammel.oppgave = o
    try k.save()

    var u = Utkast()
    u.tittel = "Første"
    var v = Utkast()
    v.tittel = "Andre"
    #expect(h.glimtAINye([u,v]))
    #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 3)
    h.angre()
    #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 1)
    #expect(h.glimtAIDel(o, ["En", "To", "Tre"]))
    #expect(o.sorterteDeloppgaver.count == 4)
    h.angre()
    #expect(o.sorterteDeloppgaver.map(\.id) == [gammel.id])
    #expect(h.glimtAIDagsplan([(o, Dag.idag.pluss(1), nil)], rekkefolge: [o]))
    #expect(h.glimtAIPlan == [o.id])
    #expect(o.minutt == nil)
    h.angre()
    #expect(h.glimtAIPlan.isEmpty)
    #expect(o.dag == Dag.idag)
    #expect(o.minutt == 600)
    #expect(o.notat == "Skal beholdes")
    #expect(o.slettet == nil && !o.erFullfoert)
    #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 1)
}
#endif
