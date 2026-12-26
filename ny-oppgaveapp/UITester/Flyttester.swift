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
        XCTAssertTrue(e.waitForExistence(timeout: 8), "\(hva) vises ikke", line: linje)
    }

    func testLagerOppgaveMedNorskTekst() {
        let a = start(["-antall", "0"])
        a.buttons["pluss"].tap()
        let felt = a.textFields["nytekst"]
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
        a.tabBars.buttons["Planlagt"].tap()
        finnes(a.buttons["Vis måned"], "Planlagt")
        a.buttons["Vis måned"].tap()
        finnes(a.buttons["Vis uke"], "Månedsvisningen")
        a.tabBars.buttons["Lister"].tap()
        finnes(a.buttons["nyliste"], "Lister")
        a.tabBars.buttons["Søk"].tap()
        let felt = a.textFields["sokefelt"]
        finnes(felt, "Søkefeltet")
        felt.tap()
        felt.typeText("pakke")
        finnes(a.buttons["Fullfør Hente pakke på Coop"], "Søketreffet")
        a.buttons["innstillinger"].firstMatch.tap()
        finnes(a.staticTexts["Utseende"], "Innstillinger")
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

    func testInnloggingIDemo() {
        let a = start(["-antall", "0", "-skjerm", "intro"])
        finnes(a.buttons["Logg inn med Skjold"], "Frivillig innlogging")
        a.buttons["Logg inn med Skjold"].tap()
        a.buttons["Bruk eksempel.no"].tap()
        finnes(a.buttons["Passnøkkel"], "Innloggingsvalgene")
        a.buttons["Passnøkkel"].tap()
        a.buttons["Godkjenn demo"].tap()
        finnes(a.buttons["Vis demoprofil"], "Demoprofilen")
    }

    func testTilgjengelighet() throws {
        for s in ["idag", "planlagt", "lister", "sok", "oppgave", "innstillinger", "intro", "varsler", "sveip", "widgeter"] {
            let a = start(["-skjerm", s])
            sleep(2)
            try a.performAccessibilityAudit(for: [.sufficientElementDescription, .trait, .elementDetection]) { funn in
                print("TILGJENGELIGHET \(s): \(funn.compactDescription) \(funn.element?.debugDescription.prefix(160) ?? "")")
                return false
            }
        }
    }
}
