import Foundation
import UserNotifications

/* ---------------- Skjold Huske: varslene ---------------- */
// - Lokale varsler fra GET /api/huske/plan (de neste 7 dagene, maks 64). De kommer også når nettet er borte. Planen hentes på nytt
//   ved start, etter endringer og når appen kommer fram, og varsler som ikke står i planen lenger, fjernes.
// - Køen GET /api/notify/pending og sanntid `notify` (kategorien «huske») vises med en gang når appen kjører.
// - Varsel-id-en er serverens `tag` (huske-42), så et nytt varsel for samme oppgave erstatter det gamle.
// - Handlingene «Utsett» og «Ferdig» (UNNotificationCategory) kaller /snooze {preset} og /complete. Uten innlogging brukes den
//   signerte lenken i varselet (POST /api/huske/action med actionToken).

enum HuskeVarsler {
    static let kategori = "huske.paminnelse"
    static let utsett = "snooze"
    static let ferdig = "done"
    private static let markor = "huske.varsel.markor"

    static var senter: UNUserNotificationCenter { UNUserNotificationCenter.current() }

    /// Kategorien med Utsett og Ferdig. Kalles ved oppstart.
    static func registrer() {
        let u = UNNotificationAction(identifier: utsett, title: "Utsett", options: [])
        let f = UNNotificationAction(identifier: ferdig, title: "Ferdig", options: [])
        let k = UNNotificationCategory(identifier: kategori, actions: [u, f], intentIdentifiers: [], options: [])
        senter.setNotificationCategories([k])
    }

    static func spørOmLov() async -> Bool {
        (try? await senter.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    static func id(oppgave: Int) -> String { "huske-\(oppgave)" }

    /// Lager innholdet. userInfo bærer oppgave-id, standardvalget for Utsett og (fra køen) den signerte lenken.
    static func innhold(tittel: String, tekst: String?, oppgave: Int, utsettValg: String?, lenke: String?) -> UNMutableNotificationContent {
        let c = UNMutableNotificationContent()
        c.title = tittel
        if let tekst { c.body = tekst }
        c.sound = .default
        c.categoryIdentifier = kategori
        c.threadIdentifier = "huske"
        var info: [String: Any] = ["taskId": oppgave]
        if let utsettValg { info["snooze"] = utsettValg }
        if let lenke { info["actionToken"] = lenke }
        c.userInfo = info
        return c
    }

    static func dato(_ iso: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    /// Henter planen og planlegger de lokale varslene på nytt.
    static func planlegg(api: HuskeAPI) async {
        guard let plan = try? await api.plan(dager: 7) else { return }
        let naa = Date()
        var nye: [String: UNNotificationRequest] = [:]
        for p in plan.items {
            guard let at = dato(p.at), at > naa.addingTimeInterval(5) else { continue }
            let ident = p.tag ?? HuskeVarsler.id(oppgave: p.taskId)
            let komp = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: at)
            let trigger = UNCalendarNotificationTrigger(dateMatching: komp, repeats: false)
            let c = innhold(tittel: p.title, tekst: p.body, oppgave: p.taskId, utsettValg: p.snoozeDefault, lenke: nil)
            nye[ident] = UNNotificationRequest(identifier: ident, content: c, trigger: trigger)
        }
        let ventende = await senter.pendingNotificationRequests()
        let gamle = ventende.map { $0.identifier }.filter { $0.hasPrefix("huske-") && nye[$0] == nil }
        if !gamle.isEmpty { senter.removePendingNotificationRequests(withIdentifiers: gamle) }
        // iOS beholder bare 64 ventende varsler per app.
        for r in nye.values.prefix(60) {
            try? await senter.add(r)
        }
    }

    /// Viser varslene i køen som ikke er vist ennå. Første gang lagres bare markøren, så gamle varsler ikke kommer på nytt.
    static func hentKo(api: HuskeAPI) async {
        let d = UserDefaults.standard
        let forste = d.object(forKey: markor) == nil
        let siden = d.integer(forKey: markor)
        guard let ko = try? await api.varselKo(siden: siden) else { return }
        if let c = ko.cursor { d.set(c, forKey: markor) }
        if forste { return }
        let vist = Set(await senter.deliveredNotifications().map { $0.request.identifier })
        for v in ko.items where v.category == "huske" || v.kind == "huske.paminnelse" {
            await vis(v, unntatt: vist)
        }
    }

    /// Viser ett varsel nå (fra køen eller fra et stedstreff).
    static func vis(_ v: HuskeVarsel, unntatt vist: Set<String> = []) async {
        guard let oppgave = v.taskId else { return }
        let ident = v.tag ?? HuskeVarsler.id(oppgave: oppgave)
        if vist.contains(ident) { return }
        let c = innhold(tittel: v.title, tekst: v.body, oppgave: oppgave, utsettValg: v.snoozeDefault, lenke: v.actionToken)
        try? await senter.add(UNNotificationRequest(identifier: ident, content: c, trigger: nil))
    }

    static func fjern(oppgave: Int) {
        let ident = HuskeVarsler.id(oppgave: oppgave)
        senter.removePendingNotificationRequests(withIdentifiers: [ident])
        senter.removeDeliveredNotifications(withIdentifiers: [ident])
    }

    static func fjernAlle() {
        Task {
            let ventende = await senter.pendingNotificationRequests().map { $0.identifier }.filter { $0.hasPrefix("huske-") }
            senter.removePendingNotificationRequests(withIdentifiers: ventende)
        }
        UserDefaults.standard.removeObject(forKey: markor)
    }

    /// Svar på Utsett, Ferdig eller trykk på varselet.
    @MainActor static func svar(handling: String, info: [AnyHashable: Any]) async {
        let store = HuskeStore.delt
        let oppgave: Int? = (info["taskId"] as? Int) ?? (info["taskId"] as? NSNumber)?.intValue
        guard let oppgave else { return }
        let valg = info["snooze"] as? String
        let lenke = info["actionToken"] as? String
        switch handling {
        case utsett, ferdig:
            let api = store.api
            do {
                if store.innlogget {
                    if handling == utsett { _ = try await api.utsett(oppgave, valg: valg) } else { _ = try await api.ferdig(oppgave) }
                } else if let lenke {
                    try await api.handlingMedLenke(token: lenke, handling: handling, valg: valg)
                }
            } catch {
                // Uten nett: varselet kommer igjen fra planen. Ingenting å vise her.
            }
            if handling == ferdig { fjern(oppgave: oppgave) }
            await store.oppfrisk()
            if store.innlogget { await planlegg(api: store.api) }
        default:
            store.valgtOppgave = oppgave
            if let t = store.oppgave(oppgave), let l = t.list, store.aktivListe == nil, store.aktivVisning == nil {
                store.utvalg = .liste(l)
            }
        }
    }
}

/// Mottar handlingene fra varslene (iPhone, iPad og Mac). Varsler vises også når appen er åpen.
final class HuskeVarselDelegat: NSObject, UNUserNotificationCenterDelegate {
    static let delt = HuskeVarselDelegat()

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let handling = response.actionIdentifier
        let info = response.notification.request.content.userInfo
        Task { @MainActor in
            await HuskeVarsler.svar(handling: handling, info: info)
            completionHandler()
        }
    }
}
