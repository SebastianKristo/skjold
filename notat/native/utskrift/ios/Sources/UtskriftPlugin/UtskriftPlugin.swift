import WidgetKit
import Foundation
import UIKit
import Capacitor
import AuthenticationServices

// Skriver ut det appvisningen viser. Siden som skal skrives ut legges inn i visningen av web-appen
// (bare synlig i utskrift, med @media print), så skrifter og matte er de samme som i appen.
// Har også innloggingsvinduet («Logg inn med Skjold»): Apples eget vindu for innlogging (ASWebAuthenticationSession),
// som de andre Skjold-appene. Det lukker seg selv når siden går til skjoldnotat://.
@objc(UtskriftPlugin)
public class UtskriftPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "UtskriftPlugin"
    public let jsName = "Utskrift"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "widget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "skrivUt", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "loggInn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lukkInnlogging", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bakgrunn", returnType: CAPPluginReturnPromise)
    ]

    @objc func widget(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { call.reject("Mangler widgetdata"); return }
        let data = Data(json.utf8)
        if WidgetLager.les() != data {
            guard WidgetLager.skriv(data) else { call.reject("Kunne ikke oppdatere widgetene"); return }
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }

    private var innlogging: ASWebAuthenticationSession?

    /// Åpner url i innloggingsvinduet. Svarer {url} når siden går til skjoldnotat://…, eller {avbrutt: true}.
    @objc func loggInn(_ call: CAPPluginCall) {
        guard let tekst = call.getString("url"), let url = URL(string: tekst) else {
            call.reject("Mangler adressen til innloggingen")
            return
        }
        let skjema = call.getString("skjema") ?? "skjoldnotat"
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.innlogging?.cancel()
            let okt = ASWebAuthenticationSession(url: url, callbackURLScheme: skjema) { [weak self] svar, feil in
                self?.innlogging = nil
                if let svar = svar {
                    call.resolve(["url": svar.absoluteString])
                } else if let feil = feil as? ASWebAuthenticationSessionError, feil.code == .canceledLogin {
                    call.resolve(["avbrutt": true])
                } else {
                    call.reject(feil?.localizedDescription ?? "Innloggingen feilet")
                }
            }
            okt.presentationContextProvider = self
            okt.prefersEphemeralWebBrowserSession = true
            self.innlogging = okt
            if !okt.start() {
                self.innlogging = nil
                call.reject("Fikk ikke åpnet innloggingsvinduet")
            }
        }
    }

    /// Lukker innloggingsvinduet (appen har fått svaret fra serveren).
    @objc func lukkInnlogging(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.innlogging?.cancel()
            self?.innlogging = nil
            call.resolve()
        }
    }

    /// Bakgrunnen bak appvisningen (vinduet og WKWebView) i appens farge, {farge: "#191919"}.
    /// Synes bak tastaturet og rundt de runde hjørnene på det. Brukes når temaet i appen ikke følger systemet.
    @objc func bakgrunn(_ call: CAPPluginCall) {
        guard let farge = Self.farge(call.getString("farge") ?? "") else {
            call.reject("Ugyldig farge")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let vc = self?.bridge?.viewController else {
                call.reject("Fant ikke appvisningen")
                return
            }
            vc.view.window?.backgroundColor = farge
            vc.view.backgroundColor = farge
            vc.view.superview?.backgroundColor = farge
            if let web = self?.bridge?.webView {
                web.backgroundColor = farge
                web.scrollView.backgroundColor = farge
            }
            call.resolve()
        }
    }

    private static func farge(_ hex: String) -> UIColor? {
        let h = hex.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "#", with: "")
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        return UIColor(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1)
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let vindu = bridge?.viewController?.view.window { return vindu }
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return scene?.windows.first(where: { $0.isKeyWindow }) ?? scene?.windows.first ?? ASPresentationAnchor()
    }

    @objc func skrivUt(_ call: CAPPluginCall) {
        let navn = call.getString("navn") ?? "Skjold Notat"
        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.bridge?.webView, let vc = self?.bridge?.viewController else {
                call.reject("Fant ikke appvisningen")
                return
            }
            guard UIPrintInteractionController.isPrintingAvailable else {
                call.reject("Utskrift er ikke tilgjengelig på denne enheten")
                return
            }
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = navn
            info.outputType = .general
            let kontroll = UIPrintInteractionController.shared
            kontroll.printInfo = info
            kontroll.printFormatter = webView.viewPrintFormatter()
            let ferdig: UIPrintInteractionController.CompletionHandler = { _, fullfort, feil in
                if let feil = feil {
                    call.reject(feil.localizedDescription)
                } else {
                    call.resolve(["fullfort": fullfort])
                }
            }
            if UIDevice.current.userInterfaceIdiom == .pad {
                let b = vc.view.bounds
                kontroll.present(from: CGRect(x: b.midX, y: b.minY + 60, width: 1, height: 1), in: vc.view, animated: true, completionHandler: ferdig)
            } else {
                kontroll.present(animated: true, completionHandler: ferdig)
            }
        }
    }
}
