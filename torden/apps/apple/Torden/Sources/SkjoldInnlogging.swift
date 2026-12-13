import SwiftUI
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import WebKit

/* ---------------- Skjold Torden: «Logg inn med Skjold» ---------------- */
// Torden-serveren gjør selve OpenID Connect-flyten mot Skjold Cloud (/api/auth/skjold/start → callback) og setter
// økt-informasjonskapselen «torden_okt» på slutten. Appen åpner flyten i en egen nettvisning med et tomt, midlertidig
// lager, og plukker økten derfra når den dukker opp. Etterpå sender appen økten selv på hvert kall (TordenAPI).

struct SkjoldInnloggingView: View {
    let ferdig: (String?) -> Void
    @State private var laster = true

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button("Avbryt") { ferdig(nil) }
                    .font(S.sora(16))
                    .foregroundStyle(T.gullLys)
                    .buttonStyle(.plain)
                Spacer()
                HStack(spacing: 8) {
                    SkjoldMerke(hoyde: 14)
                    Text("Logg inn med Skjold").font(S.sora(16, .semibold)).foregroundStyle(.white)
                }
                Spacer()
                if laster { ProgressView().controlSize(.small).tint(.white) } else { Color.clear.frame(width: 50) }
            }
            .padding(16)
            .background(T.bunn)
            SkjoldNett(start: URL(string: Konto.adresse + "/api/auth/skjold/start?til=%2F"), laster: $laster, ferdig: ferdig)
        }
        .background(T.bunn)
        #if os(macOS)
        .frame(minWidth: 460, minHeight: 640)
        #endif
    }
}

@MainActor
final class SkjoldNettKoordinator: NSObject, WKNavigationDelegate {
    var laster: Binding<Bool>
    let ferdig: (String?) -> Void
    private var levert = false

    init(laster: Binding<Bool>, ferdig: @escaping (String?) -> Void) {
        self.laster = laster
        self.ferdig = ferdig
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { laster.wrappedValue = true }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        laster.wrappedValue = false
        sjekk(webView)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { laster.wrappedValue = false }

    /// Ser etter økten i informasjonskapslene for Torden-serveren.
    func sjekk(_ webView: WKWebView) {
        guard !levert, let vert = URL(string: Konto.adresse)?.host else { return }
        webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { [weak self] kaker in
            guard let self, !self.levert else { return }
            if let k = kaker.first(where: { $0.name == Konto.oktNavn && vert.hasSuffix($0.domain.trimmingCharacters(in: CharacterSet(charactersIn: "."))) && !$0.value.isEmpty }) {
                self.levert = true
                DispatchQueue.main.async { self.ferdig(k.value) }
            }
        }
    }
}

#if os(macOS)
struct SkjoldNett: NSViewRepresentable {
    let start: URL?
    @Binding var laster: Bool
    let ferdig: (String?) -> Void

    func makeCoordinator() -> SkjoldNettKoordinator { SkjoldNettKoordinator(laster: $laster, ferdig: ferdig) }

    func makeNSView(context: Context) -> WKWebView {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .nonPersistent()
        let w = WKWebView(frame: .zero, configuration: c)
        w.navigationDelegate = context.coordinator
        if let start { w.load(URLRequest(url: start)) }
        return w
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
#else
struct SkjoldNett: UIViewRepresentable {
    let start: URL?
    @Binding var laster: Bool
    let ferdig: (String?) -> Void

    func makeCoordinator() -> SkjoldNettKoordinator { SkjoldNettKoordinator(laster: $laster, ferdig: ferdig) }

    func makeUIView(context: Context) -> WKWebView {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .nonPersistent()
        let w = WKWebView(frame: .zero, configuration: c)
        w.navigationDelegate = context.coordinator
        w.isOpaque = false
        w.backgroundColor = UIColor(red: 0.043, green: 0.043, blue: 0.047, alpha: 1)
        if let start { w.load(URLRequest(url: start)) }
        return w
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
#endif
