import Foundation
import SwiftData
import Testing
@testable import Snart

@MainActor @Test func lagV1Fixtur() throws {
    let m = URL(fileURLWithPath: "/tmp/v1fix")
    try? FileManager.default.removeItem(at: m)
    try FileManager.default.createDirectory(at: m, withIntermediateDirectories: true)
    var s: UInt64 = 42
    func stoy(_ n: Int) -> Data { Data((0..<n).map { _ in s = s &* 6364136223846793005 &+ 1442695040888963407; return UInt8(truncatingIfNeeded: s >> 33) }) }
    let store = stoy(400_000), liten = stoy(2_000)
    try store.write(to: URL(fileURLWithPath: "/tmp/v1stort.bin"))
    do {
        let lager = try Lager.lag(filURL: m.appending(path: "Snart.store"))
        let k = lager.mainContext
        _ = Lager.innboks(i: k)
        let hjem = Liste(navn: "Hjem", ikon: "house"); k.insert(hjem)
        let uka = Seksjon(navn: "Uka"); k.insert(uka); uka.liste = hjem
        var u = Utkast()
        u.tittel = "Vaske bilen"; u.notat = "Husk voks"; u.lenke = "https://eksempel.no"
        u.dag = Dag(2027, 1, 14); u.minutt = 1080; u.gjentakelse = .ukentlig; u.varselFoer = 30
        u.prioritet = 2; u.flagget = true; u.listeId = hjem.id; u.seksjonId = uka.id
        u.etiketter = ["bilen", "ute"]
        u.deler = [.init(tittel: "Såpe", fullfoert: true), .init(tittel: "Svamp")]
        u.bilder = [.init(data: store), .init(data: liten)]
        let o = Oppgave(tittel: ""); k.insert(o); u.bruk(paa: o, i: k)
        let ferdig = Oppgave(tittel: "Ferdig", liste: hjem); k.insert(ferdig); ferdig.fullfoert = Date(timeIntervalSince1970: 1_800_000_000)
        k.insert(Oppgave(tittel: "I innboksen", liste: Lager.innboks(i: k)))
        k.insert(Smartliste(navn: "Bilen", regler: SmartRegler(etikett: "bilen")))
        try k.save()
    }
}
