import CoreLocation
import Foundation
import UserNotifications

/* ---------------- Skjold Huske: påminnelse ved sted ---------------- */
// Serveren sier hvilke geofencer appen skal lage (GET /api/huske/geofences, maks 20: grensen i iOS). Appen lar Core Location
// overvåke dem, også når appen ikke kjører, og melder treff til POST /api/huske/geofences/hit. Svaret har teksten til varselet,
// som appen viser selv med Utsett og Ferdig. Uten nett vises et enkelt varsel med oppgavens tittel.
// Krever «Alltid»-tillatelse til posisjon. Spør først når det finnes et stedsvarsel.

final class HuskeStedsvarsler: NSObject, CLLocationManagerDelegate {
    static let delt = HuskeStedsvarsler()

    private let lm = CLLocationManager()
    private let prefiks = "huske."
    private let lagerNokkel = "huske.geofencer"

    override init() {
        super.init()
        lm.delegate = self
    }

    var tilgang: CLAuthorizationStatus { lm.authorizationStatus }

    /// Henter geofencene og bytter ut dem Core Location overvåker.
    func oppdater(api: HuskeAPI) async {
        guard CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
        guard let liste = try? await api.geofencer() else { return }
        await MainActor.run { self.bruk(liste) }
    }

    @MainActor private func bruk(_ liste: [HuskeGeofence]) {
        lagre(liste)
        if liste.isEmpty {
            stoppAlle()
            return
        }
        switch lm.authorizationStatus {
        case .notDetermined:
            lm.requestAlwaysAuthorization()
        #if os(iOS)
        case .authorizedWhenInUse:
            lm.requestAlwaysAuthorization()
        #endif
        default:
            break
        }
        let nye = Dictionary(liste.prefix(20).map { (prefiks + $0.id, $0) }, uniquingKeysWith: { a, _ in a })
        for r in lm.monitoredRegions where r.identifier.hasPrefix(prefiks) && nye[r.identifier] == nil {
            lm.stopMonitoring(for: r)
        }
        let finnes = Set(lm.monitoredRegions.map { $0.identifier })
        for (id, g) in nye where !finnes.contains(id) {
            let radius = min(max(g.radius, 50), lm.maximumRegionMonitoringDistance)
            let region = CLCircularRegion(center: CLLocationCoordinate2D(latitude: g.lat, longitude: g.lon), radius: radius, identifier: id)
            region.notifyOnEntry = g.on != "leave"
            region.notifyOnExit = g.on == "leave"
            lm.startMonitoring(for: region)
        }
    }

    func stoppAlle() {
        for r in lm.monitoredRegions where r.identifier.hasPrefix(prefiks) {
            lm.stopMonitoring(for: r)
        }
        UserDefaults.standard.removeObject(forKey: lagerNokkel)
    }

    private func lagre(_ liste: [HuskeGeofence]) {
        let enkel: [[String: Any]] = liste.map { ["id": $0.id, "taskId": $0.taskId, "title": $0.title, "on": $0.on] }
        UserDefaults.standard.set(enkel, forKey: lagerNokkel)
    }

    /// Oppgaven og retningen for en region (fra det som ble lagret sist).
    private func oppslag(_ identifier: String) -> (oppgave: Int, tittel: String, paa: String)? {
        let id = String(identifier.dropFirst(prefiks.count))
        let liste = (UserDefaults.standard.array(forKey: lagerNokkel) as? [[String: Any]]) ?? []
        guard let o = liste.first(where: { ($0["id"] as? String) == id }) else { return nil }
        let oppgave = (o["taskId"] as? Int) ?? (o["taskId"] as? NSNumber)?.intValue ?? 0
        return (oppgave, (o["title"] as? String) ?? "Skjold Huske", (o["on"] as? String) ?? "arrive")
    }

    private func treff(_ region: CLRegion, paa: String) {
        guard region.identifier.hasPrefix(prefiks), let o = oppslag(region.identifier), o.paa == paa, o.oppgave > 0 else { return }
        Task { @MainActor in
            let api = HuskeStore.delt.api
            do {
                let svar = try await api.geofenceTreff(oppgave: o.oppgave, på: paa)
                if let v = svar.notification {
                    await HuskeVarsler.vis(v)
                }
            } catch {
                let tekst = paa == "leave" ? "Du drar nå" : "Du er framme"
                let c = HuskeVarsler.innhold(tittel: o.tittel, tekst: tekst, oppgave: o.oppgave, utsettValg: nil, lenke: nil)
                try? await HuskeVarsler.senter.add(UNNotificationRequest(identifier: HuskeVarsler.id(oppgave: o.oppgave), content: c, trigger: nil))
            }
        }
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        treff(region, paa: "arrive")
    }

    func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        treff(region, paa: "leave")
    }

    func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
        NSLog("Huske: kunne ikke overvåke %@: %@", region?.identifier ?? "?", error.localizedDescription)
    }
}

/// Én posisjon nå (for «Lagre der jeg er nå» under Steder).
@MainActor
final class HuskePosisjon: NSObject, CLLocationManagerDelegate {
    private let lm = CLLocationManager()
    private var fortsett: CheckedContinuation<CLLocationCoordinate2D?, Never>?
    private static var aktiv: HuskePosisjon?

    static func hent() async -> CLLocationCoordinate2D? {
        let p = HuskePosisjon()
        aktiv = p
        defer { aktiv = nil }
        return await withCheckedContinuation { (c: CheckedContinuation<CLLocationCoordinate2D?, Never>) in
            p.fortsett = c
            p.lm.delegate = p
            p.lm.desiredAccuracy = kCLLocationAccuracyHundredMeters
            if p.lm.authorizationStatus == .notDetermined {
                #if os(iOS)
                p.lm.requestWhenInUseAuthorization()
                #else
                p.lm.requestAlwaysAuthorization()
                #endif
            }
            p.lm.requestLocation()
        }
    }

    private func ferdig(_ k: CLLocationCoordinate2D?) {
        fortsett?.resume(returning: k)
        fortsett = nil
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let k = locations.last?.coordinate
        Task { @MainActor in self.ferdig(k) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.ferdig(nil) }
    }
}
