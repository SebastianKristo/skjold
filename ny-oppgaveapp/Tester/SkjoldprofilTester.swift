import Foundation
import Testing
import UIKit
@testable import Snart

@MainActor
struct SkjoldprofilTester {
    @Test func sikkerAdresse() {
        let url = "https://hjem.eksempel.no/oauth/bilde/abc-123?v=a23b"
        #expect(Skjoldprofil.adresse(url, domene: "eksempel.no")?.absoluteString == url)
        for feil in ["http://hjem.eksempel.no/oauth/bilde/abc", "https://annen.eksempel.no/oauth/bilde/abc",
                     "https://hjem.eksempel.no.annen.no/oauth/bilde/abc", url + "&x=1", url + "#anker",
                     "https://hjem.eksempel.no/oauth/bilde/%2e%2e", "https://hjem.eksempel.no/annen"] {
            #expect(Skjoldprofil.adresse(feil, domene: "eksempel.no") == nil)
        }
        #expect(Skjoldprofil.initialer("  Åse   Ødegård ") == "ÅØ")
        #expect(Skjoldprofil.initialer(" ") == "")
    }

    @Test func profilbildeUtenTilgangshode() async throws {
        let domene = Falsktransport.vert { _, _ in (404, Data()) }
        let bilde = try #require(UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8)).image { c in
            UIColor.blue.setFill()
            c.fill(CGRect(x: 0, y: 0, width: 8, height: 8))
        }.pngData())
        Falsktransport.vert("hjem." + domene) { r, _ in
            guard r.value(forHTTPHeaderField: "Authorization") == nil, r.url?.path == "/oauth/bilde/abc" else { return (403, Data()) }
            return (200, bilde)
        }
        let vert = Falsktransport.vert { r, _ in
            guard r.url?.path == Plassholder.meg, r.value(forHTTPHeaderField: "Authorization") != nil else { return (403, Data()) }
            return (200, Data(#"{"user":{"id":"1","displayName":"Demo","avatarUrl":"https://hjem.\#(domene)/oauth/bilde/abc?v=123"}}"#.utf8))
        }
        var t = Tilgang(domene: domene, tjeneste: "https://" + vert, token: "test", brukerId: "1", navn: "Test")
        let profil = try await Skjoldprofil.hent(t, nett: Falsktransport.nett())
        #expect(profil?.navn == "Demo")
        #expect(profil?.bilde != nil)
        t.brukerId = "2"
        let annen = try await Skjoldprofil.hent(t, nett: Falsktransport.nett())
        #expect(annen == nil)
    }

    @Test func egetProfilbilde() async throws {
        let png = try #require(UIGraphicsImageRenderer(size: CGSize(width: 6, height: 6)).image { _ in }.pngData())
        let vert = Falsktransport.vert { r, _ in
            guard r.value(forHTTPHeaderField: "Authorization") != nil else { return (403, Data()) }
            if r.url?.path == Plassholder.meg {
                return (200, Data(#"{"user":{"id":"1","avatarUrl":"/api/me/avatar?v=abc123"}}"#.utf8))
            }
            guard r.url?.path == "/api/me/avatar", r.url?.query == "v=abc123" else { return (404, Data()) }
            return (200, png)
        }
        let t = Tilgang(domene: "eksempel.no", tjeneste: "https://" + vert, token: "test", brukerId: "1", navn: "Test")
        let profil = try await Skjoldprofil.hent(t, nett: Falsktransport.nett())
        #expect(profil?.bilde != nil)
    }

    @Test func bildeFraSkjoldOS() async throws {
        let bilde = try #require(UIGraphicsImageRenderer(size: CGSize(width: 6, height: 6)).image { _ in }.jpegData(compressionQuality: 1))
        let vert = Falsktransport.vert { r, _ in
            guard r.value(forHTTPHeaderField: "Authorization") == "Bearer test" else { return (401, Data()) }
            if r.url?.path == Plassholder.meg { return (200, Data(#"{"user":{"id":"1","name":"Demo","avatarUrl":null}}"#.utf8)) }
            return r.url?.path == "/api/me/avatar" && r.url?.query == nil ? (200, bilde) : (404, Data())
        }
        var t = Tilgang(domene: "eksempel.no", tjeneste: "https://" + vert, token: "test", brukerId: "1", navn: "Test")
        #expect(try await Skjoldprofil.hent(t, nett: Falsktransport.nett())?.bilde != nil)
        // Med Skjold Cloud finnes ikke veien, og den spørres ikke.
        t.vei = .cloud
        let sky = try await Skjoldprofil.hent(t, nett: Falsktransport.nett())
        #expect(sky?.navn == "Demo")
        #expect(sky?.bilde == nil)
    }

    @Test func utenBilde() async throws {
        let vert = Falsktransport.vert { _, _ in (200, Data(#"{"bruker":{"id":"1","name":"Demo"}}"#.utf8)) }
        let t = Tilgang(domene: "eksempel.no", tjeneste: "https://" + vert, token: "test", brukerId: "1", navn: "Test")
        let profil = try await Skjoldprofil.hent(t, nett: Falsktransport.nett())
        #expect(profil?.navn == "Demo")
        #expect(profil?.bilde == nil)
    }
}
