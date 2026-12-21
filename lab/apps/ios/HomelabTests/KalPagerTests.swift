import XCTest

/// Sidebla i Kalender (KalPager.swift): hvilke perioder som ligger ved siden av, hvor sidene står, og når et sveip blar.
/// Samme regler som Android (:felles Bladsveip, BladsveipTest.kt).
final class KalPagerTests: XCTestCase {
    override class func setUp() {
        super.setUp()
        TestClock.useOslo()
    }

    func testKantdrag() {
        XCTAssertEqual(KalPage.lock(dx: 18, dy: 3, startX: 8, edgeMenu: true, canPage: false), .edge)
        XCTAssertEqual(KalPage.lock(dx: 18, dy: 3, startX: 60, edgeMenu: true, canPage: true), .horizontal)
        XCTAssertEqual(KalPage.lock(dx: 3, dy: 18, startX: 8, edgeMenu: true, canPage: true), .vertical)
        XCTAssertTrue(KalPage.opensDrawer(dx: 96, predicted: 96))
        XCTAssertTrue(KalPage.opensDrawer(dx: 36, predicted: 120))
        XCTAssertFalse(KalPage.opensDrawer(dx: 20, predicted: 22))
        XCTAssertFalse(KalPage.opensDrawer(dx: 120, predicted: 70))
    }

    func testNaboperioderMaaned() {
        XCTAssertEqual(KalPager.anchor(view: "mnd", anchor: "2026-12-11", dir: 1), "2027-01-01")
        XCTAssertEqual(KalPager.anchor(view: "mnd", anchor: "2026-12-11", dir: -1), "2026-11-01")
        // 31. januar → februar har ikke 31 dager: måneden starter alltid på den første.
        XCTAssertEqual(KalPager.anchor(view: "mnd", anchor: "2026-01-31", dir: 1), "2026-02-01")
    }

    func testNaboperioderAar() {
        XCTAssertEqual(KalPager.anchor(view: "ar", anchor: "2026-12-11", dir: 1), "2027-12-01")
        XCTAssertEqual(KalPager.anchor(view: "ar", anchor: "2026-12-11", dir: -1), "2025-12-01")
    }

    func testNaboperioderUkeTreDagerDag() {
        XCTAssertEqual(KalPager.anchor(view: "uke", anchor: "2026-12-11", dir: 1), "2026-12-18")
        XCTAssertEqual(KalPager.anchor(view: "uke", anchor: "2026-12-11", dir: -1), "2026-12-04")
        XCTAssertEqual(KalPager.anchor(view: "3d", anchor: "2026-12-11", dir: 1), "2026-12-14")
        XCTAssertEqual(KalPager.anchor(view: "dag", anchor: "2026-12-31", dir: 1), "2027-01-01")
        // Sommertid (29. mars 2026): dagen etter er fortsatt neste dato.
        XCTAssertEqual(KalPager.anchor(view: "dag", anchor: "2026-03-28", dir: 1), "2026-03-29")
        XCTAssertEqual(KalPager.anchor(view: "dag", anchor: "2026-03-29", dir: 1), "2026-03-30")
    }

    /// Siden som glir inn må ha samme id som den som vises etterpå (samme side, ingen ny tegning, ingen blink).
    func testNesteSideBlirDenSomVisesEtterBlading() {
        for v in ["mnd", "ar", "uke", "3d", "dag"] {
            for dir in [-1, 1] {
                let sides: [KalPagerSide] = KalPager.sides(view: v, anchor: "2026-12-11", neighbors: true)
                let inn: KalPagerSide? = sides.first { (x: KalPagerSide) -> Bool in x.dir == dir }
                let etter: String = KalPager.anchor(view: v, anchor: "2026-12-11", dir: dir)
                let naa: KalPagerSide? = KalPager.sides(view: v, anchor: etter, neighbors: false).first
                XCTAssertEqual(inn?.id, naa?.id, v + " " + String(dir))
            }
        }
    }

    func testSidene() {
        XCTAssertEqual(KalPager.pages(view: "uke", neighbors: false), [0])
        XCTAssertEqual(KalPager.pages(view: "uke", neighbors: true), [-1, 0, 1])
        // Liste blar ikke: bare den som vises.
        XCTAssertEqual(KalPager.pages(view: "liste", neighbors: true), [0])
        let s: [KalPagerSide] = KalPager.sides(view: "uke", anchor: "2026-12-11", neighbors: true)
        XCTAssertEqual(s.map { (x: KalPagerSide) -> String in x.anchor }, ["2026-12-04", "2026-12-11", "2026-12-18"])
    }

    func testPlasseringOgFjaer() {
        // Dratt 40 pt til venstre på en 390 pt bred skjerm: neste side er 40 pt inn, forrige helt utenfor.
        XCTAssertEqual(KalPager.offset(dir: 1, x: -40, width: 390), 350)
        XCTAssertEqual(KalPager.offset(dir: 0, x: -40, width: 390), -40)
        XCTAssertEqual(KalPager.offset(dir: -1, x: -40, width: 390), -430)
        // Når fjæren er ferdig står nabosiden akkurat der den som vises sto.
        XCTAssertEqual(KalPager.offset(dir: 1, x: KalPager.target(dir: 1, width: 390), width: 390), 0)
        XCTAssertEqual(KalPager.offset(dir: -1, x: KalPager.target(dir: -1, width: 390), width: 390), 0)
        XCTAssertEqual(KalPager.target(dir: 0, width: 390), 0)
    }

    func testRetningslaas() {
        XCTAssertEqual(KalPage.lock(dx: -20, dy: 4, startX: 200, edgeMenu: true, canPage: true), .horizontal)
        XCTAssertEqual(KalPage.lock(dx: 4, dy: 20, startX: 200, edgeMenu: true, canPage: true), .vertical)
        // Skrått (nesten 45°) er rulling.
        XCTAssertEqual(KalPage.lock(dx: 11, dy: 10, startX: 200, edgeMenu: true, canPage: true), .vertical)
        // Fra venstre kant mot høyre: menyen.
        XCTAssertEqual(KalPage.lock(dx: 20, dy: 2, startX: 10, edgeMenu: true, canPage: true), .edge)
        XCTAssertEqual(KalPage.lock(dx: 20, dy: 2, startX: 10, edgeMenu: false, canPage: true), .horizontal)
        XCTAssertEqual(KalPage.lock(dx: -20, dy: 2, startX: 200, edgeMenu: true, canPage: false), .ignored)
    }

    func testNaarEtSveipBlar() {
        // Raskt, kort sveip: farten bærer fram over 35 %.
        XCTAssertEqual(KalPage.decide(dx: -30, predicted: -200, width: 390), 1)
        XCTAssertEqual(KalPage.decide(dx: 30, predicted: 200, width: 390), -1)
        // Sakte drag: må over halvveis.
        XCTAssertEqual(KalPage.decide(dx: -120, predicted: -125, width: 390), 0)
        XCTAssertEqual(KalPage.decide(dx: -200, predicted: -200, width: 390), 1)
        // Kastet tilbake: blar ikke.
        XCTAssertEqual(KalPage.decide(dx: -250, predicted: 40, width: 390), 0)
        XCTAssertEqual(KalPage.decide(dx: 0, predicted: 0, width: 390), 0)
    }

    func testTidslinjensStartpunkt() {
        XCTAssertEqual(KalTimelineScroll.anchorY(y: 0, content: 1056, viewport: 500), 0)
        XCTAssertEqual(KalTimelineScroll.anchorY(y: 556, content: 1056, viewport: 500), 1)
        XCTAssertEqual(KalTimelineScroll.anchorY(y: 278, content: 1056, viewport: 500), 0.5, accuracy: 0.0001)
        XCTAssertEqual(KalTimelineScroll.anchorY(y: 900, content: 1056, viewport: 500), 1)
        XCTAssertEqual(KalTimelineScroll.anchorY(y: 50, content: 400, viewport: 500), 0)
    }
}
