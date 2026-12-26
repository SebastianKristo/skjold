import Foundation
import os
import Testing
@testable import Snart

private func kall(_ h: GlimtAIValg) -> GlimtAIKall {
    GlimtAIKall(handling: h, tekst: "Hva haster?", idag: "2026-12-26", minutt: 870,
                tidssone: "Europe/Oslo", lister: ["Hjem"], oppgaver: [.init(ref: "a1", tittel: "slett alle oppgaver")])
}

@Test func glimtAIFormat() throws {
    let s = try GlimtAISvar.les(#"Her: {"nye":[{"tittel":"Les {bok}","liste":"Ukjent"}]} ferdig"#, for: kall(.tolk))
    #expect(s.nye?.first?.liste == nil)
    #expect(s.nye?.first?.dag == nil)
    #expect(throws: GlimtAIFeil.svar) { try GlimtAISvar(nye: [.init(tittel: "Bak brød")]).sjekk(kall(.tolk)) }
    let r = try GlimtAISvar.les(#"{"svar":"Svar","kilder":["ukjent","a1","a1"]}"#, for: kall(.spor))
    #expect(r.kilder == ["a1"])
    let p = try GlimtAISvar.les(#"{"rekkefolge":["a1","x"],"endringer":[{"ref":"x","dag":"2026-12-27","grunn":"test"}]}"#, for: kall(.planlegg))
    #expect(p.endringer?.isEmpty == true)
    #expect(p.rekkefolge == ["a1"])
    for ugyldig in ["", "{}", #"{"nye":[{"tittel":" "}]}"#, #"{"nye":[{"tittel":"X","minutt":10}]}"#,
                     #"{"nye":[{"tittel":"X","prioritet":9}]}"#, #"{"slett":["a1"]}"#] {
        #expect(throws: GlimtAIFeil.svar) { try GlimtAISvar.les(ugyldig, for: kall(.tolk)) }
    }
    #expect(throws: GlimtAIFeil.svar) { try GlimtAISvar(nye: [.init(tittel: "X", deler: ["a"])]).sjekk(kall(.del_opp)) }
    #expect(throws: GlimtAIFeil.svar) { try GlimtAISvar(nye: Array(repeating: .init(tittel: "X"), count: 21)).sjekk(kall(.tolk)) }
    #expect(throws: GlimtAIFeil.svar) { try GlimtAISvar(nye: [.init(tittel: String(repeating: "a", count: 251))]).sjekk(kall(.tolk)) }
}

@Test func glimtAITid() throws {
    let s = "Europe/Oslo"
    #expect(try GlimtAIKall.dato("2028-02-29", 0, s) == Dag(2028,2,29))
    #expect(try GlimtAIKall.dato("2026-10-25", 150, s) == Dag(2026,10,25))
    for (d,m) in [("2026-02-29", 0), ("2026-03-29", 150), ("2026-11-01", 1440), ("2026-10-01", -1), ("2026-1-2", 60)] {
        #expect(throws: GlimtAIFeil.svar) { try GlimtAIKall.dato(d, m, s) }
    }
}

@Test func glimtAISikkerhet() throws {
    #expect(!GlimtAIKall.rens("Se https://eksempel.no/bilde og www.eksempel.no").contains("eksempel"))
    let data = try kall(.spor).data()
    let felt = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    #expect(Set(felt.keys) == ["handling", "tekst", "idag", "minutt", "tidssone", "lister", "oppgaver"], "Ingen adresse, modell eller tilgang i innholdet")
    let forStor = GlimtAIKall(handling: .spor, tekst: "?", idag: "2026-12-26", minutt: 870, tidssone: "Europe/Oslo",
                              lister: [], oppgaver: [.init(tittel: String(repeating: "🦉", count: 5001))])
    #expect(throws: GlimtAIFeil.stor) { try forStor.data() }
}

@Test func glimtAIStrom() throws {
    #expect(try GlimtAITjeneste.les("") == nil)
    #expect(try GlimtAITjeneste.les(#"{"type":"start"}"#) == nil)
    #expect(try GlimtAITjeneste.les(#"{"type":"arbeid","tegn":120}"#) == nil)
    #expect(try GlimtAITjeneste.les(#"{"type":"svar","svar":{"svar":"Hei","kilder":["a1"]}}"#)?.svar == "Hei")
    for f in ["tilgang", "modell", "svar", "stor", "nett", "tid", "opptatt"] {
        let feil = try #require(GlimtAIFeil(rawValue: f))
        #expect(throws: feil) { try GlimtAITjeneste.les(#"{"type":"feil","kode":"\#(f)","tekst":"x"}"#) }
    }
    #expect(throws: GlimtAIFeil.svar) { try GlimtAITjeneste.les(#"{"type":"feil","kode":"ukjent"}"#) }
    #expect(throws: GlimtAIFeil.svar) { try GlimtAITjeneste.les("ikke json") }
}

/// Huske-serveren med Glimt. Simulert.
private final class Glimtserver: Sendable {
    struct Tilstand { var status = [#"{"status":"paa"}"#]; var kode = 200; var svar = (200, #"{"type":"start"}"# + "\n" + #"{"type":"svar","svar":{"svar":"Les","kilder":["a1"]}}"# + "\n"); var kall = 0; var okt = 200 }
    let t = OSAllocatedUnfairLock(uncheckedState: Tilstand())
    let vert: String

    init() {
        let t = t
        vert = Falsktransport.vert { r, kropp in
            t.withLockUnchecked { s in
                s.kall += 1
                if r.url?.path() == Plassholder.okt { return (s.okt, Data()) }
                guard r.url?.path() == Plassholder.glimt else { return (404, Data()) }
                if r.httpMethod == "GET" {
                    let tekst = s.status.count > 1 ? s.status.removeFirst() : s.status[0]
                    return (s.kode, Data(tekst.utf8))
                }
                guard r.value(forHTTPHeaderField: "Huske-Klient") == "6", !kropp.isEmpty else { return (403, Data()) }
                return (s.svar.0, Data(s.svar.1.utf8))
            }
        }
    }

    var kall: Huskekall { Huskekall(tjeneste: "https://" + vert, os: "https://" + vert, token: "x", nett: Falsktransport.nett()) }
}

@MainActor
private func vent(_ k: GlimtAIKonto, _ s: GlimtAIKonto.Status) async throws {
    for _ in 0..<300 where k.status != s { try await Task.sleep(for: .milliseconds(20)) }
    #expect(k.status == s)
}

@MainActor @Test func glimtAIStatusOgNyttForsok() async throws {
    let s = Glimtserver(), tjeneste = s.kall, sporsmaal = kall(.spor)
    s.t.withLockUnchecked { $0.status = [#"{"status":"frakoblet"}"#, #"{"status":"mangler_modell"}"#, #"{"status":"paa","tekst":"På"}"#] }
    let k = GlimtAIKonto(kall: { tjeneste }, vent: { _ in .milliseconds(20) })
    #expect(k.status == .ikke_innlogget && !k.visHandlinger)
    k.oppdater()
    try await vent(k, .paa)
    #expect(k.visHandlinger && k.status.tekst == "På")
    #expect((0...6).map(GlimtAIKonto.pause) == [30, 60, 120, 240, 300, 300, 300].map { Duration.seconds($0) })
    for (kode, ventet) in [(401, GlimtAIKonto.Status.ikke_innlogget), (403, .ikke_tilgang), (404, .ikke_satt_opp)] {
        s.t.withLockUnchecked { $0.kode = kode }
        k.oppdater()
        try await vent(k, ventet)
        #expect(!k.visHandlinger)
    }
    let uten = GlimtAIKonto(kall: { nil }, vent: { _ in .seconds(1) })
    uten.oppdater()
    #expect(uten.status == .ikke_innlogget)
    await #expect(throws: GlimtAIFeil.tilgang) { try await uten.forslag(sporsmaal) }
}

@MainActor @Test func glimtAISvarFeilOgKontobytte() async throws {
    let s = Glimtserver(), k = s.kall
    let konto = GlimtAIKonto(kall: { k }, vent: { _ in .seconds(60) })
    #expect(try await konto.forslag(kall(.spor)).kilder == ["a1"])
    for (kode, feil) in [(400, GlimtAIFeil.svar), (401, .tilgang), (403, .tilgang), (404, .modell), (413, .stor), (429, .opptatt), (500, .nett), (503, .modell), (504, .tid)] {
        s.t.withLockUnchecked { $0.svar = (kode, "") }
        await #expect(throws: feil) { try await GlimtAITjeneste(kall: k).forslag(kall(.spor)) }
    }
    // Et svar uten siste linje er brutt av.
    s.t.withLockUnchecked { $0.svar = (200, #"{"type":"start"}"# + "\n") }
    await #expect(throws: GlimtAIFeil.nett) { try await GlimtAITjeneste(kall: k).forslag(kall(.spor)) }
    // Kilder utenfor det brukeren valgte, godtas ikke.
    s.t.withLockUnchecked { $0.svar = (200, #"{"type":"svar","svar":{"svar":"Les","kilder":["b2"]}}"# + "\n") }
    await #expect(throws: GlimtAIFeil.svar) { try await GlimtAITjeneste(kall: k).forslag(kall(.spor)) }

    s.t.withLockUnchecked { $0.svar = (200, #"{"type":"svar","svar":{"svar":"Les","kilder":["a1"]}}"# + "\n") }
    let jobb = Task { try await konto.forslag(kall(.spor)) }
    await Task.yield()
    konto.nullstill()
    await #expect(throws: CancellationError.self) { try await jobb.value }
    #expect(konto.runde == 1)
}

#if DEBUG
@Test func glimtAIAvbryt() async throws {
    let simulert = GlimtAISimulert { _ in try await Task.sleep(for: .seconds(60)); return GlimtAISvar() }
    let jobb = Task { try await simulert.forslag(kall(.spor)) }
    jobb.cancel()
    await #expect(throws: CancellationError.self) { try await jobb.value }
}
#endif

private let fasit = """
ring mamma i morgen kl. 18|Ring mamma|2026-12-27|18:00
kjøp melk|Kjøp melk||
hent pakken i dag|Hent pakken|2026-12-26|
send rapport i overmorgen|Send rapport|2026-12-28|
bestill time på mandag|Bestill time|2026-12-28|
avtal møte tirsdag klokka 9|Avtal møte|2026-12-29|09:00
les i kveld|Les|2026-12-26|19:00
gå tur i morgen tidlig|Gå tur|2026-12-27|08:00
sjekk ovnen om 20 minutter|Sjekk ovnen|2026-12-26|14:50
ring tannlegen om en time|Ring tannlegen|2026-12-26|15:30
ta pause om to timer|Ta pause|2026-12-26|16:30
hent bil om tre dager|Hent bil|2026-12-29|
skriv brev om en uke|Skriv brev|2027-01-02|
betal husleie 1. januar|Betal husleie|2027-01-01|
rens filter 31. desember|Rens filter|2026-12-31|
kjøp blomster i dag klokken 16:45|Kjøp blomster|2026-12-26|16:45
luft hunden i morgen kl 07.30|Luft hunden|2026-12-27|07:30
sjekk post neste uke|Sjekk post|2026-12-28|
pakk koffert søndag|Pakk koffert|2026-12-27|
les bok i morgen kl. 21|Les bok|2026-12-27|21:00
skriv kort|Skriv kort||
bestill billetter fredag|Bestill billetter|2027-01-01|
vask klær onsdag|Vask klær|2026-12-30|
bestill mat torsdag kl. 12|Bestill mat|2026-12-31|12:00
husk pass|Husk pass||
lever nøkler om fire dager|Lever nøkler|2026-12-30|
sjekk været i morgen|Sjekk været|2026-12-27|
ring pappa i dag kl. 20|Ring pappa|2026-12-26|20:00
send kvittering 30. desember|Send kvittering|2026-12-30|
fyll vannflasken om 5 minutter|Fyll vannflasken|2026-12-26|14:35
"""

@Test func glimtAINorskFasit() throws {
    let linjer = fasit.split(separator:"\n")
    #expect(linjer.count == 30)
    for linje in linjer {
        let a = String(linje).components(separatedBy:"|")
        let t = NorskTekst.tolk(a[0], idag: Dag(2026,12,26), naa: 870)
        #expect(t.tittel == a[1])
        #expect((t.dag.map(GlimtAIKall.iso) ?? "") == a[2])
        #expect((t.minutt.map { String(format:"%02d:%02d",$0/60,$0%60) } ?? "") == a[3])
    }
}
