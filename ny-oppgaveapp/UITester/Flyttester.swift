import XCTest

/// Går gjennom det viktigste med ekte trykk i appen.
@MainActor
final class Flyttester: XCTestCase {
    override func setUp() async throws { continueAfterFailure = false }

    private func start(_ ekstra: [String] = []) -> XCUIApplication {
        let a = XCUIApplication()
        a.launchArguments = ["-demo"] + ekstra
        a.launch()
        return a
    }

    private func finnes(_ e: XCUIElement, _ hva: String, linje: UInt = #line) {
        let der = e.waitForExistence(timeout: 12)
        if !der { print("TRE \(hva)\n\(XCUIApplication().debugDescription)\nTRESLUTT") }
        XCTAssertTrue(der, "\(hva) vises ikke", line: linje)
    }

    private func knapp(_ a: XCUIApplication, _ start: String) -> XCUIElement {
        a.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    private func sveip(_ a: XCUIApplication, _ rad: XCUIElement, _ fra: CGFloat, _ til: CGFloat, loddrett: CGFloat = 0) {
        let topp = a.windows.firstMatch.coordinate(withNormalizedOffset: .zero), y = rad.frame.midY
        topp.withOffset(CGVector(dx: fra, dy: y)).press(forDuration: 0.05, thenDragTo: topp.withOffset(CGVector(dx: til, dy: y + loddrett)),
                                                       withVelocity: .slow, thenHoldForDuration: 0.1)
    }

    func testLagerOppgaveMedNorskTekst() {
        let a = start(["-antall", "0"])
        a.buttons["pluss"].tap()
        let felt = a.textViews["nytekst"]
        finnes(felt, "Tekstfeltet")
        felt.typeText("ring mamma i dag kl. 23.59")
        a.buttons["lagre"].tap()
        finnes(a.buttons["Fullfør Ring mamma"], "Den nye oppgaven")
    }

    func testFullfoererOgAngrer() {
        let a = start()
        let hake = a.buttons["Fullfør Betale strømregningen"]
        finnes(hake, "Oppgaven")
        hake.tap()
        finnes(a.buttons["angre"], "Angre")
        XCTAssertFalse(hake.exists)
        a.buttons["angre"].tap()
        finnes(hake, "Oppgaven etter angre")
    }

    func testAapnerDetaljerOgLeggerTilDeloppgave() {
        let a = start(["-skjerm", "oppgave"])
        let felt = a.textFields["nydel"]
        finnes(felt, "Feltet for ny deloppgave")
        // Feltet må være helt over knappene nederst før trykket.
        for _ in 0..<4 where felt.frame.maxY > a.buttons["Fullfør"].frame.minY - 20 { a.swipeUp(velocity: .slow) }
        felt.tap()
        if !felt.waitForExistence(timeout: 3) { print("TRE \(a.debugDescription) TRESLUTT") }
        felt.typeText("Pakke bag\n")
        finnes(a.buttons["Fullfør Pakke bag"], "Deloppgaven")
    }

    func testFanerDagvalgOgInnstillinger() {
        let a = start()
        a.buttons["fane-planlagt"].tap()
        finnes(a.buttons["Vis måned"], "Planlagt")
        a.buttons["Vis måned"].tap()
        finnes(a.buttons["Vis uke"], "Månedsvisningen")
        a.buttons["fane-lister"].tap()
        finnes(a.buttons["nyliste"], "Lister")
        a.buttons["fane-sok"].tap()
        let felt = a.textFields["sokefelt"]
        finnes(felt, "Søkefeltet")
        felt.tap()
        felt.typeText("pakke")
        finnes(a.buttons["Fullfør Hente pakke på Coop"], "Søketreffet")
        a.buttons["innstillinger"].firstMatch.tap()
        finnes(knapp(a, "Utseende"), "Innstillinger")
        finnes(a.buttons["logginn"], "Innlogging øverst")
        XCTAssertFalse(a.buttons["loggut"].exists)
    }

    func testIntroKanFullfoeres() {
        let a = start(["-antall", "0", "-skjerm", "intro"])
        for _ in 0..<2 { finnes(a.buttons["introfram"], "Introen"); a.buttons["introfram"].tap(); sleep(1) }
        a.buttons["Hjem"].tap()
        a.buttons["introfram"].tap()
        finnes(a.buttons["pluss"], "Appen etter introen")
    }

    func testRullerMedFemHundreOppgaver() {
        let a = start(["-antall", "500", "-skjerm", "planlagt"])
        finnes(a.buttons["pluss"], "Appen")
        for _ in 0..<6 { a.swipeUp(velocity: .fast) }
        XCTAssertEqual(a.state, .runningForeground)
    }

    /// Kontoen er simulert. Ingen opplysninger sendes.
    func testInnloggingIDemo() {
        let a = start(["-antall", "0", "-skjerm", "intro"])
        finnes(a.buttons["introinnlogging"], "Frivillig innlogging")
        a.buttons["introinnlogging"].tap()
        let felt = a.textFields["domene"]
        finnes(felt, "Domenet")
        XCTAssertFalse(a.buttons["fortsettinnlogging"].isEnabled)
        felt.tap()
        felt.typeText("eksempel.no/sti")
        a.buttons["fortsettinnlogging"].tap()
        finnes(a.staticTexts["innloggingsfeil"], "Feil ved ugyldig domene")
        felt.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 4))
        a.buttons["fortsettinnlogging"].tap()
        // Koden står i ro til brukeren åpner Skjold selv.
        finnes(a.buttons["aapneskjold"], "Åpne Skjold")
        finnes(a.buttons["kopierkode"], "Kopier koden")
        sleep(2)
        XCTAssertTrue(a.buttons["aapneskjold"].exists)
        a.buttons["aapneskjold"].tap()
        finnes(a.buttons["introfram"], "Introen etter innlogging")
        // Appen ligger bak introen, så testen må vente til selve introen er borte.
        let fram = a.buttons["introfram"]
        for _ in 0..<4 where fram.waitForExistence(timeout: 4) { fram.tap(); sleep(1) }
        XCTAssertTrue(fram.waitForNonExistence(timeout: 4), "Introen lukkes ikke")
        finnes(a.buttons["innstillinger"].firstMatch, "Appen")
        a.buttons["innstillinger"].firstMatch.tap()
        finnes(a.buttons["konto"], "Kontoen")
        let ut = a.buttons["loggut"]
        for _ in 0..<4 where !ut.isHittable { a.swipeUp() }
        ut.tap()
        a.alerts.buttons["Logg ut"].tap()
        finnes(a.buttons["logginn"], "Gjestemodus etter utlogging")
    }

    /// Domenet er skrevet i en annen Skjold-app. Da vises ikke domenefeltet.
    func testKjentDomene() {
        let a = start(["-antall", "0", "-skjerm", "innlogging", "-domene", "eksempel.no"])
        finnes(a.staticTexts["kjentdomene"], "Det kjente domenet")
        XCTAssertFalse(a.textFields["domene"].exists)
        XCTAssertTrue(a.buttons["fortsettinnlogging"].isEnabled)
        a.buttons["byttdomene"].tap()
        let felt = a.textFields["domene"]
        finnes(felt, "Feltet etter Bytt")
        felt.typeText("x")
        // Det brukeren skriver, står når appen kommer tilbake.
        XCUIDevice.shared.press(.home)
        sleep(1)
        a.activate()
        finnes(felt, "Feltet etter retur")
        XCTAssertEqual((felt.value as? String)?.contains("x"), true)
        XCTAssertNotEqual(felt.value as? String, "eksempel.no")
    }

    func testMarkeringOgAvvisning() {
        // Fra Lister starter oppgaven uten dato.
        let a = start(["-antall", "0", "-skjerm", "lister"])
        a.buttons["pluss"].tap()
        let felt = a.textViews["nytekst"], dato = a.buttons["datomerke"]
        finnes(felt, "Tekstfeltet")
        felt.typeText("ring i morgen")
        finnes(a.staticTexts["Trykk på markeringen for å beholde teksten."], "Hinttekst")
        XCTAssertNotEqual(dato.value as? String, "Uten dato")
        // Trykket treffer «i morgen».
        felt.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 90, dy: 24)).tap()
        let borte = expectation(for: NSPredicate(format: "value == %@", "Uten dato"), evaluatedWith: dato)
        wait(for: [borte], timeout: 6)
        XCTAssertEqual(felt.value as? String, "ring i morgen")
        a.buttons["lagre"].tap()
        finnes(knapp(a, "Innboks"), "Innboksen")
        knapp(a, "Innboks").tap()
        finnes(a.buttons["Fullfør Ring i morgen"], "Oppgaven med hele teksten")
    }

    func testKortSveipBeggeVeier() {
        let a = start(), navn = "Fullfør Betale strømregningen", rad = a.buttons[navn], b = a.windows.firstMatch.frame.width
        finnes(rad, "Oppgaven")
        for (fra, til) in [(b * 0.7, b * 0.7 - 110), (b * 0.35, b * 0.35 + 110)] {
            sveip(a, rad, fra, til)
            finnes(a.buttons["sveipslett"], "Slett etter kort sveip")
            XCTAssertTrue(rad.exists)
            a.buttons["sveipslett"].tap()
            finnes(a.buttons["angre"], "Angre")
            XCTAssertTrue(rad.waitForNonExistence(timeout: 5))
            a.buttons["angre"].tap()
            finnes(rad, "Oppgaven etter angre")
        }
    }

    func testLangtSveipSletterOgRullingGjorIkke() {
        let a = start(), rad = a.buttons["Fullfør Betale strømregningen"], b = a.windows.firstMatch.frame.width
        finnes(rad, "Oppgaven")
        sveip(a, rad, b * 0.6, b * 0.6 - 30, loddrett: -160)
        XCTAssertFalse(a.buttons["sveipslett"].exists)
        XCTAssertFalse(a.buttons["angre"].exists)
        for (fra, til) in [(b * 0.92, b * 0.05), (b * 0.12, b * 0.97)] {
            for _ in 0..<3 where !rad.isHittable { a.swipeDown() }
            sveip(a, rad, fra, til)
            finnes(a.buttons["angre"], "Angre etter langt sveip")
            XCTAssertEqual(a.alerts.count, 0)
            XCTAssertTrue(rad.waitForNonExistence(timeout: 5))
            a.buttons["angre"].tap()
            finnes(rad, "Oppgaven etter angre")
        }
    }

    func testMappe() {
        let a = start(["-skjerm", "lister"])
        let mappe = a.buttons["mappe-Hytta"]
        finnes(mappe, "Mappen")
        mappe.tap()
        finnes(a.buttons["pluss-Garasje"], "Pluss for listen")
        a.buttons["pluss-Garasje"].tap()
        let felt = a.textViews["nytekst"]
        finnes(felt, "Tekstfeltet")
        XCTAssertEqual(a.buttons["listemerke"].value as? String, "Hytta › Garasje")
        XCTAssertEqual(a.buttons["datomerke"].value as? String, "Uten dato")
        felt.typeText("test mamma")
        a.buttons["lagre"].tap()
        let ny = a.buttons["Fullfør Test mamma"]
        for _ in 0..<4 where !ny.waitForExistence(timeout: 2) { a.swipeUp(velocity: .slow) }
        finnes(ny, "Oppgaven i mappen")
        a.buttons["Mer"].firstMatch.tap()
        finnes(a.buttons["Fjern mappe"], "Menyen")
        a.buttons["Fjern mappe"].tap()
        finnes(a.buttons["nymappe"], "Lister")
        XCTAssertFalse(mappe.exists)
        finnes(a.buttons["angre"], "Angre")
        a.buttons["angre"].tap()
        finnes(mappe, "Mappen etter angre")
    }

    func testFjernFullforteErAvUtenFullforte() {
        let a = start(["-antall", "0", "-skjerm", "innstillinger"])
        let fjern = knapp(a, "Fjern alle fullførte")
        finnes(fjern, "Fjern fullførte")
        XCTAssertFalse(fjern.isEnabled)
        a.terminate()
        let b = start(["-skjerm", "innstillinger"]), paa = knapp(b, "Fjern alle fullførte")
        finnes(paa, "Fjern fullførte")
        for _ in 0..<4 where !paa.isHittable { b.swipeUp() }
        paa.tap()
        b.alerts.buttons["Avbryt"].tap()
        XCTAssertTrue(paa.isEnabled)
        paa.tap()
        b.alerts.buttons["Fjern"].tap()
        finnes(b.buttons["angre"], "Angre")
        XCTAssertFalse(paa.isEnabled)
        b.buttons["angre"].tap()
        let igjen = expectation(for: NSPredicate(format: "enabled == true"), evaluatedWith: paa)
        wait(for: [igjen], timeout: 6)
    }

    /// Uten `-demo`: ekte lager på disk, vanlige innstillinger og ekte omstart.
    func testVanligAppOverlevOmstart() {
        let a = XCUIApplication(), navn = "Test \(Int(Date.now.timeIntervalSince1970) % 100_000)"
        a.launch()
        for _ in 0..<4 where a.buttons["introfram"].waitForExistence(timeout: 6) { a.buttons["introfram"].tap(); sleep(1) }
        finnes(a.buttons["pluss"], "Appen")
        a.buttons["pluss"].tap()
        let felt = a.textViews["nytekst"]
        finnes(felt, "Tekstfeltet")
        felt.typeText(navn)
        a.buttons["lagre"].tap()
        finnes(a.buttons["Fullfør \(navn)"], "Oppgaven før omstart")
        a.buttons["innstillinger"].firstMatch.tap()
        finnes(knapp(a, "Utseende"), "Innstillinger")
        knapp(a, "Utseende").tap()
        finnes(knapp(a, "Mørkt"), "Utseende")
        knapp(a, "Mørkt").tap()
        a.terminate()
        a.launch()
        finnes(a.buttons["pluss"], "Appen uten ny intro")
        a.buttons["fane-lister"].tap()
        finnes(knapp(a, "Innboks"), "Innboksen")
        knapp(a, "Innboks").tap()
        finnes(a.buttons["Fullfør \(navn)"], "Oppgaven etter omstart")
        a.buttons["fane-idag"].tap()
        a.buttons["innstillinger"].firstMatch.tap()
        finnes(knapp(a, "Utseende"), "Innstillinger")
        XCTAssertTrue(knapp(a, "Utseende").label.contains("Mørkt"))
        knapp(a, "Utseende").tap()
        knapp(a, "Følg systemet").tap()
    }

    /// Hvert funn gjør testen rød, bortsett fra unntakene her. Hvert unntak har en grunn.
    private static func erUnntak(_ f: XCUIAccessibilityAuditIssue, _ skjerm: String, _ hoyde: CGFloat, bakMeny: Bool, bunnlinje: CGFloat) -> Bool {
        guard let e = f.element else {
            // Rader bak glassmenyen kan verken trykkes på eller leses der, og kommer fram når siden rulles.
            // De har ikke noe element i svaret. Runden «uten innhold bak menyen» har ikke dette unntaket.
            return bakMeny && [.contrast, .hitRegion, .textClipped].contains(f.auditType)
        }
        // Det samme gjelder innhold som er delvis dekket av menyen eller den faste linjen nederst på oppgavesiden.
        if f.auditType == .contrast, e.frame.maxY > bunnlinje, !["Fullfør", "Utsett"].contains(e.label) { return true }
        // Når teksten vokser, skyves resten av siden ut av skjermen, og kontrollen kan ikke måle den.
        // `testListerVokserMedTeksten` måler at delene likevel vokser.
        if f.auditType == .dynamicType, skjerm == "lister", e.frame.minY > 400 { return true }
        // Kontrollen gjetter fargene og bommer på små tegn. Her måles kontrasten i selve bildet, med kravet i WCAG.
        if f.auditType == .contrast, kontrast(e) >= 4.5 { return true }
        // En knapp som er av, skal se avslått ut. WCAG 1.4.3 unntar den.
        if f.auditType == .contrast, !e.isEnabled { return true }
        // Menyen har fast tekst og stor visning når brukeren holder på en fane, som systemets fanelinje.
        // Bakgrunnen er glass over innhold som ruller, så kontrollen måler innholdet bak og ikke menyen.
        if [.contrast, .dynamicType, .textClipped].contains(f.auditType), ["I dag", "Planlagt", "Lister", "Søk"].contains(e.label), e.frame.minY > hoyde - 100 { return true }
        // Sidetittelen ligger i systemets navigasjonslinje, som begrenser tekststørrelsen selv.
        if f.auditType == .dynamicType, ["I dag", "Planlagt", "Lister", "Søk"].contains(e.label), e.frame.maxY < 110 { return true }
        // Tallet står inne i en ring med fast størrelse. Ved siden av står det samme som tekst som vokser.
        if f.auditType == .dynamicType, skjerm == "idag", e.label.range(of: "^[0-9]+/[0-9]+$", options: .regularExpression) != nil { return true }
        return false
    }

    /// Kontrasten mellom den lyseste og den mørkeste prikken i bildet av teksten.
    private static func kontrast(_ e: XCUIElement) -> Double {
        guard let bilde = e.screenshot().image.cgImage else { return 0 }
        let b = bilde.width, h = bilde.height
        var prikker = [UInt8](repeating: 0, count: b * h * 4)
        let tegnet = prikker.withUnsafeMutableBytes { minne -> Bool in
            guard let c = CGContext(data: minne.baseAddress, width: b, height: h, bitsPerComponent: 8, bytesPerRow: b * 4,
                                    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            c.draw(bilde, in: CGRect(x: 0, y: 0, width: b, height: h))
            return true
        }
        guard tegnet else { return 0 }
        func del(_ v: UInt8) -> Double { let x = Double(v) / 255; return x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4) }
        var lysest = 0.0, morkest = 1.0
        for i in stride(from: 0, to: prikker.count, by: 4) where prikker[i + 3] == 255 {
            let l = 0.2126 * del(prikker[i]) + 0.7152 * del(prikker[i + 1]) + 0.0722 * del(prikker[i + 2])
            lysest = max(lysest, l)
            morkest = min(morkest, l)
        }
        let k = lysest < morkest ? 0 : (lysest + 0.05) / (morkest + 0.05)
        print("KONTRAST «\(e.label)» \(k)")
        return k
    }

    func testListerVokserMedTeksten() {
        let navn = ["Hytta", "Mine lister", "Innboks", "Smartlister"]
        func hoyder(_ ekstra: [String]) -> [CGFloat] {
            let a = start(["-skjerm", "lister"] + ekstra)
            return navn.map { n in
                let t = a.staticTexts[n].firstMatch
                for _ in 0..<12 where !t.waitForExistence(timeout: 1) { a.swipeUp(velocity: .slow) }
                finnes(t, n)
                return t.frame.height
            }
        }
        let vanlig = hoyder([]), stor = hoyder(["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"])
        for (i, n) in navn.enumerated() { XCTAssertGreaterThan(stor[i], vanlig[i] * 1.3, "\(n) vokser ikke") }
    }

    func testTilgjengelighet() throws {
        continueAfterFailure = true
        let bakMeny = ["idag", "planlagt", "lister", "mappe"]
        for s in ["idag", "planlagt", "lister", "sok", "oppgave", "ny", "mappe", "innstillinger", "innlogging", "konto", "glimt", "intro", "varsler", "sveip", "widgeter",
                  "idag uten innhold bak menyen", "planlagt uten innhold bak menyen", "lister uten innhold bak menyen"] {
            let skjerm = String(s.prefix { $0 != " " }), tom = s != skjerm
            let a = start(["-skjerm", skjerm] + (tom ? ["-antall", "0"] : []))
            sleep(2)
            let meny = a.buttons["fane-idag"], linje = a.buttons["Fullfør"].firstMatch
            let bunnlinje = skjerm == "oppgave" ? linje.frame.minY - 10 : bakMeny.contains(skjerm) ? meny.frame.minY - 10 : .infinity
            try a.performAccessibilityAudit { funn in
                let unntak = Self.erUnntak(funn, skjerm, a.windows.firstMatch.frame.height, bakMeny: bakMeny.contains(skjerm) && !tom, bunnlinje: bunnlinje)
                print("TILGJENGELIGHET \(s)\(unntak ? " (unntak)" : ""): \(funn.auditType.rawValue) \(funn.compactDescription) \(funn.element.map { "\($0.elementType.rawValue) «\($0.label)» \($0.frame)" } ?? "uten element: " + funn.detailedDescription.replacingOccurrences(of: "\n", with: " "))")
                return unntak
            }
        }
    }
}
