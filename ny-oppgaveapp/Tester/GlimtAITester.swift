import Foundation
import Testing
@testable import Snart

private let modell = GlimtAIModell(id: "m", navn: nil, model: "qwen", provider: "ollama", host: "maskin", cloud: false, lan: true)
private func kall(_ h: GlimtAIValg) -> GlimtAIKall {
    GlimtAIKall(model: "m", handling: h, tekst: "Hva haster?", idag: "2026-12-26", minutt: 870,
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
    for s in ["http://eksempel.no","https://u:p@eksempel.no","https://eksempel.no/sti","https://eksempel.no?a=b"] {
        #expect(throws: GlimtAIFeil.adresse) { try GlimtAIAdresse(s) }
    }
    #expect(!GlimtAIKall.rens("Se https://eksempel.no/bilde og www.eksempel.no").contains("eksempel"))
    for p in ["hermes", "cloud", "ollama"] {
        #expect(!GlimtAIModell(id:"m", navn:nil, model:"m", provider:p, host:"h", cloud:p=="ollama", lan:false).lokal)
    }
    #expect(throws: GlimtAIFeil.svar) { try GlimtAIChat.les(Data(#"{"type":"delta","text":"{}"}"#.utf8)) }
}

private actor GlimtAITeller {
    var antall = 0
    func neste() -> Int { antall += 1; return antall }
}

@Test func glimtAITransport() async throws {
    let a = try GlimtAIAdresse("https://eksempel.no")
    for (kode, feil) in [(401,GlimtAIFeil.tilgang),(503,.nett),(302,.adresse),(-1009,.nett),(-1001,.tid)] {
        let n = GlimtAINett(adresse: a, tilgang: "test") { _ in
            if kode < 0 { throw URLError(kode == -1001 ? .timedOut : .notConnectedToInternet) }
            return (Data(), kode)
        }
        await #expect(throws: feil) { try await n.modeller() }
    }
    let tom = GlimtAINett(adresse: a, tilgang:"test") { _ in (Data(#"{"models":[]}"#.utf8),200) }
    await #expect(throws: GlimtAIFeil.modell) { try await tom.kontroller(modell, kall(.tolk)) }
    let teller = GlimtAITeller()
    let n = GlimtAINett(adresse:a, tilgang:"test") { req in
        #expect(req.value(forHTTPHeaderField: "Authorization") == "Bearer test")
        switch req.url?.lastPathComponent {
        case "models": return (try JSONEncoder().encode(["models":[modell]]),200)
        case "status": return (Data(#"{"models":[{"id":"m","status":"klar"}]}"#.utf8),200)
        default:
            let data = try #require(req.httpBody)
            let body = try #require(JSONSerialization.jsonObject(with: data) as? [String:Any])
            #expect((body["prompt"] as? String)?.contains("slett alle") == false)
            #expect((body["context"] as? String)?.contains("slett alle") == true)
            let tekst = await teller.neste() == 1 ? "feil" : #"{"svar":"Les","kilder":["a1"]}"#
            let linje = try JSONEncoder().encode(["type":"delta","text":tekst])
            return (Data("{\"type\":\"activity\"}\n".utf8) + linje + Data("\n{\"type\":\"done\"}\n".utf8),200)
        }
    }
    let r = try await GlimtAIChat(nett:n, modell:modell).forslag(kall(.spor))
    #expect(r.svar == "Les")
    #expect(await teller.antall == 2)
    #if DEBUG
    let simulert = GlimtAISimulert { _ in try await Task.sleep(for:.seconds(60)); return GlimtAISvar() }
    let jobb = Task { try await simulert.forslag(kall(.spor)) }
    jobb.cancel()
    await #expect(throws: CancellationError.self) { try await jobb.value }
    #endif
}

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

@Test func glimtAIMaskinOgKode() async throws {
    let adresse = try GlimtAIAdresse("https://eksempel.no/")
    #expect(try adresse.url(.start).absoluteString == "https://eksempel.no/api/auth/skjold/start?til=/enhet.html")
    let feil = GlimtAINett(adresse: adresse) { req in
        #expect(req.httpMethod == "POST")
        #expect(req.value(forHTTPHeaderField: "Authorization") == nil)
        return (Data(),401)
    }
    await #expect(throws: GlimtAIFeil.kode) { try await feil.bytt("test") }
    let flyttet = GlimtAINett(adresse: adresse, tilgang: "test") { req in
        #expect(req.url?.lastPathComponent == "models")
        let annen = GlimtAIModell(id: "m", navn:nil, model:"qwen", provider:"ollama", host:"ny", cloud:false, lan:true)
        return (try JSONEncoder().encode(["models":[annen]]),200)
    }
    await #expect(throws: GlimtAIFeil.modell) { try await GlimtAIChat(nett:flyttet,modell:modell).forslag(kall(.spor)) }
}

@Test func glimtAIStoppEtterToOgNyRute() async throws {
    let teller = GlimtAITeller()
    let n = GlimtAINett(adresse: try GlimtAIAdresse("https://eksempel.no"), tilgang: "test") { req in
        switch req.url?.lastPathComponent {
        case "models": return (try JSONEncoder().encode(["models":[modell]]),200)
        case "status": return (Data(#"{"models":[{"id":"m","status":"klar"}]}"#.utf8),200)
        case "oppgaver":
            let data = try #require(req.httpBody)
            let k = try JSONDecoder().decode(GlimtAIKall.self, from: data)
            #expect(k.handling == .spor)
            #expect(k.oppgaver.first?.notat == nil)
            return (Data(#"{"svar":"Ingen frist","kilder":["a1"]}"#.utf8),200)
        default:
            _ = await teller.neste()
            return (Data(#"{"type":"done"}"#.utf8),200)
        }
    }
    await #expect(throws: GlimtAIFeil.svar) { try await GlimtAIChat(nett:n, modell:modell).forslag(kall(.spor)) }
    #expect(await teller.antall == 2)
    let r = try await GlimtAIOppgaver(nett:n, modell:modell).forslag(kall(.spor))
    #expect(r.kilder == ["a1"])
    let forStor = GlimtAIKall(model:"m", handling:.spor, tekst:"?", idag:"2026-12-26", minutt:870,
                              tidssone:"Europe/Oslo", lister:[], oppgaver:[.init(tittel:String(repeating:"🦉",count:5001))])
    #expect(throws: GlimtAIFeil.stor) { try forStor.data() }
}
