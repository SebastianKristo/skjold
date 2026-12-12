import DriveElement
import DriveKjerne
import FileProvider
import UniformTypeIdentifiers
import XCTest

final class DriveItemTests: XCTestCase {
    func testFilBlirFinderElement() {
        let e = Entry(id: "f1", path: "/Dokumenter/rapport.pdf", type: "file", size: 2048, mime: "application/pdf",
                      mtime: 1_700_000_000_000, etag: "abc", parentId: "d1", createdAt: 1_600_000_000_000)
        let i = DriveItem(e, forelderId: "d1")
        XCTAssertEqual(i.itemIdentifier.rawValue, "f1")
        XCTAssertEqual(i.parentItemIdentifier.rawValue, "d1")
        XCTAssertEqual(i.filename, "rapport.pdf")
        XCTAssertEqual(i.contentType, .pdf)
        XCTAssertEqual(i.documentSize?.int64Value, 2048)
        XCTAssertEqual(i.contentModificationDate, Date(timeIntervalSince1970: 1_700_000_000))
        XCTAssertEqual(i.creationDate, Date(timeIntervalSince1970: 1_600_000_000))
        XCTAssertEqual(i.itemVersion.contentVersion, Data("abc".utf8))
        XCTAssertTrue(i.capabilities.contains(.allowsWriting))
        XCTAssertTrue(i.capabilities.contains(.allowsEvicting))
        // .allowsAddingSubItems og .allowsContentEnumerating er samme bit som .allowsWriting og .allowsReading hos Apple,
        // så de kan ikke sjekkes for seg. Mapper kan derimot ikke fjernes lokalt for seg.
    }

    func testMappeOgRot() {
        let m = DriveItem(Entry(id: "d1", path: "/Dokumenter", type: "folder", mtime: 5, etag: "m"), forelderId: rotId)
        XCTAssertEqual(m.contentType, .folder)
        XCTAssertNil(m.documentSize)
        XCTAssertEqual(m.parentItemIdentifier, .rootContainer)
        XCTAssertTrue(m.capabilities.contains(.allowsContentEnumerating))
        XCTAssertTrue(m.capabilities.contains(.allowsAddingSubItems))
        XCTAssertFalse(m.capabilities.contains(.allowsEvicting))

        let rot = DriveItem.rot()
        XCTAssertEqual(rot.itemIdentifier, .rootContainer)
        XCTAssertEqual(rot.parentItemIdentifier, .rootContainer)
        XCTAssertEqual(rot.filename, "Skjold Drive")
        XCTAssertFalse(rot.capabilities.contains(.allowsDeleting))
    }

    func testNyttInnholdGirNyVersjonMenFlyttingIkke() {
        let a = DriveItem(Entry(id: "f", path: "/a.txt", mtime: 1, etag: "v1"), forelderId: rotId)
        let b = DriveItem(Entry(id: "f", path: "/a.txt", mtime: 2, etag: "v2"), forelderId: rotId)
        let flyttet = DriveItem(Entry(id: "f", path: "/M/a.txt", mtime: 1, etag: "v1"), forelderId: "m")
        XCTAssertNotEqual(a.itemVersion.contentVersion, b.itemVersion.contentVersion)
        XCTAssertEqual(a.itemVersion.contentVersion, flyttet.itemVersion.contentVersion)
        XCTAssertNotEqual(a.itemVersion.metadataVersion, flyttet.itemVersion.metadataVersion)
    }

    func testTypeFraMimeNarEndelsenMangler() {
        let i = DriveItem(Entry(id: "x", path: "/README", mime: "text/plain"), forelderId: rotId)
        XCTAssertEqual(i.contentType, .plainText)
        let ukjent = DriveItem(Entry(id: "y", path: "/blob"), forelderId: rotId)
        XCTAssertEqual(ukjent.contentType, .data)
    }

    func testForelderFraKatalogen() {
        var k = Katalog()
        k.sett(id: "d1", sti: "/Dokumenter")
        let i = DriveItem(Entry(id: "f", path: "/Dokumenter/a.txt"), katalog: k)
        XCTAssertEqual(i.parentItemIdentifier.rawValue, "d1")
        let bolig = DriveItem(Entry(id: "h", path: "/Bolig/Hytta", type: "folder", parentId: "fremmed", eier: "Ola"), katalog: k)
        XCTAssertEqual(bolig.parentItemIdentifier.rawValue, "sti:/Bolig")
        XCTAssertTrue(bolig.isShared)
    }

    func testIdentifikatorer() {
        XCTAssertEqual(Identifikator.finder(rotId), .rootContainer)
        XCTAssertEqual(Identifikator.server(.rootContainer), rotId)
        XCTAssertEqual(Identifikator.server(NSFileProviderItemIdentifier("abc")), "abc")
    }

    func testFeilTilFinder() {
        XCTAssertEqual((Finderfeil.fra(ApiFeil.uautorisert) as NSError).code, NSFileProviderError.Code.notAuthenticated.rawValue)
        XCTAssertEqual((Finderfeil.fra(ApiFeil.ikkeFunnet) as NSError).code, NSFileProviderError.Code.noSuchItem.rawValue)
        XCTAssertEqual((Finderfeil.fra(ApiFeil.finnes("")) as NSError).code, NSFileProviderError.Code.filenameCollision.rawValue)
        XCTAssertEqual((Finderfeil.fra(ApiFeil.nett("borte")) as NSError).code, NSFileProviderError.Code.serverUnreachable.rawValue)
        XCTAssertEqual((Finderfeil.fra(ApiFeil.fullt) as NSError).domain, NSFileProviderErrorDomain)
    }
}
