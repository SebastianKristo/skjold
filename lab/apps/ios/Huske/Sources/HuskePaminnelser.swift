import Foundation
import EventKit
import Observation

/* ---------------- Synk med Påminnelser (EventKit) ---------------- */
// Toveis synk mellom Huske og Apple Påminnelser, på enheten. Samme kode på iPhone, iPad og Mac.
// Hver liste i Påminnelser kan kobles til én liste i Huske. Det som synkes: tittel, notat, forfall med klokkeslett,
// ferdig, prioritet og lenke (URL). Flagg finnes ikke i EventKit, så det blir bare i Huske (det samme gjelder etiketter,
// deloppgaver, gjentakelse og stedsvarsler).
//
// Koblingene lagres to steder:
//  - lokalt (fil i Application Support): calendarItemIdentifier → oppgave, og feltene slik de var sist (for å se hvem som endret)
//  - på serveren (/api/huske/eksterne, kilde «apple-paminnelser»): calendarItemExternalIdentifier → oppgave. Den er lik på
//    alle enhetene med samme iCloud-konto, så en ny iPad lager ikke duplikater av det iPhonen allerede har koblet.
// Konflikt (begge sider endret siden sist): den nyeste endringen vinner.

struct HuskePaminnelseFelt: Codable, Equatable {
    var tittel: String
    var notat: String
    var dato: String?   // YYYY-MM-DD
    var tid: String?    // HH:MM
    var ferdig: Bool
    var prio: Int       // 0–3 som i Huske
}

@MainActor
@Observable
final class HuskePaminnelser {
    static let delt = HuskePaminnelser()
    static let kilde = "apple-paminnelser"

    private let lager = EKEventStore()
    private static let tidssone = TimeZone(identifier: "Europe/Oslo") ?? .current

    /// Påminnelser-listene på enheten (id og navn).
    struct Kalender: Identifiable, Hashable { let id: String; let navn: String }

    private(set) var kalendere: [Kalender] = []
    private(set) var synker = false
    private(set) var sistSynket: Date?
    private(set) var feil: String?

    var på: Bool {
        didSet {
            UserDefaults.standard.set(på, forKey: "huske.paminnelser.på")
            if på { Task { await slåPå() } }
        }
    }
    /// Påminnelser-liste (calendarIdentifier) → Huske-liste (id).
    var koblinger: [String: String] {
        didSet { if let d = try? JSONEncoder().encode(koblinger) { UserDefaults.standard.set(d, forKey: "huske.paminnelser.koblinger") } }
    }

    private struct Tilstand: Codable {
        var taskId: Int
        var ekstern: String
        var kalender: String
        var felt: HuskePaminnelseFelt
    }
    private struct Lagret: Codable {
        var konto: String
        var rader: [String: Tilstand] // calendarItemIdentifier → tilstand
    }
    private var lagret = Lagret(konto: "", rader: [:])
    private var planlagt: Task<Void, Never>?
    private var stilleTil = Date.distantPast // våre egne endringer i Påminnelser skal ikke starte en ny synk
    private var igjen = false

    private init() {
        på = UserDefaults.standard.bool(forKey: "huske.paminnelser.på")
        if let d = UserDefaults.standard.data(forKey: "huske.paminnelser.koblinger"),
           let k = try? JSONDecoder().decode([String: String].self, from: d) { koblinger = k } else { koblinger = [:] }
        if let d = try? Data(contentsOf: Self.fil), let l = try? JSONDecoder().decode(Lagret.self, from: d) { lagret = l }
        NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: lager, queue: .main) { _ in
            Task { @MainActor in HuskePaminnelser.delt.påminnelserEndret() }
        }
    }

    private static var fil: URL {
        let mappe = (try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true))
            ?? FileManager.default.temporaryDirectory
        return mappe.appendingPathComponent("huske-paminnelser.json")
    }
    private func lagre() { if let d = try? JSONEncoder().encode(lagret) { try? d.write(to: Self.fil, options: .atomic) } }

    /* --- Tilgang --- */

    var harTilgang: Bool {
        EKEventStore.authorizationStatus(for: .reminder) == .fullAccess
    }
    var nektet: Bool {
        let s = EKEventStore.authorizationStatus(for: .reminder)
        return s == .denied || s == .restricted
    }

    func beOmTilgang() async -> Bool {
        if harTilgang { return true }
        // iOS 17 og macOS 14 er laveste versjon, så full tilgang er alltid det som spørres om.
        do { return try await lager.requestFullAccessToReminders() } catch { return false }
    }

    private func slåPå() async {
        guard await beOmTilgang() else {
            feil = "Huske har ikke tilgang til Påminnelser. Slå det på i Innstillinger på enheten."
            return
        }
        lager.reset()
        lesKalendere()
        if koblinger.isEmpty { foreslåKoblinger() }
        await synk()
    }

    func lesKalendere() {
        guard harTilgang else { kalendere = []; return }
        kalendere = lager.calendars(for: .reminder)
            .map { Kalender(id: $0.calendarIdentifier, navn: $0.title) }
            .sorted { $0.navn.localizedCaseInsensitiveCompare($1.navn) == .orderedAscending }
        // Lister som er slettet i Påminnelser, kobles fra.
        let finnes = Set(kalendere.map(\.id))
        for k in koblinger.keys where !finnes.contains(k) { koblinger[k] = nil }
    }

    /// Standard: lister med samme navn kobles, og standardlista i Påminnelser kobles til standardlista i Huske.
    func foreslåKoblinger() {
        guard let o = HuskeStore.delt.oversikt else { return }
        var k: [String: String] = [:]
        for kal in kalendere {
            if let l = o.lists.first(where: { $0.name.compare(kal.navn, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame }) { k[kal.id] = l.id }
        }
        if let std = lager.defaultCalendarForNewReminders(), k[std.calendarIdentifier] == nil,
           let l = o.defaultList ?? o.lists.first(where: { $0.mine })?.id, !k.values.contains(l) {
            k[std.calendarIdentifier] = l
        }
        koblinger = k
    }

    /* --- Når synken skal gå --- */

    /// Noe er endret i Påminnelser (her eller på en annen enhet via iCloud).
    func påminnelserEndret() {
        guard på, Date() > stilleTil else { return }
        planlegg(etter: 2)
    }
    /// Noe er endret i Huske (sanntid fra serveren).
    func huskeEndret() {
        guard på else { return }
        planlegg(etter: 3)
    }
    func planlegg(etter sekunder: Double = 1) {
        guard på else { return }
        planlagt?.cancel()
        planlagt = Task {
            try? await Task.sleep(nanoseconds: UInt64(sekunder * 1_000_000_000))
            if Task.isCancelled { return }
            await synk()
        }
    }

    /// Kobler fra alt: koblingene på enheten og på serveren. Påminnelsene og oppgavene blir stående.
    func glemAlt() async {
        let eksterne = lagret.rader.values.map(\.ekstern)
        if !eksterne.isEmpty {
            _ = try? await HuskeStore.delt.api.rå("POST", "/api/huske/eksterne/fjern", kropp: ["kilde": Self.kilde, "eksternIds": eksterne])
        }
        lagret.rader = [:]
        lagre()
        koblinger = [:]
        sistSynket = nil
        feil = nil
    }

    /* --- Selve synken --- */

    func synk(api: HuskeAPI? = nil) async {
        guard på, harTilgang else { return }
        if synker { igjen = true; return }
        let store = HuskeStore.delt
        // Uten oversikten vet vi ikke hvilken bruker som er innlogget. Da venter synken til neste gang.
        guard store.innlogget, let meg = store.oversikt?.me?.id else { return }
        let api = api ?? store.api
        synker = true
        defer {
            synker = false
            if igjen { igjen = false; planlegg(etter: 1) }
        }
        // En annen konto eller server: start på nytt, ellers peker koblingene på feil oppgaver.
        let konto = HuskeAPI.rydd(store.adresse) + "|" + meg
        if lagret.konto != konto {
            if !lagret.konto.isEmpty { lagret.rader = [:] }
            lagret.konto = konto
        }
        lager.refreshSourcesIfNecessary()
        lesKalendere()
        do {
            try await kjør(api)
            sistSynket = Date()
            feil = nil
        } catch let f as HuskeFeil {
            feil = f.status == 404 ? "Serveren støtter ikke synk med Påminnelser ennå. Oppdater Skjold Huske." : f.melding
        } catch {
            feil = error.localizedDescription
        }
        lagre()
    }

    private func json(_ d: Data) -> [String: Any] { ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? [:] }

    private func kjør(_ api: HuskeAPI) async throws {
        // Koblingene på serveren: hvilke påminnelser andre enheter allerede har koblet, og hvilke oppgaver som er slettet.
        var server: [String: (taskId: Int, slettet: Bool)] = [:]
        for x in (json(try await api.rå("GET", "/api/huske/eksterne?kilde=" + Self.kilde))["items"] as? [[String: Any]]) ?? [] {
            if let e = x["eksternId"] as? String, let t = (x["taskId"] as? NSNumber)?.intValue {
                server[e] = (t, (x["slettet"] as? Bool) ?? false)
            }
        }
        var nyeKoblinger: [[String: Any]] = []
        var fjernes: [String] = []
        var endretILager = false

        for (kalId, listeId) in koblinger {
            guard let kal = lager.calendar(withIdentifier: kalId) else { continue }
            let påminnelser = await hentPåminnelser(kal)
            let enc = listeId.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? listeId
            let svar = json(try await api.rå("GET", "/api/tasks?list=" + enc))
            // Huske-lista er slettet, eller brukeren er ikke lenger med i den: koble fra (ingenting slettes).
            let lister = (svar["lists"] as? [[String: Any]]) ?? []
            if !lister.contains(where: { ($0["id"] as? String) == listeId }) {
                koblinger[kalId] = nil
                continue
            }
            var oppgaver: [Int: [String: Any]] = [:]
            var rekkefolge: [Int] = []
            for t in (svar["items"] as? [[String: Any]]) ?? [] {
                if let id = (t["id"] as? NSNumber)?.intValue { oppgaver[id] = t; rekkefolge.append(id) }
            }
            var koblet = Set(server.values.map(\.taskId))
            koblet.formUnion(lagret.rader.values.map(\.taskId))
            var sett = Set<String>()

            // 1) Påminnelsene: nye, endrede og slettede i Huske.
            for r in påminnelser {
                let lokal = r.calendarItemIdentifier
                let ekstern = r.calendarItemExternalIdentifier ?? lokal
                sett.insert(lokal)
                let fraR = felt(r)
                var funnet = lagret.rader[lokal]
                if funnet == nil, let s = server[ekstern] {
                    funnet = Tilstand(taskId: s.taskId, ekstern: ekstern, kalender: kalId, felt: fraR)
                    lagret.rader[lokal] = funnet
                }
                guard var st = funnet else {
                    // Ny påminnelse: lag oppgaven i Huske (ferdige gamle påminnelser tas ikke med).
                    if fraR.ferdig { continue }
                    // Finnes en lik oppgave allerede (laget fra en annen enhet før iCloud ga påminnelsen sin faste id)? Koble til den.
                    let lokaleTask = Set(lagret.rader.values.map(\.taskId))
                    if let lik = rekkefolge.first(where: { id in
                        guard !lokaleTask.contains(id), let t = oppgaver[id] else { return false }
                        return felt(t) == fraR
                    }) {
                        lagret.rader[lokal] = Tilstand(taskId: lik, ekstern: ekstern, kalender: kalId, felt: fraR)
                        nyeKoblinger.append(["eksternId": ekstern, "taskId": lik])
                        koblet.insert(lik)
                        continue
                    }
                    var b = tilHuske(fraR)
                    b["list"] = listeId
                    let ny = json(try await api.rå("POST", "/api/tasks", kropp: b))
                    guard let item = ny["item"] as? [String: Any], let id = (item["id"] as? NSNumber)?.intValue else { continue }
                    lagret.rader[lokal] = Tilstand(taskId: id, ekstern: ekstern, kalender: kalId, felt: fraR)
                    nyeKoblinger.append(["eksternId": ekstern, "taskId": id])
                    koblet.insert(id)
                    continue
                }
                // calendarItemExternalIdentifier kommer først når iCloud har lagret påminnelsen: oppdater koblingen på serveren.
                if st.ekstern != ekstern {
                    fjernes.append(st.ekstern)
                    st.ekstern = ekstern
                    nyeKoblinger.append(["eksternId": ekstern, "taskId": st.taskId])
                }
                if server[ekstern]?.slettet == true {
                    // Oppgaven er slettet i Huske: slett påminnelsen også.
                    stilleTil = Date().addingTimeInterval(2)
                    try? lager.remove(r, commit: false)
                    endretILager = true
                    lagret.rader[lokal] = nil
                    fjernes.append(ekstern)
                    continue
                }
                if server[ekstern] == nil { nyeKoblinger.append(["eksternId": ekstern, "taskId": st.taskId]) }
                guard let t = oppgaver[st.taskId] else {
                    // Oppgaven er arkivert eller flyttet til en annen liste: la påminnelsen være.
                    lagret.rader[lokal] = st
                    continue
                }
                let fraH = felt(t)
                let rEndret = fraR != st.felt, hEndret = fraH != st.felt
                if fraR == fraH {
                    st.felt = fraR
                } else if rEndret && !hEndret {
                    _ = try await api.rå("PATCH", "/api/tasks/\(st.taskId)", kropp: tilHuske(fraR, forrige: st.felt))
                    st.felt = fraR
                } else if hEndret && !rEndret {
                    skriv(fraH, til: r, url: lenke(i: fraH.notat))
                    endretILager = true
                    st.felt = fraH
                } else {
                    // Begge er endret: den nyeste vinner.
                    let rTid = r.lastModifiedDate ?? .distantPast
                    let hTid = Date(timeIntervalSince1970: ((t["updatedAt"] as? NSNumber)?.doubleValue ?? 0) / 1000)
                    if rTid > hTid {
                        _ = try await api.rå("PATCH", "/api/tasks/\(st.taskId)", kropp: tilHuske(fraR, forrige: fraH))
                        st.felt = fraR
                    } else {
                        skriv(fraH, til: r, url: lenke(i: fraH.notat))
                        endretILager = true
                        st.felt = fraH
                    }
                }
                st.kalender = kalId
                lagret.rader[lokal] = st
            }

            // 2) Påminnelser som er slettet i Påminnelser: slett oppgaven i Huske.
            for (lokal, st) in lagret.rader where st.kalender == kalId && !sett.contains(lokal) {
                if lager.calendarItem(withIdentifier: lokal) != nil { continue } // flyttet til en annen liste
                if oppgaver[st.taskId] != nil {
                    _ = try? await api.rå("DELETE", "/api/tasks/\(st.taskId)")
                }
                lagret.rader[lokal] = nil
                fjernes.append(st.ekstern)
            }

            // 3) Oppgaver i Huske som ikke er koblet: lag påminnelser.
            for id in rekkefolge where !koblet.contains(id) {
                guard let t = oppgaver[id] else { continue }
                let f = felt(t)
                if f.ferdig { continue }
                let r = EKReminder(eventStore: lager)
                r.calendar = kal
                skriv(f, til: r, url: lenke(i: f.notat))
                stilleTil = Date().addingTimeInterval(2)
                do { try lager.save(r, commit: false) } catch { continue }
                endretILager = true
                let lokal = r.calendarItemIdentifier
                let ekstern = r.calendarItemExternalIdentifier ?? lokal
                lagret.rader[lokal] = Tilstand(taskId: id, ekstern: ekstern, kalender: kalId, felt: f)
                nyeKoblinger.append(["eksternId": ekstern, "taskId": id])
                koblet.insert(id)
            }
        }

        if endretILager {
            stilleTil = Date().addingTimeInterval(2)
            try lager.commit()
        }
        if !fjernes.isEmpty {
            _ = try? await api.rå("POST", "/api/huske/eksterne/fjern", kropp: ["kilde": Self.kilde, "eksternIds": Array(Set(fjernes)).prefix(2000).map { $0 }])
        }
        if !nyeKoblinger.isEmpty {
            _ = try await api.rå("PUT", "/api/huske/eksterne", kropp: ["kilde": Self.kilde, "items": Array(nyeKoblinger.prefix(2000))])
        }
        if endretILager || !nyeKoblinger.isEmpty { HuskeStore.delt.planleggOppfrisking() }
    }

    private struct Svar: @unchecked Sendable { let påminnelser: [EKReminder] }

    private func hentPåminnelser(_ kal: EKCalendar) async -> [EKReminder] {
        let p = lager.predicateForReminders(in: [kal])
        let svar: Svar = await withCheckedContinuation { fortsett in
            lager.fetchReminders(matching: p) { r in fortsett.resume(returning: Svar(påminnelser: r ?? [])) }
        }
        return svar.påminnelser
    }

    /* --- Feltene --- */

    /// Huske-prioritet (0–3) ↔ EventKit (0 = ingen, 1 = høy, 5 = middels, 9 = lav).
    static func tilEK(_ p: Int) -> Int { [0, 9, 5, 1][max(0, min(3, p))] }
    static func fraEK(_ p: Int) -> Int {
        switch p {
        case 1...4: return 3
        case 5: return 2
        case 6...9: return 1
        default: return 0
        }
    }

    private func felt(_ r: EKReminder) -> HuskePaminnelseFelt {
        var notat = (r.notes ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if let u = r.url?.absoluteString, !u.isEmpty, !notat.contains(u) { notat = notat.isEmpty ? u : notat + "\n" + u }
        var dato: String?, tid: String?
        if let c = r.dueDateComponents, let y = c.year, let m = c.month, let d = c.day {
            dato = String(format: "%04d-%02d-%02d", y, m, d)
            if let h = c.hour, let min = c.minute {
                // Klokkeslett i en annen tidssone regnes om til norsk tid, som Huske bruker.
                if let tz = c.timeZone, tz != Self.tidssone, let dt = Calendar.current.date(from: c) {
                    var cal = Calendar(identifier: .gregorian)
                    cal.timeZone = Self.tidssone
                    let o = cal.dateComponents([.year, .month, .day, .hour, .minute], from: dt)
                    dato = String(format: "%04d-%02d-%02d", o.year ?? y, o.month ?? m, o.day ?? d)
                    tid = String(format: "%02d:%02d", o.hour ?? h, o.minute ?? min)
                } else {
                    tid = String(format: "%02d:%02d", h, min)
                }
            }
        }
        return HuskePaminnelseFelt(tittel: rensTittel(r.title ?? ""), notat: String(notat.prefix(2000)), dato: dato, tid: dato == nil ? nil : tid,
                                   ferdig: r.isCompleted, prio: Self.fraEK(r.priority))
    }

    private func felt(_ t: [String: Any]) -> HuskePaminnelseFelt {
        let dato = t["due"] as? String
        return HuskePaminnelseFelt(tittel: rensTittel((t["title"] as? String) ?? ""), notat: ((t["note"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines),
                                   dato: dato, tid: dato == nil ? nil : (t["time"] as? String), ferdig: (t["done"] as? Bool) ?? false,
                                   prio: (t["prio"] as? NSNumber)?.intValue ?? 0)
    }

    private func rensTittel(_ s: String) -> String {
        let t = s.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? "(uten tittel)" : String(t.prefix(200))
    }

    /// Feltene som sendes til Huske. Med `forrige` sendes bare det som er endret (så flagg, etiketter og resten står i fred).
    private func tilHuske(_ f: HuskePaminnelseFelt, forrige: HuskePaminnelseFelt? = nil) -> [String: Any] {
        var b: [String: Any] = [:]
        if forrige?.tittel != f.tittel { b["title"] = f.tittel }
        if forrige?.notat != f.notat { b["note"] = f.notat }
        if forrige?.dato != f.dato || forrige?.tid != f.tid {
            b["due"] = f.dato ?? NSNull()
            b["time"] = f.tid ?? NSNull()
        }
        if forrige?.ferdig != f.ferdig { b["done"] = f.ferdig }
        if forrige?.prio != f.prio { b["prio"] = f.prio }
        return b
    }

    private func lenke(i notat: String) -> URL? {
        guard let d = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return nil }
        let m = d.firstMatch(in: notat, range: NSRange(notat.startIndex..., in: notat))
        guard let u = m?.url, let s = u.scheme?.lowercased(), s == "http" || s == "https" else { return nil }
        return u
    }

    private func skriv(_ f: HuskePaminnelseFelt, til r: EKReminder, url: URL?) {
        r.title = f.tittel
        // Lenken står i notatet i Huske. I Påminnelser står notatet som det er, og den første lenken også i URL-feltet.
        r.notes = f.notat.isEmpty ? nil : f.notat
        r.url = url
        if let dato = f.dato {
            let deler = dato.split(separator: "-").compactMap { Int($0) }
            var c = DateComponents()
            c.calendar = Calendar(identifier: .gregorian)
            if deler.count == 3 { c.year = deler[0]; c.month = deler[1]; c.day = deler[2] }
            if let tid = f.tid {
                let t = tid.split(separator: ":").compactMap { Int($0) }
                if t.count >= 2 { c.hour = t[0]; c.minute = t[1]; c.timeZone = Self.tidssone }
            }
            r.dueDateComponents = c
        } else {
            r.dueDateComponents = nil
        }
        r.isCompleted = f.ferdig
        r.priority = Self.tilEK(f.prio)
    }
}
