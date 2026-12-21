import AuthenticationServices
import CryptoKit
import Foundation
import Security
import SwiftUI
#if os(iOS)
import UIKit
#else
import AppKit
#endif

/* ---------------- Skjold Huske: innlogging og økten ---------------- */
// Skjold Huske er en egen tjeneste (huske/ i samle-repoet, port 8383).
// en Skjoldlab-adresse virker også, med samme API.
// Brukernavn og passord (POST /finans/api/login, med tofaktorkode når kontoen har det) gir et app-token. «Logg inn med Skjold»
// åpner <server>/api/auth/skjold/start?client=huske&redirect=huske://auth i systemets nettleservindu, og koden som kommer
// tilbake byttes mot et token med PKCE (POST /api/auth/token). GET /api/discovery sier om knappen skal vises (skjoldInnlogging)
// og om serveren ikke er satt opp ennå (oppsett: da vises «Sett opp med Skjold», som åpner <server>/login).
// Tokenet er opakt (i dag hk_… fra Skjold Huske, fh_… fra Skjoldlab). Det ligger i Nøkkelringen (ThisDeviceOnly,
// SharedKeychain/Nokkelring.swift), aldri i UserDefaults.

enum HuskeKonto {
    static let tjeneste = "no.kristo.skjold.huske"
    static let klient = "huske"
    static let retur = "huske://auth"
    /// Skjold Huske i Skjold Cloud. Lokalt svarer tjenesten på port 8383 (se HuskeAPI.rydd).
    static var standardAdresse: String {
        let d = SkjoldInstallasjon.domene
        return d.isEmpty ? "" : "https://huske.\(d)"
    }

    private static let adresseNokkel = "huske.server"
    private static let navnNokkel = "huske.navn"

    static var lagretToken: String? { Nokkelring.readString("token", service: tjeneste) }

    static var lagretAdresse: String {
        let s = UserDefaults.standard.string(forKey: adresseNokkel) ?? ""
        return s.isEmpty ? standardAdresse : s
    }

    static var lagretNavn: String { UserDefaults.standard.string(forKey: navnNokkel) ?? "" }

    static func lagre(token: String, adresse: String, navn: String) {
        _ = Nokkelring.writeString("token", token, service: tjeneste)
        UserDefaults.standard.set(adresse, forKey: adresseNokkel)
        UserDefaults.standard.set(navn, forKey: navnNokkel)
    }

    static func loggUt() {
        Nokkelring.delete("token", service: tjeneste)
        UserDefaults.standard.removeObject(forKey: navnNokkel)
    }

    static var enhetsnavn: String {
        #if os(iOS)
        return UIDevice.current.userInterfaceIdiom == .pad ? "iPad (Huske)" : "iPhone (Huske)"
        #else
        return "Mac (Huske)"
        #endif
    }

    /* ---------- Brukernavn og passord ---------- */

    struct Svar {
        let token: String
        let navn: String
    }

    /// Kaster HuskeFeil. `trengerKode` er true når serveren ber om tofaktorkoden.
    static func loggInn(adresse: String, brukernavn: String, passord: String, kode: String?) async throws -> (svar: Svar?, trengerKode: Bool) {
        var b: [String: Any] = ["username": brukernavn, "password": passord, "deviceName": enhetsnavn]
        if let kode, !kode.isEmpty { b["code"] = kode }
        let api = HuskeAPI(base: adresse, token: nil)
        let r = try api.forespørsel("POST", "/finans/api/login", kropp: b)
        let par: (Data, URLResponse)
        do {
            par = try await HuskeAPI.okt.data(for: r)
        } catch {
            throw HuskeFeil(melding: "Får ikke kontakt med " + adresse + ".", status: 0)
        }
        let kodeHTTP = (par.1 as? HTTPURLResponse)?.statusCode ?? 0
        let o = ((try? JSONSerialization.jsonObject(with: par.0)) as? [String: Any]) ?? [:]
        if kodeHTTP == 200, let t = o["token"] as? String, !t.isEmpty {
            let u = o["user"] as? [String: Any]
            let navn = (u?["name"] as? String) ?? (u?["username"] as? String) ?? brukernavn
            return (Svar(token: t, navn: navn), false)
        }
        if (o["needsTotp"] as? Bool) == true && (kode ?? "").isEmpty { return (nil, true) }
        let melding = (o["error"] as? String) ?? (kodeHTTP == 404 ? "Fant ikke Skjold Huske på " + adresse + "." : "Innloggingen feilet (\(kodeHTTP)).")
        throw HuskeFeil(melding: melding, status: kodeHTTP)
    }

    /* ---------- «Logg inn med Skjold» ---------- */

    /// Svaret fra GET /api/discovery. Alt er usant når serveren ikke svarer.
    struct Oppdagelse: Equatable {
        var skjoldInnlogging = false
        var oppsett = false
        /// «huske» fra Skjold Huske, «lab» (eller ingenting) fra Skjoldlab.
        var app: String?
    }

    static func oppdag(adresse: String) async -> Oppdagelse {
        guard let url = URL(string: HuskeAPI.rydd(adresse) + "/api/discovery") else { return Oppdagelse() }
        var r = URLRequest(url: url)
        r.timeoutInterval = 6
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let par = try? await HuskeAPI.okt.data(for: r), (par.1 as? HTTPURLResponse)?.statusCode == 200,
              let o = (try? JSONSerialization.jsonObject(with: par.0)) as? [String: Any] else { return Oppdagelse() }
        return Oppdagelse(skjoldInnlogging: (o["skjoldInnlogging"] as? Bool) == true, oppsett: (o["oppsett"] as? Bool) == true,
                          app: o["app"] as? String)
    }

    /// «Sett opp med Skjold»: oppsettsiden på serveren (<server>/login), åpnes i nettleseren.
    static func oppsettAdresse(adresse: String) -> URL? {
        URL(string: HuskeAPI.rydd(adresse) + "/login")
    }

    static func tilfeldig(_ antall: Int) -> String {
        var b = [UInt8](repeating: 0, count: antall)
        if SecRandomCopyBytes(kSecRandomDefault, antall, &b) != errSecSuccess {
            for i in 0..<antall { b[i] = UInt8.random(in: 0...255) }
        }
        return base64url(Data(b))
    }

    static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func utfordring(_ verifier: String) -> String {
        base64url(Data(SHA256.hash(data: Data(verifier.utf8))))
    }

    static func skjoldAdresse(adresse: String, state: String, verifier: String, metode: String = "") -> URL? {
        var c = URLComponents(string: HuskeAPI.rydd(adresse) + "/api/auth/skjold/start")
        c?.queryItems = [
            URLQueryItem(name: "passkey", value: metode.isEmpty || metode == "passkey" ? "1" : "0"),
            URLQueryItem(name: "metode", value: metode.isEmpty ? "passkey" : metode), URLQueryItem(name: "client", value: klient), URLQueryItem(name: "redirect", value: retur),
            URLQueryItem(name: "state", value: state), URLQueryItem(name: "cc", value: utfordring(verifier)),
            URLQueryItem(name: "cc_method", value: "S256"),
        ]
        return c?.url
    }

    /// Bytter koden fra huske://auth?code=…&state=… mot et token.
    static func byttKode(adresse: String, kode: String, verifier: String) async throws -> Svar {
        let api = HuskeAPI(base: adresse, token: nil)
        let data = try await api.rå("POST", "/api/auth/token", kropp: [
            "code": kode, "code_verifier": verifier, "client": klient, "redirect": retur, "device": enhetsnavn, "deviceName": enhetsnavn,
        ])
        guard let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any], let t = o["token"] as? String, !t.isEmpty else {
            throw HuskeFeil(melding: "Fikk ikke et token fra serveren.", status: 200)
        }
        let u = o["user"] as? [String: Any]
        return Svar(token: t, navn: (u?["name"] as? String) ?? (u?["username"] as? String) ?? "")
    }
}

/// Systemets nettleservindu for «Logg inn med Skjold» (iPhone, iPad og Mac).
final class HuskeNettleserInnlogging: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let delt = HuskeNettleserInnlogging()
    private var okt: ASWebAuthenticationSession?

    @MainActor func start(_ url: URL, ferdig: @escaping @MainActor (URL?) -> Void) {
        okt?.cancel()
        let s = ASWebAuthenticationSession(url: url, callbackURLScheme: "huske") { [weak self] svar, _ in
            Task { @MainActor in
                self?.okt = nil
                ferdig(svar)
            }
        }
        s.presentationContextProvider = self
        s.prefersEphemeralWebBrowserSession = true
        okt = s
        if !s.start() {
            okt = nil
            ferdig(nil)
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated { HuskeNettleserInnlogging.vindu() }
    }

    @MainActor private static func vindu() -> ASPresentationAnchor {
        #if os(iOS)
        let scener = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        for s in scener {
            if let w = s.windows.first(where: { $0.isKeyWindow }) { return w }
        }
        if let w = scener.first?.windows.first { return w }
        return ASPresentationAnchor()
        #else
        return NSApplication.shared.keyWindow ?? NSApplication.shared.windows.first ?? ASPresentationAnchor()
        #endif
    }
}
