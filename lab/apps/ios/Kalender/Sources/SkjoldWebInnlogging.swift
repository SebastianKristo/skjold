import AuthenticationServices
import SwiftUI
import UIKit

/* ---------------- «Logg inn med Skjold» i systemets nettleservindu ---------------- */
// Appen åpner <server>/api/auth/skjold/start?client=…&redirect=…&state=…&cc=… i ASWebAuthenticationSession. Serveren
// sender videre til Skjold-kontoen (OIDC), og fra internett kreves tofaktor i Skjoldlab i samme vindu. Til slutt sender
// serveren en engangskode tilbake til appen (kalender://auth eller homelab://skjold-login), som bytter den mot en token
// med PKCE, akkurat som «Logg inn med Skjoldlab-appen».
// Økten er ikke flyktig (prefersEphemeralWebBrowserSession = false): da husker nettleseren Skjold-kontoen og en
// betrodd enhet hjemme, som i nettleseren.

final class SkjoldWebInnlogging: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = SkjoldWebInnlogging()
    private var session: ASWebAuthenticationSession?

    /// Starter innloggingen. `done` får adressen appen ble sendt tilbake til, eller nil når brukeren lukket vinduet.
    @MainActor func start(_ url: URL, scheme: String, done: @escaping @MainActor (URL?) -> Void) {
        session?.cancel()
        let s = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callback, _ in
            Task { @MainActor in
                self?.session = nil
                done(callback)
            }
        }
        s.presentationContextProvider = self
        s.prefersEphemeralWebBrowserSession = false
        session = s
        if !s.start() {
            session = nil
            done(nil)
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated { SkjoldWebInnlogging.keyWindow() }
    }

    @MainActor private static func keyWindow() -> ASPresentationAnchor {
        let scenes: [UIWindowScene] = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        for sc in scenes {
            if let w = sc.windows.first(where: { $0.isKeyWindow }) { return w }
        }
        if let w = scenes.first?.windows.first { return w }
        return ASPresentationAnchor()
    }
}
