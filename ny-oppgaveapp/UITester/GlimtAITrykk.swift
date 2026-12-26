import XCTest

@MainActor
final class GlimtAITrykk: XCTestCase {
    private func start(_ skjerm: String, tilkoblet: Bool = true) -> XCUIApplication {
        continueAfterFailure = false
        let a = XCUIApplication()
        a.launchArguments = ["-demo", "-skjerm", skjerm, "-glimt-test"] + (tilkoblet ? [] : ["-glimt-av"])
        a.launch()
        return a
    }

    private func trykk(_ a: XCUIApplication, _ navn: String) {
        let b = a.buttons[navn].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 6), navn)
        // Nederst på oppgavesiden ligger en fast linje over innholdet.
        let linje = a.buttons["Fullfør"].firstMatch
        for _ in 0..<8 where !b.isHittable || (navn == "Del opp" && b.frame.maxY > linje.frame.minY - 10) { a.swipeUp(velocity: .slow) }
        b.tap()
    }

    private func rad(_ a: XCUIApplication, _ start: String) -> XCUIElement {
        a.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    /// Uten konto finnes ingen Glimt-knapper, bare en forklaring.
    func testUtenKonto() {
        let a = start("idag", tilkoblet: false)
        XCTAssertTrue(a.buttons["pluss"].waitForExistence(timeout: 6))
        XCTAssertFalse(a.buttons["Planlegg dagen"].exists)
        trykk(a, "innstillinger")
        XCTAssertTrue(rad(a, "Glimt").waitForExistence(timeout: 5))
        rad(a, "Glimt").tap()
        XCTAssertTrue(a.descendants(matching: .any)["glimtstatus"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(rad(a, "Logg inn med Skjold").exists)
        XCTAssertEqual(a.textFields.count + a.secureTextFields.count, 0, "Ingen adresse eller kode å fylle ut")
    }

    func testNyeOgAngre() {
        let a = start("idag")
        trykk(a, "pluss")
        XCTAssertTrue(a.textViews["nytekst"].waitForExistence(timeout: 6))
        a.textViews["nytekst"].typeText("Kjøp melk og hent pakke")
        trykk(a, "Spør Glimt")
        trykk(a, "Send til Glimt")
        trykk(a, "Lagre valgte")
        trykk(a, "Angre")
        XCTAssertFalse(a.buttons["Angre"].exists)
    }

    func testDelOpp() {
        let a = start("oppgave")
        trykk(a, "Del opp")
        trykk(a, "Send til Glimt")
        trykk(a, "Lagre valgte")
        XCTAssertTrue(a.buttons["Fullfør Finn frem"].waitForExistence(timeout: 5))
        trykk(a, "Angre")
        XCTAssertFalse(a.buttons["Fullfør Finn frem"].exists)
    }

    func testPlanOgStatus() {
        let a = start("idag")
        trykk(a, "Planlegg dagen")
        trykk(a, "Send til Glimt")
        trykk(a, "Godkjenn valgte")
        trykk(a, "Angre")
        trykk(a, "innstillinger")
        XCTAssertTrue(rad(a, "Glimt").waitForExistence(timeout: 5))
        XCTAssertTrue(rad(a, "Glimt").label.contains("På"))
    }

    func testSporsmalOgKilde() {
        let a = start("sok")
        trykk(a, "Spør om oppgavene")
        trykk(a, "Velg alle oppgaver")
        let felt = a.descendants(matching: .any)["glimt-tekst"].firstMatch
        XCTAssertTrue(felt.waitForExistence(timeout: 5))
        felt.tap()
        felt.typeText("Hva står på listen?")
        trykk(a, "Send til Glimt")
        XCTAssertTrue(a.staticTexts["Se oppgaven under."].waitForExistence(timeout: 6))
        trykk(a, "glimt-kilde")
        XCTAssertTrue(a.textFields["nydel"].waitForExistence(timeout: 5))
    }
}
