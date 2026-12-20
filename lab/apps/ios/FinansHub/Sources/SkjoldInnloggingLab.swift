import SwiftUI
import UIKit

/* ---------------- «Logg inn med Skjold» i Skjoldlab-appen ----------------
 Server (server/auth/skjold-innlogging.js):
   GET  /api/discovery → {skjoldInnlogging: true} når serveren er koblet til Skjold Cloud med innlogging (OIDC).
   GET  /api/auth/skjold/start?client=skjoldlab&redirect=homelab://skjold-login&state=…&cc=…&cc_method=S256
        → Skjold-kontoen (OIDC) → tofaktor i Skjoldlab fra internett → homelab://skjold-login?code=…&state=…
   POST /api/auth/token {code, code_verifier, client:'skjoldlab', redirect, device} → {token, user}
 – Bare en Skjold-konto som er koblet til en bruker (Innstillinger → Skjold Cloud) kommer inn. Ellers kommer
   homelab://skjold-login?error=…&error_description=… tilbake, og forklaringen vises.
 – Vinduet er systemets (ASWebAuthenticationSession, SkjoldWebInnlogging.swift), så passord og koder skrives aldri i appen.
 – PKCE: verifier og state lages her og blir i minnet til svaret kommer (koden er engangs og gyldig i 60 s). */

@MainActor
@Observable
final class SkjoldLabInnlogging {
    static let shared = SkjoldLabInnlogging()
    static let client: String = "skjoldlab"
    static let redirect: String = "homelab://skjold-login"

    /// Serveren sier at innlogging med Skjold er mulig (knappen vises bare da).
    var mulig: Bool = false
    var busy: Bool = false
    var error: String = ""
    @ObservationIgnored private var state: String = ""
    @ObservationIgnored private var verifier: String = ""
    @ObservationIgnored private var base: String = ""

    func sjekk(_ store: Store) {
        Task { @MainActor in
            guard let b = await Server41.shared.pick(store) else { self.mulig = false; return }
            self.mulig = await SkjoldInnloggingSjekk.mulig(base: b)
        }
    }

    func start(_ store: Store, metode: String = "passkey") {
        guard !busy else { return }
        Haptics.shared.tap()
        busy = true
        error = ""
        Task { @MainActor in
            let b: String = await Server41.shared.pick(store) ?? Server41.defaultServer
            self.base = KalAuth41.trim(b)
            self.state = KalAuth41.random(18)
            self.verifier = KalAuth41.random(32)
            let q: String = "client=" + Self.client + "&redirect=" + KalAuth41.enc(Self.redirect) + "&state=" + KalAuth41.enc(self.state)
                + "&cc=" + KalAuth41.enc(KalAuth41.challenge(self.verifier)) + "&cc_method=S256"
            guard let u = URL(string: self.base + "/api/auth/skjold/start?" + q + "&metode=" + metode) else {
                self.busy = false
                self.error = "Fant ikke serveren."
                return
            }
            SkjoldWebInnlogging.shared.start(u, scheme: "homelab") { (callback: URL?) in
                guard let callback else { self.busy = false; return }
                self.svar(callback, store)
            }
        }
    }

    /// homelab://skjold-login?code=…&state=…  ·  homelab://skjold-login?error=…&error_description=…&state=…
    private func svar(_ url: URL, _ store: Store) {
        let items: [URLQueryItem] = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func q(_ k: String) -> String? {
            let v: String? = items.first(where: { (i: URLQueryItem) -> Bool in i.name == k })?.value
            return (v ?? "").isEmpty ? nil : v
        }
        guard q("state") == state, !state.isEmpty else {
            busy = false
            error = "Svaret passet ikke til innloggingen. Prøv igjen."
            return
        }
        state = ""
        if q("error") != nil {
            busy = false
            error = q("error_description") ?? "Innloggingen med Skjold ble avbrutt."
            return
        }
        guard let code = q("code") else { busy = false; return }
        let body: [String: Any] = ["code": code, "code_verifier": verifier, "client": Self.client, "redirect": Self.redirect,
                                   "device": UIDevice.current.name]
        let b: String = base
        Task { @MainActor in
            defer { self.busy = false }
            do {
                let d: Data = try await API(base: b, token: nil).callAt("/api", "POST", "/auth/token", json: body, timeout: 20)
                let o: [String: Any] = JS.obj(d)
                guard let t = JS.str(o, "token"), !t.isEmpty else {
                    self.error = "Uventet svar fra serveren."
                    return
                }
                let u: [String: Any]? = JS.dict(o, "user")
                Haptics.shared.success()
                store.adoptToken46(server: b, token: t, username: JS.str(u, "username") ?? "", name: JS.str(u, "name") ?? "",
                                   role: JS.str(u, "role") ?? "")
            } catch let e as APIError {
                self.error = e.message
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

/// Knappen og skillet over passordskjemaet i innloggingen (PaperGate.swift). Vises bare når serveren støtter det.
struct SkjoldLabInnloggingKnapp: View {
    @Environment(Store.self) private var store
    @Environment(\.paper) private var p
    @MainActor private var m: SkjoldLabInnlogging { SkjoldLabInnlogging.shared }

    var body: some View {
        // Sjekken startes fra PaperLoginView (.onAppear): en tom visning får ingen .task.
        Group {
            if m.mulig {
                VStack(alignment: .leading, spacing: 12) {
                    SkjoldKontoKnapp(isLoading: m.busy) { m.start(store) }
                    Menu {
                        Button("Passkey") { m.start(store, metode: "passkey") }
                        Button("QR-kode") { m.start(store, metode: "qr") }
                        Button("Passord") { m.start(store, metode: "passord") }
                        Button("Glemt Skjold-passordet?") { m.start(store, metode: "reset") }
                    } label: {
                        Label("Flere måter å logge inn med Skjold", systemImage: "ellipsis.circle")
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }.disabled(m.busy)
                    if !m.error.isEmpty {
                        Label(m.error, systemImage: "info.circle")
                            .font(PF.ui(13)).foregroundStyle(DSFyll(.danger))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    SkjoldKontoSkille(color: p.mut)
                }
            }
        }
    }
}
