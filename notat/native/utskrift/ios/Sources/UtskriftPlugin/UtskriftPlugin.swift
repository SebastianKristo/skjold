import Foundation
import UIKit
import Capacitor

// Skriver ut det appvisningen viser. Siden som skal skrives ut legges inn i visningen av web-appen
// (bare synlig i utskrift, med @media print), så skrifter og matte er de samme som i appen.
@objc(UtskriftPlugin)
public class UtskriftPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "UtskriftPlugin"
    public let jsName = "Utskrift"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "skrivUt", returnType: CAPPluginReturnPromise)
    ]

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
