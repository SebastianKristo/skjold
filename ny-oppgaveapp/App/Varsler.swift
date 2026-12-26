import BackgroundTasks
import UIKit
import Observation
import SwiftData
import UserNotifications

@MainActor
@Observable
final class Varsler: NSObject {
    static let delt = Varsler()
    private(set) var status: UNAuthorizationStatus = .notDetermined
    @ObservationIgnored private var oppdrag: Task<Void, Never>?
    @ObservationIgnored private var aktivPlan: Task<Void, Never>?
    @ObservationIgnored private var nyPlan = false
    nonisolated private static let kategori = "oppgave"

    var avslaatt: Bool { status == .denied }

    func start() {
        let s = UNUserNotificationCenter.current()
        s.delegate = self
        s.setNotificationCategories([
            UNNotificationCategory(
                identifier: Self.kategori,
                actions: [
                    UNNotificationAction(identifier: "fullfoer", title: "Fullfør"),
                    UNNotificationAction(identifier: "time", title: "Utsett én time"),
                    UNNotificationAction(identifier: "morgen", title: "I morgen"),
                ],
                intentIdentifiers: []
            ),
        ])
        Task { await oppdaterStatus() }
    }

    func oppdaterStatus() async {
        status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    }

    /// Spør bare første gang en oppgave trenger varsel.
    func spoerVedBehov() {
        guard !Demo.aktiv, UserDefaults.felles.bool(forKey: Nokkel.varsler) else { return }
        Task {
            await oppdaterStatus()
            if status == .notDetermined { await spoer() }
        }
    }

    func spoer() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        await oppdaterStatus()
        await planlegg()
    }

    func planleggSnart() {
        oppdrag?.cancel()
        oppdrag = Task {
            try? await Task.sleep(for: .milliseconds(200))
            guard !Task.isCancelled else { return }
            await planlegg()
        }
    }

    func fullforIBakgrunnen() {
        let app = UIApplication.shared
        let id = app.beginBackgroundTask(withName: "Oppdater varsler", expirationHandler: nil)
        Task {
            defer { if id != .invalid { app.endBackgroundTask(id) } }
            await planlegg()
        }
    }

    /// Bare én jobb skriver om gangen. Et nytt kall venter også på nyeste plan.
    func planlegg() async {
        guard !Demo.aktiv, !Handlinger.delt.midlertidig else { return }
        nyPlan = true
        if let aktivPlan {
            await aktivPlan.value
            return
        }
        let jobb = Task { @MainActor in
            while self.nyPlan {
                self.nyPlan = false
                do {
                    try await self.oppdaterPlan()
                    Handlinger.delt.varselfeil = false
                } catch { Handlinger.delt.varselfeil = true }
            }
            self.aktivPlan = nil
        }
        aktivPlan = jobb
        await jobb.value
    }

    private func oppdaterPlan() async throws {
        let senter = UNUserNotificationCenter.current()
        let tilgang = await senter.notificationSettings().authorizationStatus
        guard tilgang != .notDetermined, tilgang != .denied else { return }
        let valg = UserDefaults.felles
        // En separat lesekontekst ser bare bekreftede lagringer.
        let kontekst = ModelContext(Handlinger.delt.lager)
        let alle = try kontekst.fetch(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.slettet == nil }))
        var ventende = Set<UUID>()
        if let mappe = Fellesomraade.mappe {
            ventende = Set(try Widgettrykk.hent(i: mappe).map { $0.trykk.id })
        }
        let aktive = alle.filter { !ventende.contains($0.id) }
        let igjen = aktive.count { FastVisning.idag.passer($0, idag: .idag) }
        let plan = valg.bool(forKey: Nokkel.varsler)
            ? Varselplan.lag(aktive, naa: .now, heldag: valg.integer(forKey: Nokkel.heldag)) : []
        let gamle = await senter.pendingNotificationRequests().filter { $0.content.categoryIdentifier == Self.kategori }
        let oensket = Set(plan.map { $0.id.uuidString })
        var utgaatt = gamle.map(\.identifier).filter { !oensket.contains($0) }
        var antall = gamle.count
        for v in plan {
            guard !nyPlan else { return }
            let ny = Self.forespoersel(v)
            if let gammel = gamle.first(where: { $0.identifier == ny.identifier }) {
                if gammel.content.title == ny.content.title, gammel.content.body == ny.content.body,
                   let a = gammel.trigger as? UNCalendarNotificationTrigger,
                   let b = ny.trigger as? UNCalendarNotificationTrigger,
                   a.dateComponents == b.dateComponents { continue }
            } else {
                // Behold plass til prøvevarsel også når alle 60 oppgavene byttes.
                if antall >= 62, let id = utgaatt.popLast() {
                    senter.removePendingNotificationRequests(withIdentifiers: [id])
                    antall -= 1
                }
                antall += 1
            }
            try await senter.add(ny)
        }
        guard !nyPlan else { return }
        if !utgaatt.isEmpty { senter.removePendingNotificationRequests(withIdentifiers: utgaatt) }
        try await senter.setBadgeCount(valg.bool(forKey: Nokkel.merke) ? igjen : 0)
    }

    func prove() async {
        await oppdaterStatus()
        if status == .notDetermined { await spoer() }
        guard !avslaatt, status != .notDetermined else { return }
        let i = UNMutableNotificationContent()
        i.title = "Prøvevarsel fra Huske"
        i.body = "Dette er en test av varsler på telefonen."
        i.sound = .default
        do {
            try await UNUserNotificationCenter.current().add(
                UNNotificationRequest(identifier: "prove", content: i, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 3, repeats: false))
            )
            Handlinger.delt.meld("Prøvevarselet er planlagt")
        } catch { Handlinger.delt.meld("Kunne ikke sende prøvevarselet") }
    }

    nonisolated private static func forespoersel(_ v: Varsel) -> UNNotificationRequest {
        let i = UNMutableNotificationContent()
        i.title = v.tittel
        i.body = v.tekst
        i.sound = .default
        i.categoryIdentifier = kategori
        // Uten tidssone følger varselet klokka der telefonen er.
        let deler = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: v.tidspunkt)
        return UNNotificationRequest(
            identifier: v.id.uuidString, content: i,
            trigger: UNCalendarNotificationTrigger(dateMatching: deler, repeats: false)
        )
    }

    private func utfoer(_ handling: String, _ id: String) async {
        guard let uuid = UUID(uuidString: id) else { return }
        let h = Handlinger.delt
        guard !h.midlertidig else { return }
        h.hentFraWidget()
        guard let o = try? h.kontekst.fetch(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.id == uuid })).first, o.slettet == nil, !o.erFullfoert else { await planlegg(); return }
        switch handling {
        case "fullfoer": h.fullfor([o])
        case "time": h.utsettEnTime(o)
        case "morgen": h.utsett([o], til: Dag.idag.pluss(1))
        default: NotificationCenter.default.post(name: .aapneOppgave, object: nil, userInfo: ["id": id])
        }
        await planlegg()
    }
}

extension Varsler: UNUserNotificationCenterDelegate {
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {
        let handling = response.actionIdentifier, id = response.notification.request.identifier
        await utfoer(handling, id)
    }
}

extension Notification.Name {
    static let aapneOppgave = Notification.Name("aapneOppgave")
}

/// Fyller på varsler når det er flere enn iOS holder på samtidig.
@MainActor
enum Bakgrunn {
    nonisolated static let id = "no.kristo.skjold.huske.varsler"

    static func planlegg() {
        let f = BGAppRefreshTaskRequest(identifier: id)
        f.earliestBeginDate = .now.addingTimeInterval(6 * 3600)
        try? BGTaskScheduler.shared.submit(f)
    }
}
