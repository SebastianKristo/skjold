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
        for _ in 0..<5 where !b.isHittable { a.swipeUp(velocity: .slow) }
        b.tap()
    }

    func testUtenKobling() {
        let a = start("idag", tilkoblet: false)
        XCTAssertTrue(a.buttons["pluss"].waitForExistence(timeout: 6))
        XCTAssertFalse(a.buttons["Planlegg dagen"].exists)
        trykk(a, "innstillinger")
        trykk(a, "Koble til Glimt")
        trykk(a, "Hent engangskode")
        let kode = a.secureTextFields["Engangskode"]
        kode.tap()
        kode.typeText("123456")
        trykk(a, "Koble til")
        XCTAssertTrue(a.buttons["Koble fra"].waitForExistence(timeout: 5))
    }

    func testNyeOgAngre() {
        let a = start("idag")
        trykk(a, "pluss")
        a.textFields["nytekst"].typeText("Kjøp melk og hent pakke")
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

    func testPlanOgFrakobling() {
        let a = start("idag")
        trykk(a, "Planlegg dagen")
        trykk(a, "Send til Glimt")
        trykk(a, "Godkjenn valgte")
        trykk(a, "Angre")
        trykk(a, "innstillinger")
        trykk(a, "Glimt")
        trykk(a, "Koble fra")
        XCTAssertTrue(a.staticTexts["Frakoblet"].waitForExistence(timeout: 5))
        a.swipeDown()
        XCTAssertTrue(a.buttons["Koble til Glimt"].waitForExistence(timeout: 5))
        a.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(a.buttons["Fullfør Betale strømregningen"].waitForExistence(timeout: 5))
        XCTAssertFalse(a.buttons["Planlegg dagen"].exists)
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
