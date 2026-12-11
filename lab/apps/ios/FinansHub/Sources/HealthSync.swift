import Foundation
import HealthKit
import BackgroundTasks
import UIKit

/* ---------------- Familie: helsesammendrag fra Apple Helse (HealthKit) ---------------- */

/// Leser bare datatypene brukeren har slått på, lager et sammendrag (i dag og siste 7 dager) og sender det til
/// POST /api/family/health omtrent hvert 15. minutt (BGAppRefreshTask) og når appen åpnes.
@MainActor
@Observable
final class HealthSync {
    static let shared = HealthSync()

    /// (nøkkel, navn, ikon). Nøklene er de samme som i shareHealth på serveren.
    nonisolated static let kinds: [(String, String, String)] = [
        ("steps", "Skritt", "figure.walk"),
        ("restingHr", "Hvilepuls", "heart"),
        ("hr", "Puls", "waveform.path.ecg"),
        ("sleep", "Søvn", "bed.double"),
        ("activeKcal", "Aktive kalorier", "flame"),
        // Prompt 57: trening (økter og distanse) og vekt deles hver for seg, av som standard.
        ("workouts", "Trening", "figure.run"),
        ("weight", "Vekt", "scalemass"),
        ("week", "Siste 7 dager", "calendar"),
    ]
    nonisolated static let taskId = "no.kristo.finanshub.health"
    nonisolated static let familyTaskId = "no.kristo.finanshub.family"

    private let hk = HKHealthStore()
    // Prompt 21: valgene lagres per konto (AcctScope). Ingenting deles før brukeren slår det på.
    var share: [String: Bool] = (UserDefaults.standard.dictionary(forKey: AcctScope.key("fh_health_share")) as? [String: Bool]) ?? [:] {
        didSet { UserDefaults.standard.set(share, forKey: AcctScope.key("fh_health_share")) }
    }
    var lastSent: Date? = UserDefaults.standard.object(forKey: AcctScope.key("fh_health_sent")) as? Date
    var lastError: String?
    /// Synken pågår (knappen «Synkroniser nå» på Helse-siden).
    var syncing: Bool = false
    /// Serveren lagret ingenting av det appen sendte til Helse-siden: lesetilgangen er trolig ikke gitt (iOS sier ikke fra).
    var helseNothingStored: Bool = false
    /// Prompt 20: hovedbryteren «Del helsedata». Av = ingen synk, og serverdataene er slettet.
    var master: Bool = (UserDefaults.standard.object(forKey: AcctScope.key("fh_health_master")) as? Bool) ?? false {
        didSet { UserDefaults.standard.set(master, forKey: AcctScope.key("fh_health_master")) }
    }

    /// Kontobytte: les valgene til den nye kontoen. Observatørene stoppes når den nye kontoen ikke deler.
    func reloadForAccount() {
        let ud = UserDefaults.standard
        share = (ud.dictionary(forKey: AcctScope.key("fh_health_share")) as? [String: Bool]) ?? [:]
        lastSent = ud.object(forKey: AcctScope.key("fh_health_sent")) as? Date
        master = (ud.object(forKey: AcctScope.key("fh_health_master")) as? Bool) ?? false
        lastError = nil
        helseNothingStored = false
        if master { HealthObserver20.shared.start() } else { HealthObserver20.shared.stop() }
    }
    /// iOS sier ikke om lesetilgang er gitt, så vi husker bare at dialogen er vist.
    var asked: Bool = UserDefaults.standard.bool(forKey: "fh_health_asked") {
        didSet { UserDefaults.standard.set(asked, forKey: "fh_health_asked") }
    }
    /// Samme standard som serveren (DEF_PREFS i server/familie/positions.js).
    nonisolated static let defaultShare: [String: Bool] = ["steps": true, "restingHr": true, "hr": false, "sleep": true, "activeKcal": true, "workouts": false, "weight": false, "week": true]
    var available: Bool { HKHealthStore.isHealthDataAvailable() }

    var statusText: String {
        if !master { return "Apple Helse er av. Ingenting sendes, og dataene dine er slettet fra serveren." }
        if let e = lastError { return "Kunne ikke sende: \(e)" }
        if !share.values.contains(true) { return "Helsedataene dine vises bare for deg på Helse-siden. Ingenting deles med familien før du slår det på under." }
        guard let d = lastSent else { return "Sammendraget sendes omtrent hvert 15. minutt når iOS tillater det." }
        return "Sist sendt " + JS.fmt(d, Calendar.current.isDateInToday(d) ? "HH:mm" : "dd.MM HH:mm") + ". Sendes omtrent hvert 15. minutt."
    }

    /// Statuslinja på Helse-siden: av, synker, feil, sist synkronisert, eller ingen data funnet i Apple Helse.
    var helseStatus: String {
        if !available { return "Apple Helse finnes ikke på denne enheten." }
        if !master { return "Apple Helse er av. Slå det på, så sendes søvn, skritt, trening og vekt hit." }
        if syncing { return "Synkroniserer …" }
        if let e = lastError { return "Kunne ikke synkronisere: \(e)" }
        guard let d = lastSent else { return "Ikke synkronisert ennå." }
        let when: String = JS.fmt(d, OsloDate.key(d) == OsloDate.today() ? "'i dag kl.' HH:mm" : "dd.MM.yyyy 'kl.' HH:mm")
        if helseNothingStored {
            return "Sist synkronisert \(when), men Apple Helse ga ingen data. Sjekk at Skjoldlab har lesetilgang: \(HealthLinks20.howTo)."
        }
        return "Sist synkronisert \(when)."
    }

    /// shareHealth fra serveren (valgt på en annen enhet).
    func applyServer(_ o: [String: Any]) {
        // Hovedbryteren av: serveren har alt slått av, men de lokale valgene beholdes til den slås på igjen.
        guard master else { return }
        var s = share
        for k in HealthSync.kinds.map(\.0) {
            if let v = JS.bool(o, k) { s[k] = v }
        }
        if s != share { share = s }
    }

    func setShare(_ key: String, _ on: Bool, _ store: Store) {
        share[key] = on
        // Rettet (TestFlight 5.2.2): bryteren viste iOS-dialogen, men med hovedbryteren av stoppet syncNow og ingenting ble sendt.
        // Å slå på deling er et ja til Apple Helse: hovedbryteren slås på (den sender valgene, spør iOS og synker).
        if on && !master {
            setMaster(true, store)
            return
        }
        Haptics.shared.select()
        var body: [String: Any] = [:]
        for k in HealthSync.kinds.map(\.0) { body[k] = share[k] ?? false }
        let api = store.api
        Task {
            _ = try? await api.callAt("/api", "PUT", "/family/me", json: ["shareHealth": body])
            if on { await self.requestAuth() }
            await self.syncNow(api)
        }
        HealthSync.schedule()
    }

    private func readTypes() -> Set<HKObjectType> {
        var out = Set<HKObjectType>()
        let on = share
        let week = on["week"] ?? false
        if on["steps"] == true || week, let t = HKObjectType.quantityType(forIdentifier: .stepCount) { out.insert(t) }
        if on["restingHr"] == true || week, let t = HKObjectType.quantityType(forIdentifier: .restingHeartRate) { out.insert(t) }
        if on["hr"] == true, let t = HKObjectType.quantityType(forIdentifier: .heartRate) { out.insert(t) }
        if on["sleep"] == true || week, let t = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) { out.insert(t) }
        if on["activeKcal"] == true || week, let t = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) { out.insert(t) }
        if on["activeKcal"] == true, let t = HKObjectType.quantityType(forIdentifier: .appleExerciseTime) { out.insert(t) }
        return out
    }

    /// Alle typene appen kan lese (onboarding og «Be om tilgang»): skritt, puls, hvilepuls, søvn, aktive kalorier og treningsminutter,
    /// og for Helse-siden (prompt 57) distanse gått og løpt, treningsøkter og vekt (HelseData.readTypes).
    private func allReadTypes() -> Set<HKObjectType> {
        var out = HelseData.readTypes()
        let ids: [HKQuantityTypeIdentifier] = [.stepCount, .heartRate, .restingHeartRate, .activeEnergyBurned, .appleExerciseTime]
        for id in ids {
            if let t = HKObjectType.quantityType(forIdentifier: id) { out.insert(t) }
        }
        if let t = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) { out.insert(t) }
        return out
    }

    /// «Be om tilgang» og «Send helsedata nå»: med hovedbryteren av slås den på (spør iOS og synker), ellers spør iOS og synk nå.
    /// Før viste «Be om tilgang» dialogen uten å slå på bryteren, og syncNow stoppet uten å si fra.
    func connect(_ store: Store) async {
        guard available else { return }
        if !master {
            setMaster(true, store)
            return
        }
        await requestAll()
        await syncNow(store.api)
    }

    /// Viser iOS-dialogen for alle typene. Etterpå ligger appen under Helse → Profil → Apper.
    func requestAll() async {
        guard available else { return }
        do {
            try await hk.requestAuthorization(toShare: [], read: allReadTypes())
            asked = true
            HealthObserver20.shared.start()
        } catch {
            lastError = error.localizedDescription
        }
    }

    /// Slår på eller av flere nøkler samtidig (én bryter per datatype i «Helse og posisjon»).
    func setShareGroup(_ keys: [String], _ on: Bool, _ store: Store) {
        var s = share
        for k in keys { s[k] = on }
        share = s
        Haptics.shared.select()
        let api = store.api
        let body: [String: Any] = shareBody(master ? s : [:])
        Task {
            _ = try? await api.callAt("/api", "PUT", "/family/me", json: ["shareHealth": body])
            if on && self.master { await self.requestAuth(); await self.syncNow(api) }
        }
    }

    private func shareBody(_ s: [String: Bool]) -> [String: Any] {
        var body: [String: Any] = [:]
        for k in HealthSync.kinds.map(\.0) { body[k] = s[k] ?? false }
        return body
    }

    /// Hovedbryteren. Av: stopp observatørene og slett egne helsedata på serveren.
    func setMaster(_ on: Bool, _ store: Store) {
        master = on
        Haptics.shared.select()
        let api = store.api
        if on {
            if !share.values.contains(true) { share = HealthSync.defaultShare }
            let body: [String: Any] = shareBody(share)
            HealthObserver20.shared.start()
            HealthSync.schedule()
            Task {
                _ = try? await api.callAt("/api", "PUT", "/family/me", json: ["shareHealth": body])
                await self.requestAll()
                await self.syncNow(api)
            }
        } else {
            HealthObserver20.shared.stop()
            Task { await self.deleteServerData(api) }
        }
    }

    /// DELETE /api/family/health/me. Eldre servere (404): slå av all deling og send en tom dag, så serveren nuller feltene.
    func deleteServerData(_ api: API) async {
        guard !api.base.isEmpty else { return }
        let off: [String: Any] = shareBody([:])
        _ = try? await api.callAt("/api", "PUT", "/family/me", json: ["shareHealth": off])
        _ = try? await api.callAt("/api", "DELETE", "/helse", timeout: 20) // prompt 57: Helse-siden
        do {
            _ = try await api.callAt("/api", "DELETE", "/family/health/me", timeout: 20)
            UserDefaults.standard.removeObject(forKey: AcctScope.key("fh_helse_full"))
            lastError = nil
        } catch let e as APIError where e.status == 404 || e.status == 405 {
            _ = try? await api.callAt("/api", "POST", "/family/health", json: ["date": isoDay(Date())], timeout: 20)
        } catch {
            lastError = error.localizedDescription
        }
    }

    /// Fra onboarding: hovedbryteren på, standardvalgene hvis ingenting er valgt, og iOS-dialogen.
    func enableFromOnboarding(_ store: Store) {
        setMaster(true, store)
    }

    /// Fra HKObserverQuery: høyst hvert 10. minutt.
    func syncIfDue(_ api: API) async {
        if let d = lastSent, Date().timeIntervalSince(d) < 600 { return }
        await syncNow(api)
    }

    func requestAuth() async {
        guard available else { return }
        // Prompt 57: med hovedbryteren på leser appen alt til Helse-siden; delingen med familien filtreres på serveren.
        let types = master ? allReadTypes() : readTypes()
        guard !types.isEmpty else { return }
        do {
            try await hk.requestAuthorization(toShare: [], read: types)
            asked = true
        } catch { lastError = error.localizedDescription }
    }

    /* ---------- Sammendrag ---------- */

    private func sum(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, from: Date, to: Date) async -> Double? {
        guard let type = HKQuantityType.quantityType(forIdentifier: id) else { return nil }
        let pred = HKQuery.predicateForSamples(withStart: from, end: to, options: .strictStartDate)
        return await withCheckedContinuation { (c: CheckedContinuation<Double?, Never>) in
            let q = HKStatisticsQuery(quantityType: type, quantitySamplePredicate: pred, options: .cumulativeSum) { _, r, _ in
                c.resume(returning: r?.sumQuantity()?.doubleValue(for: unit))
            }
            hk.execute(q)
        }
    }

    private func latest(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, since: Date) async -> Double? {
        guard let type = HKQuantityType.quantityType(forIdentifier: id) else { return nil }
        let pred = HKQuery.predicateForSamples(withStart: since, end: Date(), options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        return await withCheckedContinuation { (c: CheckedContinuation<Double?, Never>) in
            let q = HKSampleQuery(sampleType: type, predicate: pred, limit: 1, sortDescriptors: [sort]) { _, s, _ in
                c.resume(returning: (s?.first as? HKQuantitySample)?.quantity.doubleValue(for: unit))
            }
            hk.execute(q)
        }
    }

    /// Minutter med søvn natten som endte på `day` (fra kl. 18 dagen før til kl. 12).
    private func sleepMinutes(_ day: Date) async -> Double? {
        guard let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else { return nil }
        let cal = Calendar.current
        let start = cal.date(byAdding: .hour, value: -6, to: cal.startOfDay(for: day)) ?? day
        let end = cal.date(byAdding: .hour, value: 12, to: cal.startOfDay(for: day)) ?? day
        let pred = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
        let asleep: Set<Int> = [HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue, HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                                HKCategoryValueSleepAnalysis.asleepDeep.rawValue, HKCategoryValueSleepAnalysis.asleepREM.rawValue]
        return await withCheckedContinuation { (c: CheckedContinuation<Double?, Never>) in
            let q = HKSampleQuery(sampleType: type, predicate: pred, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, s, _ in
                let list = (s as? [HKCategorySample]) ?? []
                let secs = list.filter { asleep.contains($0.value) }.map { $0.endDate.timeIntervalSince($0.startDate) }.reduce(0, +)
                c.resume(returning: list.isEmpty ? nil : secs / 60)
            }
            hk.execute(q)
        }
    }

    private func summary() async -> [String: Any] {
        let on = share
        let cal = Calendar.current
        let now = Date()
        let today = cal.startOfDay(for: now)
        var body: [String: Any] = ["date": isoDay(now)]
        let count = HKUnit.count()
        let bpm = HKUnit.count().unitDivided(by: .minute())
        if on["steps"] == true, let v = await sum(.stepCount, count, from: today, to: now) { body["steps"] = Int(v) }
        if on["activeKcal"] == true, let v = await sum(.activeEnergyBurned, .kilocalorie(), from: today, to: now) { body["activeKcal"] = Int(v) }
        if on["activeKcal"] == true, let v = await sum(.appleExerciseTime, HKUnit.minute(), from: today, to: now) { body["exerciseMin"] = Int(v) }
        if on["restingHr"] == true, let v = await latest(.restingHeartRate, bpm, since: cal.date(byAdding: .day, value: -2, to: today) ?? today) { body["restingHr"] = Int(v) }
        if on["hr"] == true, let v = await latest(.heartRate, bpm, since: cal.date(byAdding: .hour, value: -3, to: now) ?? now) { body["hr"] = Int(v) }
        if on["sleep"] == true, let v = await sleepMinutes(now) { body["sleepMin"] = Int(v) }
        if on["week"] == true {
            var week: [[String: Any]] = []
            for i in (0..<7).reversed() {
                guard let d = cal.date(byAdding: .day, value: -i, to: today), let e = cal.date(byAdding: .day, value: 1, to: d) else { continue }
                var row: [String: Any] = ["date": isoDay(d)]
                if let v = await sum(.stepCount, count, from: d, to: e) { row["steps"] = Int(v) }
                if let v = await sum(.activeEnergyBurned, .kilocalorie(), from: d, to: e) { row["activeKcal"] = Int(v) }
                if let v = await sleepMinutes(d) { row["sleepMin"] = Int(v) }
                if let v = await latest(.restingHeartRate, bpm, since: d) { row["restingHr"] = Int(v) }
                week.append(row)
            }
            body["week"] = week
        }
        return body
    }

    /// Familie-sammendraget og Helse-siden sendes hver for seg: en feil i det ene stopper ikke det andre, og feilen vises
    /// (før ble feilen fra Helse-siden overskrevet med nil og «Sist sendt» vist selv om ingenting kom fram).
    func syncNow(_ api: API) async {
        guard available, master, !api.base.isEmpty, !syncing else { return }
        syncing = true
        defer { syncing = false }
        var errors: [String] = []
        // Familie-sammendraget bare når noe deles (serveren lagrer bare de delte feltene der).
        if share.values.contains(true) {
            do {
                let body = await summary()
                _ = try await api.callAt("/api", "POST", "/family/health", json: body, timeout: 20)
            } catch {
                errors.append(error.localizedDescription)
            }
        }
        // Prompt 57: Helse-siden (bare for brukeren selv). Eldre servere uten /api/helse (404) hoppes over.
        if let e = await sendHelse(api) { errors.append(e) }
        if errors.isEmpty {
            lastSent = Date()
            UserDefaults.standard.set(lastSent, forKey: AcctScope.key("fh_health_sent"))
        }
        lastError = errors.isEmpty ? nil : errors.joined(separator: " · ")
    }

    /// POST /api/helse: første gang 30 dager (så måneden har data), deretter de siste 3 dagene (hele netter). → feilmelding, eller nil.
    func sendHelse(_ api: API) async -> String? {
        let key: String = AcctScope.key("fh_helse_full")
        let full: Bool = UserDefaults.standard.bool(forKey: key)
        let body: [String: Any] = await HelseData.body(days: full ? 3 : 30, source: "Apple Helse · \(UIDevice.current.model)")
        do {
            let d: Data = try await api.callAt("/api", "POST", "/helse", json: body, timeout: 40)
            // Bare antall rader, aldri tallene. 0 overalt = Apple Helse ga ingenting (lesetilgang avslått eller ingen data).
            let stored: [String: Any] = JS.dict(JS.obj(d), "stored") ?? [:]
            let rows: Int = ["days", "nights", "workouts", "weight"].reduce(0) { $0 + (JS.int(stored, $1) ?? 0) }
            helseNothingStored = rows == 0
            // Full historikk er sendt først når noe faktisk ble lagret (ellers prøves 30 dager igjen når tilgangen er gitt).
            if rows > 0 { UserDefaults.standard.set(true, forKey: key) }
            return nil
        } catch let e as APIError where e.status == 404 || e.status == 405 {
            return nil
        } catch {
            return error.localizedDescription
        }
    }

    /* ---------- Bakgrunn (BGTaskScheduler) ---------- */

    /// Kontoen som er i bruk, lest rett fra nøkkelringen (appen kan vekkes i bakgrunnen uten at skjermen er bygget).
    nonisolated static func backgroundAPI() -> API? {
        guard let raw = Keychain.get("accounts"), let d = raw.data(using: .utf8),
              let list = try? JSONDecoder().decode([LoginAccount].self, from: d), !list.isEmpty else { return nil }
        let active = Keychain.get("active")
        let a = list.first { $0.id == active } ?? list[0]
        // Ekstern adresse først: i bakgrunnen er telefonen ofte ikke på hjemmenettet.
        let base = a.external.isEmpty ? a.server : a.external
        return API(base: base, token: a.token)
    }

    /// Må kalles før appen er ferdig startet (App.init).
    nonisolated static func registerBackground() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskId, using: nil) { task in
            HealthSync.schedule()
            let work = Task { @MainActor in
                if let api = HealthSync.backgroundAPI() { await HealthSync.shared.syncNow(api) }
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
        BGTaskScheduler.shared.register(forTaskWithIdentifier: familyTaskId, using: nil) { task in
            HealthSync.schedule()
            let work = Task { @MainActor in
                if let api = HealthSync.backgroundAPI() { await FamilyModel.shared.pollEvents(api) }
                // Prompt 51 (IOSPLAT51): offline-køen sendes også i bakgrunnen (Plat51Shared.swift).
                if Offline51.count > 0 { _ = await Offline51.flush() }
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    nonisolated static func schedule() {
        for id in [taskId, familyTaskId] {
            let r = BGAppRefreshTaskRequest(identifier: id)
            r.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
            try? BGTaskScheduler.shared.submit(r)
        }
    }
}
