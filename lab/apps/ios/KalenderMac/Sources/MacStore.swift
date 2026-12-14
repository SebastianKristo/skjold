import SwiftUI
import AppKit

/* ---------------- Prompt 34: Kalender for Mac – data (samme konto og backend som web og iPhone) ---------------- */
// Sannheten ligger på Homelab-serveren (/api/kalender). Fase 4 (Q28): macOS 14 og @Observable, som KalStore på iOS.
// Visning (view/anchor) ligger per vindu i MacWin; her ligger dataene, innloggingen og innstillingene som deles av alle vinduer.

struct MacToast: Equatable {
    let id: Int
    let text: String
    let undoId: String
}

/// Skjemaet «Ny hendelse».
struct MacNewForm: Equatable {
    var title: String = ""
    var loc: String = ""
    var day: Date = Date()
    var allDay: Bool = false
    var start: Date = Date()
    var end: Date = Date()
    var cal: String = "p"
    var rem: Int? = 60
}

@MainActor
@Observable
final class MacStore {
    static let shared: MacStore = MacStore()

    /* ---------- Innlogging ---------- */
    // Prompt 43: fra UserDefaults (adressene), ikke Nøkkelringen – tokenet leses i bakgrunnen (bootstrap43).
    var loggedIn: Bool = MacSession.hasLogin
    var userName: String = MacSession.user

    /* ---------- Data ---------- */
    var cals: [KalCal] = KalCals.defaults
    var serverCals: Bool = false
    var events: [KalEvent] = []
    var wx: [String: KalWxDay] = [:]
    var loading: Bool = false
    var lastError: String = ""
    /// Prompt 43: serveren svarer ikke – «Ikke tilkoblet home.kristo.no · viser lagret kalender».
    var offline43: Bool = false
    var updated: Date? = nil
    private(set) var byDay: [String: [KalEvent]] = [:]
    private(set) var all: [KalEvent] = []
    var toast: MacToast? = nil
    /// Q34 (E-B12): «Slå sammen kalenderne: 6 → 4?» fra serveren (migration.proposed), og om ja-et er sendt (MacMerge.swift).
    var mergeProposal: KalMigration39? = nil
    var merging: Bool = false
    /// Endres ved midnatt og hvert minutt, så «i dag» og nå-linja oppdateres.
    var tick: Int = 0

    /* ---------- Innstillinger (Kalender → Innstillinger …) ---------- */
    var showWeeks: Bool = MacStore.boolPref("mac.sw", true) { didSet { MacStore.setPref("mac.sw", showWeeks) } }
    var showWx: Bool = MacStore.boolPref("mac.swx", true) { didSet { MacStore.setPref("mac.swx", showWx) } }
    /// system | light | dark
    var theme: String = UserDefaults.standard.string(forKey: "mac.theme") ?? "system" {
        didSet {
            UserDefaults.standard.set(theme, forKey: "mac.theme")
            MacApp.applyTheme(theme)
        }
    }
    /// Menylinje-kalenderen av/på og hva den viser: icon | date | next.
    var menuBarOn: Bool = MacStore.boolPref("mac.mb", true) { didSet { MacStore.setPref("mac.mb", menuBarOn) } }
    var menuBarMode: String = UserDefaults.standard.string(forKey: "mac.mbMode") ?? "next" {
        didSet { UserDefaults.standard.set(menuBarMode, forKey: "mac.mbMode") }
    }
    /// Prompt 38: hovedvinduet kunne vise web-kalenderen (<server>/kalender?app=mac).
    /// Prompt 39: den innebygde (native) kalenderen er fasit igjen – web-visningen er bare et valg, av som standard.
    var useWeb38: Bool = MacStore.web39Pref() {
        didSet {
            MacStore.setPref("mac.web38", useWeb38)
            MacWeb38Model.prefChanged()
        }
    }
    /// Antall hendelser i dag som merke på Dock-ikonet.
    var dockBadge: Bool = MacStore.boolPref("mac.badge", true) { didSet { MacStore.setPref("mac.badge", dockBadge); MacDock.refresh() } }
    /// Standardvarsel (minutter, -1 = ingen).
    var defRemRaw: Int = (UserDefaults.standard.object(forKey: "mac.drem") as? Int) ?? 60 {
        didSet { UserDefaults.standard.set(defRemRaw, forKey: "mac.drem") }
    }
    var defRem: Int? { defRemRaw < 0 ? nil : defRemRaw }
    /// Prompt 46: standardkalenderen (profilens prefs.defaultCalendar). "" = ikke valgt.
    var defCal46: String = UserDefaults.standard.string(forKey: "mac46.defCal") ?? "" {
        didSet { UserDefaults.standard.set(defCal46, forKey: "mac46.defCal") }
    }
    var defCalId46: String { KalDef46.pick(cals, preferred: defCal46) }

    /* ---------- Prompt 35: samme valg som iPhone-appen (profilen /api/kalender/calendars/prefs) ---------- */
    /// mon | sun – måned, år, uke, ukenummer og minikalenderen.
    var weekStart: String = KalWeek35.raw { didSet { KalWeek35.set(weekStart) } }
    /// Visningen nye vinduer åpner i: mnd | uke | 3d | dag | liste.
    var openView: String = UserDefaults.standard.string(forKey: "mac.openView") ?? "mnd" {
        didSet { UserDefaults.standard.set(openView, forKey: "mac.openView") }
    }
    /// Standard varighet (min) for nye hendelser.
    var defDur: Int = (UserDefaults.standard.object(forKey: "mac.defDur") as? Int) ?? 60 {
        didSet { UserDefaults.standard.set(defDur, forKey: "mac.defDur") }
    }
    /// Tidslinje starter: now | 06 | 08
    var tlStart: String = UserDefaults.standard.string(forKey: "mac.tlStart") ?? "now" {
        didSet { UserDefaults.standard.set(tlStart, forKey: "mac.tlStart") }
    }
    var nBd: Bool = MacStore.boolPref("mac.nBd", true) { didSet { MacStore.setPref("mac.nBd", nBd) } }
    /// Prompt 43: Innstillinger → Generelt → Varsler (av = ingen lokale varsler fra Kalender).
    var notify43: Bool = MacStore.boolPref("mac43.notify", true) {
        didSet {
            MacStore.setPref("mac43.notify", notify43)
            rebuild()
        }
    }
    /// Prompt 43: Innstillinger → Generelt → Glimt i menylinjen (skrivefeltet i menyen).
    var mbGlimt43: Bool = MacStore.boolPref("mac43.mbGlimt", true) { didSet { MacStore.setPref("mac43.mbGlimt", mbGlimt43) } }
    var nFr: Bool = MacStore.boolPref("mac.nFr", true) { didSet { MacStore.setPref("mac.nFr", nFr) } }
    /// Lokale valg til serveren har bekreftet dem.
    @ObservationIgnored var hidMenuLocal: [String: Bool] = (UserDefaults.standard.dictionary(forKey: "mac.hidMenu") as? [String: Bool]) ?? [:]
    @ObservationIgnored var colLocal: [String: String] = (UserDefaults.standard.dictionary(forKey: "mac.calCol") as? [String: String]) ?? [:]

    /* ---------- Lokale tillegg ---------- */
    @ObservationIgnored private var pending: [KalEvent] = MacStore.loadList("mac.pending")
    @ObservationIgnored private var hiddenIds: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "mac.del") ?? [])
    @ObservationIgnored private var remOverride: [String: Int] = (UserDefaults.standard.dictionary(forKey: "mac.rem") as? [String: Int]) ?? [:]
    @ObservationIgnored private var calOverride: [String: String] = (UserDefaults.standard.dictionary(forKey: "mac.calOf") as? [String: String]) ?? [:]
    @ObservationIgnored private var srcOf: [String: String] = (UserDefaults.standard.dictionary(forKey: "mac.src") as? [String: String]) ?? [:]
    @ObservationIgnored private var calOn: [String: Bool] = (UserDefaults.standard.dictionary(forKey: "mac.calOn") as? [String: Bool]) ?? [:]
    @ObservationIgnored private var toastSeq: Int = 0
    @ObservationIgnored private var noRetry: Set<String> = []
    @ObservationIgnored private var poll: Timer? = nil
    @ObservationIgnored private var minuteTimer: Timer? = nil
    @ObservationIgnored private var loadedFrom: String = ""
    @ObservationIgnored private var loadedTo: String = ""
    @ObservationIgnored private var lastDay: String = KalD.todayKey()

    init() {
        // Prompt 89: den gamle feilstavede standardadressen → os.smarthjemeksperten.no (KalServerCore.swift, MacLogin.swift).
        KalSrv89.migrate()
        MacLogin89.migrate()
        // Prompt 37: fagfargene synkes med profilen (PUT/GET /api/me/layout subjectColors).
        KalFag37.pushEnabled = true
        if let d = UserDefaults.standard.data(forKey: "mac.snapshot"), let snap = try? JSONDecoder().decode(KalSnapshot.self, from: d) {
            if !snap.cals.isEmpty { cals = KalCals39.normalize(snap.cals) }
            events = snap.events.filter { (e: KalEvent) -> Bool in !e.pending }
            var w: [String: KalWxDay] = [:]
            for x in snap.wx { w[x.day] = x }
            wx = w
        }
        applyCalOn()
        // Ikke varsler/Dock her: de leser MacStore.shared, som ikke er ferdig laget ennå.
        rebuild(sideEffects: false)
    }

    /// Prompt 39: slår web-kalenderen av én gang for dem som hadde den lagret som på fra prompt 38. Etterpå gjelder brukerens valg.
    static func web39Pref() -> Bool {
        let d: UserDefaults = UserDefaults.standard
        if !d.bool(forKey: "mac.web39migrated") {
            d.set(true, forKey: "mac.web39migrated")
            d.set(false, forKey: "mac.web38")
            return false
        }
        return (d.object(forKey: "mac.web38") as? Bool) ?? false
    }

    static func boolPref(_ k: String, _ def: Bool) -> Bool { (UserDefaults.standard.object(forKey: k) as? Bool) ?? def }
    static func setPref(_ k: String, _ v: Bool) { UserDefaults.standard.set(v, forKey: k) }

    /* ---------- Innlogging ---------- */

    func didLogin(bases: [String], token: String, user: String) {
        MacSession.save(bases: bases, token: token, user: user)
        loggedIn = true
        userName = user
        MacLive.shared.start()
        Task { await self.load(force: true) }
    }

    func logout() {
        if let t = MacSession.token {
            // Trekk tilbake app-tokenet på serveren (best effort).
            Task { _ = try? await KalNet.send("POST", "/finans/api/auth/logout", json: [:], timeout: 8, bases: MacSession.bases, token: t) }
        }
        MacLive.shared.stop()
        // Prompt 38: glem økt-cookien i web-visningen.
        MacWeb38Model.signOutAll()
        MacSession.clear()
        loggedIn = false
        events = []
        pending = []
        // Prompt 45: også en buffer som venter i bakgrunnskøen forkastes (ellers kunne den skrives etter utloggingen).
        MacSnap45.clear()
        MacWidgets41.clear()
        rebuild()
    }

    /* ---------- Prompt 43: oppstart uten å blokkere hovedtråden ---------- */

    /// Vinduet tegnes med bufferen (mac.snapshot) med en gang; tokenet leses fra Nøkkelringen i bakgrunnen, så synk.
    func bootstrap43() async {
        guard loggedIn else { return }
        let tok: String? = await MacSession.load()
        if tok == nil {
            // Nøkkelringen er tom eller tilgangen ble avvist: logg inn på nytt (ingen frysing, ingen ny dialog).
            if loggedIn && MacSession.token == nil {
                loggedIn = false
                lastError = "Logg inn på nytt."
            }
            return
        }
        MacLive.shared.start()
        await load(force: true)
        await MacLogin41Model.syncServers()
    }

    /// Vertsnavnet i «Ikke tilkoblet …».
    var host43: String {
        // Prompt 46: domenet appen er logget inn med, aldri en intern Docker-adresse (172.18.0.3).
        let login: String = UserDefaults.standard.string(forKey: "mac.lastServer") ?? ""
        let b: String = KalSrv46.pick(login: login, bases: MacSession.bases)
        if b.isEmpty { return KalSrv46.host(KalAuth41.defaultBase) }
        return KalSrv46.display(b, others: MacSession.bases)
    }

    /* ---------- Henting ---------- */

    /// Henter −8 … +26 uker rundt anchor (og i dag), kalenderne og været.
    func load(around anchor: String? = nil, force: Bool = false) async {
        guard loggedIn else { return }
        let tk: String = KalD.todayKey()
        let a: String = anchor ?? tk
        let lo: String = a < tk ? a : tk
        let hi: String = a > tk ? a : tk
        let from: String = KalD.addKey(lo, -56)
        let to: String = KalD.addKey(hi, 182)
        if !force && !loadedFrom.isEmpty && from >= loadedFrom && to <= loadedTo { return }
        if loading && !force { return }
        // Prompt 43: tokenet kan fortsatt leses i bakgrunnen (oppstart) – vent på det i stedet for å sende uten (401 → utlogging).
        if MacSession.token == nil {
            if await MacSession.load() == nil { return }
        }
        loading = true
        defer { loading = false }
        if let res = await KalCalAPI35.fetch() {
            serverCals = true
            cals = res.cals
            applyServerPrefs(res.prefs)
            announceMigration39()
            mergeProposal = KalMergeOffer.pending(KalCals39.migration, seenKey: MacStore.mergeSeenKey)
        } else {
            serverCals = false
            mergeLocalCals()
        }
        applyCalOn()
        let ids: Set<String> = Set(cals.map { (c: KalCal) -> String in c.id })
        do {
            let list: [KalEvent] = try await KalNet.events(from: from, to: to, calIds: ids)
            events = list
            loadedFrom = from
            loadedTo = to
            lastError = ""
            offline43 = false
            updated = Date()
            MacLog43.app.debug("Synk: \(list.count, privacy: .public) hendelser")
            for e in list where !cals.contains(where: { (c: KalCal) -> Bool in c.id == e.cal }) {
                if let d = KalCals.defaults.first(where: { (c: KalCal) -> Bool in c.id == e.cal }) { cals.append(d) }
            }
            // Prompt 42: trekk fra Abonnementer uten kalenderen i lista (eldre server) får den lokalt.
            KalAb42.ensureCal(&cals, events: list)
            applyCalOn()
            KalMedia44.tint(&cals)
            // Prompt 44: tegn med en gang – vær, kø og fagfarger kommer etterpå.
            rebuild()
            saveSnapshot()
        } catch let e as KalNetError {
            // Prompt 44: 401 er allerede forsøkt fornyet (KalAuthGate44). Bare et tilbakekalt token logger ut.
            let revoked: Bool = e.status == 401 && e.revoked44
            lastError = revoked ? "Innloggingen er utløpt. Logg inn på nytt." : (e.status == 401 ? "" : e.message)
            offline43 = e.status == 0 || (e.status == 401 && !revoked)
            MacLog43.app.debug("Synk feilet: \(e.status, privacy: .public)")
            if revoked { logout() }
        } catch {
            lastError = error.localizedDescription
            offline43 = true
        }
        // Prompt 43: uten nett – vis lagret kalender, ikke vent på vær/kø (hver gir egne tidsavbrudd).
        if offline43 {
            rebuild()
            return
        }
        // Logget ut underveis (401): ikke skriv bufferen eller send køen på nytt.
        if !loggedIn { return }
        let w: [KalWxDay] = await KalNet.weather(from: tk, to: KalD.addKey(tk, 15))
        if !w.isEmpty {
            var o: [String: KalWxDay] = [:]
            for d in w { o[d.day] = d }
            wx = o
        }
        await flushPending()
        await KalFag37.pull()
        rebuild()
        saveSnapshot()
    }

    /// Reserve når WebSocket-en er nede: hvert 60. sekund. Hvert minutt: «nå» og midnatt.
    func startTimers() {
        poll?.invalidate()
        poll = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { (_: Timer) in
            Task { @MainActor in
                if !MacLive.shared.connected { await MacStore.shared.load(force: true) }
            }
        }
        minuteTimer?.invalidate()
        minuteTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { (_: Timer) in
            Task { @MainActor in MacStore.shared.minute() }
        }
    }

    private func minute() {
        tick += 1
        let tk: String = KalD.todayKey()
        if tk != lastDay {
            lastDay = tk
            rebuild()
            MacDock.refresh()
            Task { await self.load(force: true) }
        }
    }

    private func mergeLocalCals() {
        var list: [KalCal] = KalCals.defaults
        let extra: [KalCal] = MacStore.loadCals("mac.localCals")
        for c in extra where !list.contains(where: { (x: KalCal) -> Bool in x.id == c.id }) { list.append(c) }
        cals = KalCals39.normalize(list)
    }

    func applyCalOn() {
        for i in 0..<cals.count {
            if let v = calOn[cals[i].id] { cals[i].on = v }
            // Prompt 35: farge og «skjult fra menyen» lokalt til serveren har bekreftet.
            if let h = hidMenuLocal[cals[i].id] { cals[i].hidMenu = h }
            if let c = colLocal[cals[i].id], c.lowercased() != cals[i].hex.lowercased() { cals[i] = KalTone35.apply(cals[i], hex: c) }
        }
    }

    /* ---------- Avledet ---------- */

    func cal(_ id: String) -> KalCal? {
        // Prompt 39: lagrede kortnøkler («p», «j») og sammenslåtte kalendere viser den nye av de fire.
        let rid: String = KalCals39.resolveId(id, in: cals)
        return cals.first { (c: KalCal) -> Bool in c.id == rid } ?? cals.first
    }

    /// Prompt 35: kalendere som er skjult fra menyen vises heller ikke.
    func isOn(_ id: String) -> Bool { cals.first { (c: KalCal) -> Bool in c.id == id }?.shown ?? true }

    func rebuild(sideEffects: Bool = true) {
        var list: [KalEvent] = []
        // Samme id to ganger (serveren + lokal kø, eller dobbel import) gir dupliserte id-er i ForEach – det kan krasje SwiftUI.
        var seen: Set<String> = []
        for var e in events + pending {
            if hiddenIds.contains(e.id) || seen.contains(e.id) { continue }
            seen.insert(e.id)
            if let r = remOverride[e.id] { e.rem = r < 0 ? nil : r }
            if let c = calOverride[e.id] { e.cal = c }
            e.cal = KalCals39.resolveId(e.cal, in: cals)
            if let s = srcOf[e.id], e.src.isEmpty { e.src = s }
            list.append(e)
        }
        all = list
        var map: [String: [KalEvent]] = [:]
        for e in list where isOn(e.cal) {
            // Maks ett år per hendelse (feil sluttdato fra en kilde skal ikke gi millioner av dager).
            let n: Int = Swift.min(366, Swift.max(1, e.days))
            for i in 0..<n {
                let k: String = i == 0 ? e.day : KalD.addKey(e.day, i)
                var x: KalEvent = e
                if i > 0 { x.cont = true }
                map[k, default: []].append(x)
            }
        }
        for (k, v) in map {
            map[k] = v.sorted { (a: KalEvent, b: KalEvent) -> Bool in
                if a.allDay != b.allDay { return a.allDay }
                return (a.s ?? 0) < (b.s ?? 0)
            }
        }
        byDay = map
        let today: String = KalD.todayKey()
        let last: String = KalD.addKey(today, 30)
        for i in 0..<cals.count {
            let id: String = cals[i].id
            cals[i].count = list.filter { (e: KalEvent) -> Bool in e.cal == id && e.day >= today && e.day <= last }.count
        }
        if !sideEffects { return }
        // Prompt 39: Varsel av for en kalender gir ingen varsler derfra.
        MacNotify.reschedule(notify43 ? KalCals39.notifiable(upcoming(limit: 200), cals) : [])
        MacDock.refresh()
    }

    func on(_ key: String) -> [KalEvent] { byDay[key] ?? [] }

    func upcoming(limit: Int = 50, includeHidden: Bool = false) -> [KalEvent] {
        let tk: String = KalD.todayKey()
        let nm: Int = KalD.minutesNow()
        let last: String = KalD.addKey(tk, 120)
        let list: [KalEvent] = all.filter { (e: KalEvent) -> Bool in
            if !includeHidden && !isOn(e.cal) { return false }
            if e.day > last { return false }
            if e.day > tk { return true }
            if e.day == tk { return e.allDay || e.endMin > nm }
            return false
        }
        let sorted: [KalEvent] = list.sorted { (a: KalEvent, b: KalEvent) -> Bool in
            if a.day != b.day { return a.day < b.day }
            if a.allDay != b.allDay { return a.allDay }
            return (a.s ?? 0) < (b.s ?? 0)
        }
        return Array(sorted.prefix(limit))
    }

    /// Neste (eller pågående) hendelse med klokkeslett – menylinja og «NESTE»-banneret.
    func nextTimed() -> KalEvent? {
        upcoming(limit: 60).first { (e: KalEvent) -> Bool in !e.allDay && !e.cont }
    }

    func event(_ id: String) -> KalEvent? {
        all.first { (x: KalEvent) -> Bool in x.id == id }
    }

    func weather(_ key: String) -> KalWxDay? { showWx ? wx[key] : nil }

    /* ---------- Endringer ---------- */

    func setCal(_ id: String, on: Bool) {
        calOn[id] = on
        UserDefaults.standard.set(calOn, forKey: "mac.calOn")
        if let i = cals.firstIndex(where: { (c: KalCal) -> Bool in c.id == id }) { cals[i].on = on }
        if serverCals {
            Task { _ = try? await KalNet.send("PATCH", "/api/kalender/calendars/" + KalNet.enc(id), json: ["visible": on]) }
        }
        rebuild()
        saveSnapshot()
    }

    func addCalendar(name: String, hex: String) async {
        let n: String = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if n.isEmpty { return }
        if serverCals, (try? await KalNet.send("POST", "/api/kalender/calendars", json: ["name": n, "color": hex])) != nil {
            await load(force: true)
            return
        }
        var c: KalCal = KalCals.make(id: "c" + String(Int(Date().timeIntervalSince1970)), name: n, hex: hex)
        c.local = true
        cals.append(c)
        var extra: [KalCal] = MacStore.loadCals("mac.localCals")
        extra.append(c)
        MacStore.saveCals(extra, "mac.localCals")
        rebuild()
        saveSnapshot()
    }

    /// Ny hendelse (skjemaet, Glimt-feltet, Glimt-panelet, menylinja, .ics-import).
    @discardableResult
    func add(_ p: KalParsed, loc: String = "", note: String = "", toastPrefix: String? = nil) async -> String {
        let tmpId: String = "u" + String(Int(Date().timeIntervalSince1970 * 1000))
        var ev: KalEvent = KalEvent(id: tmpId, title: p.title, cal: p.cal, day: p.day, s: p.s, e: p.e)
        ev.loc = loc
        // Innlimt melding: telefon, avbestilling og hele meldingen i notatet.
        ev.note = note
        ev.rem = p.rem
        ev.src = p.src
        ev.pending = true
        ev.editable = true
        pending.append(ev)
        savePending()
        rebuild()
        if let toastPrefix {
            let when: String = KalD.dl(KalD.date(p.day)) + (p.s == nil ? "" : " " + KalD.hm(p.s ?? 0))
            showToast(toastPrefix + " «" + p.title + "» · " + when, undo: tmpId)
        }
        let realId: String? = await push(ev)
        return realId ?? tmpId
    }

    private func pushBody(_ ev: KalEvent) -> [String: Any] {
        var body: [String: Any] = ["title": ev.title, "allDay": ev.allDay, "date": ev.day, "location": ev.loc]
        body["calendar"] = serverCal(for: ev.cal)
        body["reminder"] = MacStore.serverReminder(ev.rem)
        body["remindMinutes"] = ev.rem ?? 0
        body["origin"] = ev.src.isEmpty ? "Kalender (Mac)" : "Glimt · Kalender (Mac)"
        if let s = ev.s { body["start"] = KalD.hm(s) }
        if let e = ev.e { body["end"] = KalD.hm(Swift.min(e, 1439)) }
        if !ev.note.isEmpty { body["note"] = ev.note } else if !ev.src.isEmpty { body["note"] = "Lagt til av Glimt: «" + ev.src + "»" }
        return body
    }

    private func push(_ ev: KalEvent) async -> String? {
        var body: [String: Any] = pushBody(ev)
        var data: Data? = nil
        do {
            data = try await KalNet.send("POST", "/api/kalender/events", json: body)
        } catch let e as KalNetError {
            if e.status == 400 && (body["calendar"] as? String) != "privat" {
                body["calendar"] = ev.cal == "f" ? "familie" : "privat"
                data = try? await KalNet.send("POST", "/api/kalender/events", json: body)
            } else if e.status > 0 {
                if !noRetry.contains(ev.id) { showToast("Lagret bare på denne Mac-en: " + e.message, undo: "") }
                noRetry.insert(ev.id)
            }
        } catch {
            data = nil
        }
        guard let data else { return nil }
        let obj: [String: Any] = ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any]) ?? [:]
        let ids: Set<String> = Set(cals.map { (c: KalCal) -> String in c.id })
        var made: KalEvent? = nil
        if let o = obj["event"] as? [String: Any] { made = KalParse.event(o, calIds: ids) }
        let newId: String = made?.id ?? (obj["id"] as? String) ?? ""
        if newId.isEmpty { return nil }
        pending.removeAll { (x: KalEvent) -> Bool in x.id == ev.id }
        savePending()
        calOverride[newId] = ev.cal
        UserDefaults.standard.set(calOverride, forKey: "mac.calOf")
        if !ev.src.isEmpty {
            srcOf[newId] = ev.src
            UserDefaults.standard.set(srcOf, forKey: "mac.src")
        }
        remOverride[newId] = ev.rem ?? -1
        UserDefaults.standard.set(remOverride, forKey: "mac.rem")
        if var m = made {
            m.cal = ev.cal
            events.append(m)
        }
        if let t = toast, t.undoId == ev.id { toast = MacToast(id: t.id, text: t.text, undoId: newId) }
        rebuild()
        saveSnapshot()
        return newId
    }

    private func flushPending() async {
        let list: [KalEvent] = pending.filter { (e: KalEvent) -> Bool in !noRetry.contains(e.id) }
        for e in list { _ = await push(e) }
    }

    private func serverCal(for id: String) -> String {
        if serverCals, let c = cals.first(where: { (x: KalCal) -> Bool in x.id == id }), c.writable { return c.id }
        return id == "f" ? "familie" : "privat"
    }

    static func serverReminder(_ r: Int?) -> String {
        guard let r else { return "none" }
        if r >= 1440 { return "day" }
        if r >= 60 { return "1h" }
        return "15m"
    }

    func undo(_ id: String) {
        if id.isEmpty { return }
        // Prompt 39: «Angre» på «Vi ryddet kalenderne: 12 → 4».
        if id == "mig39" {
            Task { await self.undoMigration39() }
            return
        }
        if pending.contains(where: { (x: KalEvent) -> Bool in x.id == id }) {
            pending.removeAll { (x: KalEvent) -> Bool in x.id == id }
            savePending()
            rebuild()
            saveSnapshot()
            return
        }
        events.removeAll { (x: KalEvent) -> Bool in x.id == id }
        rebuild()
        saveSnapshot()
        Task { _ = try? await KalNet.send("DELETE", "/api/kalender/events/" + KalNet.enc(id)) }
    }

    func delete(_ e: KalEvent) {
        if e.pending || e.id.hasPrefix("u") {
            pending.removeAll { (x: KalEvent) -> Bool in x.id == e.id }
            savePending()
        } else if e.editable {
            events.removeAll { (x: KalEvent) -> Bool in x.id == e.id }
            Task {
                do {
                    _ = try await KalNet.send("DELETE", "/api/kalender/events/" + KalNet.enc(e.id))
                } catch let err as KalNetError {
                    self.showToast("Kunne ikke slette: " + err.message, undo: "")
                    await self.load(force: true)
                } catch {}
            }
        } else {
            hiddenIds.insert(e.id)
            UserDefaults.standard.set(Array(hiddenIds), forKey: "mac.del")
        }
        showToast("«" + e.title + "» slettet", undo: "")
        rebuild()
        saveSnapshot()
    }

    func setReminder(_ e: KalEvent, _ r: Int?) {
        remOverride[e.id] = r ?? -1
        UserDefaults.standard.set(remOverride, forKey: "mac.rem")
        rebuild()
        if e.editable && !e.pending {
            let body: [String: Any] = ["reminder": MacStore.serverReminder(r)]
            Task { _ = try? await KalNet.send("PATCH", "/api/kalender/events/" + KalNet.enc(e.id), json: body) }
        }
    }

    func saveNew(_ f: MacNewForm) -> String? {
        let t: String = f.title.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty { return nil }
        let day: String = KalD.key(f.day)
        let s: Int = KalD.minutes(f.start)
        let e: Int = Swift.max(s + 15, KalD.minutes(f.end))
        let p: KalParsed = KalParsed(title: t, cal: f.cal, day: day, s: f.allDay ? nil : s, e: f.allDay ? nil : Swift.min(1439, e),
                                     rem: f.allDay ? nil : f.rem, src: "")
        let loc: String = f.loc.trimmingCharacters(in: .whitespacesAndNewlines)
        Task { await self.add(p, loc: loc, toastPrefix: "La til") }
        return day
    }

    func makeForm(day: String, s: Int?, e: Int?) -> MacNewForm {
        // Prompt 46: dagen kommer ferdig valgt fra vinduet (første synlige dag når i dag ikke vises), neste hele time.
        let base: String = KalD.valid(day) ? day : KalD.todayKey()
        let next: Int = (KalD.minutesNow() / 60 + 1) * 60
        let st: Int = Swift.max(0, Swift.min(23 * 60, s ?? next))
        var en: Int = Swift.min(1439, e ?? st + defDur)
        if en <= st { en = Swift.min(1439, st + defDur) }
        var f: MacNewForm = MacNewForm()
        f.day = KalD.date(base)
        f.start = KalD.at(base, st)
        f.end = KalD.at(base, en)
        f.cal = defCalId46
        f.rem = defRem
        return f
    }

    /* ---------- Toast ---------- */

    func showToast(_ text: String, undo: String) {
        toastSeq += 1
        let id: Int = toastSeq
        withAnimation(.easeOut(duration: 0.2)) { toast = MacToast(id: id, text: text, undoId: undo) }
        Task {
            try? await Task.sleep(nanoseconds: 4_500_000_000)
            if self.toast?.id == id { withAnimation(.easeOut(duration: 0.2)) { self.toast = nil } }
        }
    }

    /* ---------- Buffer ---------- */

    func saveSnapshot() {
        var s: KalSnapshot = KalSnapshot()
        let from: String = KalD.addKey(KalD.todayKey(), -60)
        s.events = all.filter { (e: KalEvent) -> Bool in e.day >= from && !e.pending }
        s.cals = cals
        s.wx = wx.values.sorted { (a: KalWxDay, b: KalWxDay) -> Bool in a.day < b.day }
        s.updated = Date().timeIntervalSince1970
        // Prompt 45: kodingen og skrivingen (ofte flere MB) i bakgrunnen – før låste den hovedtråden to ganger per synk.
        // Prompt 41: widgetene på skrivebordet (App Group når appen er signert med Team ID).
        MacSnap45.save(s, widgets: KalGroup.linked, reload: MacWidgets41.needsPublish(s))
    }

    private func savePending() {
        if let d = try? JSONEncoder().encode(pending) { UserDefaults.standard.set(d, forKey: "mac.pending") }
    }

    private static func loadList(_ key: String) -> [KalEvent] {
        guard let d = UserDefaults.standard.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([KalEvent].self, from: d)) ?? []
    }

    static func loadCals(_ key: String) -> [KalCal] {
        guard let d = UserDefaults.standard.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([KalCal].self, from: d)) ?? []
    }

    static func saveCals(_ list: [KalCal], _ key: String) {
        if let d = try? JSONEncoder().encode(list) { UserDefaults.standard.set(d, forKey: key) }
    }

    static func stripFrist(_ s: String) -> String {
        s.hasPrefix("Frist: ") ? String(s.dropFirst(7)) : s
    }

    /// «Glimt · dagen din» øverst i Liste.
    var daySummary: String {
        let tk: String = KalD.todayKey()
        let nm: Int = KalD.minutesNow()
        let left: [KalEvent] = on(tk).filter { (e: KalEvent) -> Bool in !e.allDay && e.endMin > nm }
        var t: String = "Resten av dagen er fri."
        if let f = left.first {
            t = "Du har " + String(left.count) + " igjen i dag. Neste er " + f.title + " kl. " + KalD.hm(f.startMin) + "."
        }
        if let w = wx[tk] {
            let kind: String = KalWx.text[w.kind] ?? "Skyet"
            t += " " + kind + ", " + String(w.lo) + "–" + String(w.hi) + "°."
        }
        if let f = upcoming(limit: 200).first(where: { (e: KalEvent) -> Bool in e.kind == "frist" }) {
            t += " Frist: " + MacStore.stripFrist(f.title) + " " + KalD.dl(KalD.date(f.day)).lowercased() + "."
        }
        // Prompt 42: trekk denne uka (Abonnementer).
        t += KalAb42.weekLine(upcoming(limit: 300, includeHidden: true), from: tk, to: KalD.addKey(KalD.key(KalWeek35.start(KalD.today())), 6))
        return t
    }
}

/* ---------------- Prompt 35: Kalender for Mac – kalenderstyring og innstillinger (samme som iPhone-appen) ---------------- */
// Farge (12 valg), vis/skjul, «Skjul fra menyen», iCal-abonnement, Home Assistant og fjerning av egne kalendere.
// Valgene synkes til profilen: PATCH /api/kalender/calendars/:id og PUT /api/kalender/calendars/prefs.

extension MacStore {
    func savePrefs(_ body: [String: Any]) {
        Task { await KalCalAPI35.putPrefs(body) }
    }

    /// Valg fra profilen (bare feltene serveren sender).
    func applyServerPrefs(_ p: [String: String]) {
        if let v = p["weekStart"], (v == "mon" || v == "sun"), v != weekStart { weekStart = v }
        if let v = p["openView"], ["mnd", "uke", "3d", "dag", "liste"].contains(v), v != openView { openView = v }
        if let v = p["defaultDuration"], let n = Int(v), [30, 60, 90, 120].contains(n), n != defDur { defDur = n }
        if let v = p["timelineStart"], ["now", "06", "08"].contains(v), v != tlStart { tlStart = v }
        if let v = p["notifyBirthdays"], (v == "true") != nBd { nBd = v == "true" }
        if let v = p["notifyDeadlines"], (v == "true") != nFr { nFr = v == "true" }
        if let v = p["weekNumbers"], (v == "true") != showWeeks { showWeeks = v == "true" }
        if let v = p["weather"], (v == "true") != showWx { showWx = v == "true" }
        if let v = p["defaultReminder"], let m = KalCalAPI35.remFromServer(v), m != defRemRaw { defRemRaw = m }
        // Prompt 46: standardkalenderen (samme som web, Homelab og Glimt).
        if let v = p["defaultCalendar"], !v.isEmpty, v != defCal46 { defCal46 = v }
    }

    func timelineHour(todayIn: Bool) -> Int {
        if tlStart == "06" { return 6 }
        if tlStart == "08" { return 8 }
        return todayIn ? Swift.max(0, KalD.minutesNow() / 60 - 2) : 7
    }

    var hiddenFromMenu: [KalCal] { cals.filter { (c: KalCal) -> Bool in !c.inMenu } }

    func setColor(_ id: String, _ hex: String) {
        guard let i = cals.firstIndex(where: { (c: KalCal) -> Bool in c.id == id }) else { return }
        cals[i] = KalTone35.apply(cals[i], hex: hex)
        colLocal[id] = hex
        UserDefaults.standard.set(colLocal, forKey: "mac.calCol")
        rebuild()
        saveSnapshot()
        if serverCals {
            Task {
                if await KalCalAPI35.patch(id, ["color": hex]) != nil {
                    self.colLocal.removeValue(forKey: id)
                    UserDefaults.standard.set(self.colLocal, forKey: "mac.calCol")
                }
            }
        }
    }

    func setHidMenu(_ id: String, _ hide: Bool) {
        guard let i = cals.firstIndex(where: { (c: KalCal) -> Bool in c.id == id }) else { return }
        cals[i].hidMenu = hide
        hidMenuLocal[id] = hide
        UserDefaults.standard.set(hidMenuLocal, forKey: "mac.hidMenu")
        rebuild()
        saveSnapshot()
        if serverCals {
            Task {
                if let d = await KalCalAPI35.patch(id, ["hidMenu": hide]), KalCalAPI35.echoes(d, "hidMenu") {
                    self.hidMenuLocal.removeValue(forKey: id)
                    UserDefaults.standard.set(self.hidMenuLocal, forKey: "mac.hidMenu")
                }
            }
        }
    }

    func addIcal(url: String, name: String, hex: String) async -> String {
        do {
            let made: KalCal? = try await KalCalAPI35.addIcal(url: url, name: name, color: hex)
            showToast("Abonnerer på «" + (made?.name ?? name) + "»", undo: "")
            await load(force: true)
            return ""
        } catch let e as KalNetError {
            if e.status == 404 { return "Serveren støtter ikke iCal-abonnement ennå. Oppdater Skjoldlab." }
            return e.message
        } catch {
            return error.localizedDescription
        }
    }

    func addHa(_ ids: [String], baseHex: String) async -> String {
        if ids.isEmpty { return "" }
        var colors: [String: String] = [:]
        let start: Int = KalTone35.swatches.firstIndex(of: baseHex) ?? 0
        for (ix, id) in ids.enumerated() {
            colors[id] = KalTone35.swatches[(start + ix * 2) % KalTone35.swatches.count]
        }
        do {
            _ = try await KalCalAPI35.addHa(ids, colors: colors)
            showToast(String(ids.count) + (ids.count == 1 ? " kalender" : " kalendere") + " fra Home Assistant lagt til", undo: "")
            await load(force: true)
            return ""
        } catch let e as KalNetError {
            if e.status == 404 { return "Serveren støtter ikke Home Assistant-kalendere ennå." }
            return e.message
        } catch {
            return error.localizedDescription
        }
    }

    func removeCal(_ c: KalCal) {
        Task {
            if self.serverCals && !c.local {
                do {
                    try await KalCalAPI35.remove(c.id)
                } catch let e as KalNetError {
                    self.showToast("Kunne ikke fjerne: " + e.message, undo: "")
                    return
                } catch {
                    return
                }
            }
            self.cals.removeAll { (x: KalCal) -> Bool in x.id == c.id }
            var extra: [KalCal] = MacStore.loadCals("mac.localCals")
            extra.removeAll { (x: KalCal) -> Bool in x.id == c.id }
            MacStore.saveCals(extra, "mac.localCals")
            self.rebuild()
            self.saveSnapshot()
            self.showToast("«" + c.name + "» fjernet", undo: "")
        }
    }
}

/* ---------------- Prompt 39: Kalender for Mac – fire kalendere: «Vi ryddet kalenderne: 12 → 4» med Angre ---------------- */
// Serveren (SERVER39) rydder én gang og sender migration:{done, from, to, undoUntil}. Toasten vises én gang;
// Angre → POST /api/kalender/calendars/migration/undo (hendelsene ble bare flyttet, ingenting slettet).

extension MacStore {
    func announceMigration39() {
        let m: KalMigration39 = KalCals39.migration
        guard m.done, m.from > m.to else { return }
        let key: String = "mac.mig39toast"
        let mark: String = m.undoUntil.isEmpty ? "done" : m.undoUntil
        if UserDefaults.standard.string(forKey: key) == mark { return }
        UserDefaults.standard.set(mark, forKey: key)
        showToast("Vi ryddet kalenderne: " + String(m.from) + " → " + String(m.to), undo: m.canUndo ? "mig39" : "")
    }

    func undoMigration39() async {
        let err: String = await KalCalAPI39.undoMigration()
        if err.isEmpty {
            showToast("Kalenderne er satt tilbake som før", undo: "")
            await load(force: true)
        } else {
            showToast(err, undo: "")
        }
    }
}
