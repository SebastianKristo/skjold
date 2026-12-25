import BackgroundTasks
import Observation
import SwiftData
import UserNotifications

@MainActor
@Observable
final class Varsler: NSObject {
    static let delt = Varsler()
    private(set) var status: UNAuthorizationStatus = .notDetermined
    @ObservationIgnored private var oppdrag: Task<Void, Never>?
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
        guard !Demo.aktiv else { return }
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
            try? await Task.sleep(for: .seconds(0.5))
            guard !Task.isCancelled else { return }
            await planlegg()
        }
    }

    func planlegg() async {
        guard !Demo.aktiv else { return }
        let valg = UserDefaults.felles
        let alle = (try? Handlinger.delt.kontekst.fetch(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.slettet == nil }))) ?? []
        let igjen = alle.count { FastVisning.idag.passer($0, idag: .idag) }
        let plan = valg.bool(forKey: Nokkel.varsler)
            ? Varselplan.lag(alle, naa: .now, heldag: valg.integer(forKey: Nokkel.heldag)) : []
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
        try? await UNUserNotificationCenter.current().setBadgeCount(valg.bool(forKey: Nokkel.merke) ? igjen : 0)
        for v in plan {
            guard !Task.isCancelled else { return }
            try? await UNUserNotificationCenter.current().add(Self.forespoersel(v))
        }
    }

    func prove() async {
        await oppdaterStatus()
        if status == .notDetermined { await spoer() }
        let i = UNMutableNotificationContent()
        i.title = "Slik ser et varsel ut"
        i.body = "Du kan fullføre eller utsette rett herfra."
        i.sound = .default
        try? await UNUserNotificationCenter.current().add(
            UNNotificationRequest(identifier: "prove", content: i, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 3, repeats: false))
        )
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

    private func utfoer(_ handling: String, _ id: String) {
        guard let uuid = UUID(uuidString: id) else { return }
        let h = Handlinger.delt
        guard let o = try? h.kontekst.fetch(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.id == uuid })).first else { return }
        switch handling {
        case "fullfoer": h.fullfor([o])
        case "time": h.utsettEnTime(o)
        case "morgen": h.utsett([o], til: Dag.idag.pluss(1))
        default: NotificationCenter.default.post(name: .aapneOppgave, object: nil, userInfo: ["id": id])
        }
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
