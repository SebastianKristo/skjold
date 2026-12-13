#if os(macOS)
import SwiftUI

// Server › Planlagte oppgaver (`ScheduledTasksPage`) og Server › Avansert (`AdvancedPage`) fra
// web/src/pages/settings/ServerPages.tsx.

// MARK: - API

/// `GET /api/admin/maintenance`: oppgavene, sikkerhetskopiene og om vinduet er åpent.
struct MSAMaintenance: Decodable, Sendable {
    struct TaskInfo: Decodable, Sendable {
        var id: String?
        var lastRunAt: String?
        var lastStatus: String?
        var lastError: String?
        var durationMs: Double?
        var running: Bool?
        var nextWindow: String?
    }
    struct Backup: Decodable, Sendable {
        var name: String?
        var size: Double?
        var createdAt: String?
    }
    var tasks: [TaskInfo]?
    var backups: [Backup]?
    var windowOpen: Bool?
}

/// `GET /api/auth/skjold/config`
struct MSASkjoldConfig: Decodable, Sendable {
    var redirectUri: String?
    var redirectUriAllowed: Bool?
    var defaultIssuer: String?
    var enabled: Bool?
    var label: String?
}

/// `POST /api/auth/skjold/test`
struct MSASkjoldTest: Decodable, Sendable {
    var ok: Bool?
    var issuer: String?
}

extension APIClient {
    func msaMaintenance() async throws -> MSAMaintenance {
        try await get("/api/admin/maintenance")
    }

    func msaRunMaintenance(_ task: String) async throws {
        try await perform("POST", "/api/admin/maintenance/\(APIClient.pathComponent(task))/run")
    }

    func msaSkjoldConfig() async throws -> MSASkjoldConfig {
        try await get("/api/auth/skjold/config")
    }

    func msaSkjoldTest() async throws -> MSASkjoldTest {
        try await send("POST", "/api/auth/skjold/test")
    }
}

// MARK: - Planlagte oppgaver

struct MSATasksPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @AppStorage("skjold.settings.advanced.oppgaver") private var advanced = false
    @State private var form: MSASettingsForm?
    @State private var sys: MSASystem?
    @State private var maintenance: MSAMaintenance?
    @State private var maintenanceFailed = false

    var body: some View {
        MacSettingsPageLayout(page: .oppgaver) {
            MSAAdvancedToggle(isOn: $advanced)
        } content: {
            MSAFormBody(form: form) { form in
                sections(form)
            }
        }
        .task {
            let f = MSASettingsForm(model: model, router: router)
            form = f
            let api = model.api
            async let system = try? api.msaSystem()
            await f.load()
            sys = await system
        }
        .task {
            // Status for oppgavene hvert fjerde sekund (usePoll på web)
            while !Task.isCancelled {
                await loadMaintenance()
                try? await Task.sleep(for: .seconds(4))
            }
        }
    }

    private func loadMaintenance() async {
        do {
            maintenance = try await model.api.msaMaintenance()
            maintenanceFailed = false
        } catch is CancellationError {
        } catch {
            maintenanceFailed = true
        }
    }

    private var windowAside: String? {
        guard let m = maintenance else { return nil }
        if m.windowOpen == true { return "Åpent nå" }
        if let next = m.tasks?.first?.nextWindow { return "Neste: \(MSAFormat.dateTime(next))" }
        return nil
    }

    private var backupHelp: String {
        let backups = maintenance?.backups ?? []
        guard let newest = backups.first else { return "Ingen kopier ennå." }
        return "\(backups.count) kopier · nyeste \(MSAFormat.dateTime(newest.createdAt)) (\(MSAFormat.bytes(newest.size)))"
    }

    @ViewBuilder
    private func sections(_ form: MSASettingsForm) -> some View {
        let jf = msaUsesJellyfin(form, sys)
        let hours = (0..<24).map { h -> (value: Int, label: String) in (value: h, label: MSAFormat.hour(h)) }
        MacSettingsGroup(title: "Vedlikeholdsvindu", aside: windowAside) {
            MacSettingsRow(title: "Fra", detail: jf ? "Jellyfins egne oppgaver legges også i dette vinduet." : "Når oppgavene kan begynne.") {
                WebSelect(label: "Fra", value: form.number("maintenanceStartHour"), options: hours)
            }
            MacSettingsRow(title: "Til", detail: "Pågående oppgaver stopper her og fortsetter neste natt.") {
                WebSelect(label: "Til", value: form.number("maintenanceEndHour"), options: hours)
            }
        }
        MacSettingsGroup(title: "Sikkerhetskopi") {
            taskRow(form, "backup", "backupEnabled", "Sikkerhetskopier databasen", "Kopi av Skjold-databasen.", "hver 3. dag")
            if advanced {
                MSARow("Mappe for sikkerhetskopier", help: backupHelp, stack: true) {
                    MSAField(label: "Mappe for sikkerhetskopier", text: form.text("backupDir"), mono: true, width: nil)
                }
                MacSettingsRow(title: "Antall kopier som beholdes", detail: "Eldre kopier slettes.") {
                    WebSelect(label: "Antall kopier som beholdes", value: form.number("backupKeep", 7),
                              options: MSAFormat.values([1, 2, 3, 5, 7, 10, 14, 30]))
                }
            }
        }
        MacSettingsGroup(title: "Opprydding") {
            taskRow(form, "optimize", "optimizeDbWeekly", "Optimaliser databasen", "Raskere søk og mindre fil.", "hver uke")
            taskRow(form, "cleanCache", "cleanCacheWeekly", "Fjern gammel buffer", "Midlertidige filer, gamle bilder og gamle logger.", "hver uke")
            if advanced {
                MacSettingsRow(title: "Slett bilder eldre enn",
                               detail: "Bilder i bufferen som ikke er brukt på så lenge (lastes ned igjen ved behov).") {
                    WebSelect(label: "Slett bilder eldre enn", value: form.number("imageCacheMaxAgeDays", 30),
                              options: MSAFormat.values([7, 14, 30, 60, 90, 180, 365], suffix: " dager"))
                }
            }
        }
        MacSettingsGroup(title: "Metadata og analyse") {
            taskRow(form, "refreshMetadata", "refreshMetadataEnabled", "Oppdater metadata",
                    jf ? "Starter «Oppdater bibliotek» i Jellyfin." : "Henter ny informasjon for elementer som ikke er oppdatert på tre dager.",
                    "hver 3. dag")
            taskRow(form, "analyze", "analyzeMediaEnabled", "Analyser media",
                    jf ? "Forhåndsvisninger, markører og nøkkelbilder i Jellyfin." : "Finner markører og lager forhåndsvisninger etter valgene under Biblioteker.",
                    "hver natt")
        }
        if maintenanceFailed {
            MacSettingsEmpty(title: "Kunne ikke hente status for oppgavene")
        }
    }

    /// En oppgave: hva den gjør og hvor ofte, sist kjørt (eller «Kjører»), «Kjør nå» og bryteren.
    private func taskRow(_ form: MSASettingsForm, _ id: String, _ key: String, _ label: String, _ help: String, _ every: String) -> some View {
        let task = maintenance?.tasks?.first { $0.id == id }
        return MSARow(label: {
            Text(label)
        }, help: {
            (Text(help) + Text(" · \(every)").foregroundStyle(WebUI.text3))
                .fixedSize(horizontal: false, vertical: true)
            if let task {
                taskStatus(task)
            }
        }, control: {
            Button("Kjør nå") { Task { await run(id) } }
                .buttonStyle(.webSmallGhost)
                .disabled(task?.running == true)
            WebSwitch(isOn: form.toggle(key), label: label)
        })
    }

    @ViewBuilder
    private func taskStatus(_ task: MSAMaintenance.TaskInfo) -> some View {
        HStack(spacing: 6) {
            if task.running == true {
                MacAPill(text: "Kjører", tone: .gold)
            } else if let last = task.lastRunAt {
                let failed = task.lastStatus == "failed"
                MacDot(tone: failed ? .red : .green)
                Text("\(failed ? "Feilet" : "Sist kjørt") \(MSAFormat.dateTime(last))\(task.durationMs.map { " · \(MSAFormat.duration($0 / 1000))" } ?? "")")
                if let error = task.lastError, !error.isEmpty {
                    Text("· \(error)").foregroundStyle(WebUI.danger).lineLimit(2)
                }
            } else {
                Text("Ikke kjørt ennå")
            }
        }
        .font(.web(WebUI.fsSmall))
        .foregroundStyle(WebUI.text3)
        .padding(.top, 2)
    }

    private func run(_ id: String) async {
        do {
            try await model.api.msaRunMaintenance(id)
            router.show("Oppgaven er startet", tone: .success)
            router.activityPoke += 1
            await loadMaintenance()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Avansert

struct MSAAdvancedPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var form: MSASettingsForm?
    @State private var config: MSASkjoldConfig?
    @State private var testing = false

    var body: some View {
        MacSettingsPageLayout(page: .avansert) {
            MSAFormBody(form: form) { form in
                sections(form)
            }
        }
        .task {
            let f = MSASettingsForm(model: model, router: router)
            f.onSaved = { keys in
                // Endret «Logg inn med Skjold»: hent oppsettet og serverinfoen (knappen på innloggingen) på nytt.
                if keys.contains(where: { $0.hasPrefix("skjoldId") }) {
                    await loadConfig()
                    await model.refreshSession(routeMaxAge: 3600)
                }
            }
            form = f
            await f.load()
            await loadConfig()
        }
    }

    private func loadConfig() async {
        if let c = try? await model.api.msaSkjoldConfig() { config = c }
    }

    private var redirectUri: String {
        config?.redirectUri ?? model.api.url("/api/auth/skjold/callback")?.absoluteString ?? "/api/auth/skjold/callback"
    }

    @ViewBuilder
    private func sections(_ form: MSASettingsForm) -> some View {
        let skDirty = form.dirtyKeys.contains { $0.hasPrefix("skjoldId") }
        let enabled = config?.enabled == true
        MacSettingsGroup(title: "Database", description: "Hurtigbuffer for Skjold-databasen.") {
            MacSettingsRow(title: "Databasebuffer", detail: "Minne databasen kan bruke som hurtigbuffer. Mer hjelper på store biblioteker.") {
                WebSelect(label: "Databasebuffer", value: form.number("dbCacheSizeMB", 64),
                          options: MSAFormat.values([8, 16, 32, 64, 128, 256, 512], suffix: " MB"))
            }
        }
        MSADisclosure(title: "Logg inn med Skjold – manuelt oppsett",
                      description: "Fylles ut automatisk av Skjold Cloud. Bruk dette bare med en egen OIDC-klient.") {
            MacSettingsGroup {
                MacSettingsRow(title: "Status", detail: enabled ? "Knappen vises på innloggingen." : "Knappen vises når klient-ID og hemmelighet er lagret.") {
                    MacAPill(text: enabled ? "Aktiv" : "Ikke satt opp", tone: enabled ? .green : .plain)
                    Button(testing ? "Tester …" : "Test tilkobling") { Task { await test() } }
                        .buttonStyle(.webSmall)
                        .disabled(testing || !enabled || skDirty)
                }
                MSARow("Utsteder", help: "Standard er Skjold-hjem. Endre bare for en annen OIDC-utsteder.", stack: true) {
                    MSAField(label: "Utsteder", text: form.text("skjoldIdIssuer"),
                             prompt: config?.defaultIssuer ?? "https://hjem.skjold-lab.com", mono: true, width: nil)
                }
                MacSettingsRow(title: "Klient-ID") {
                    MSAField(label: "Klient-ID", text: form.text("skjoldIdClientId"), prompt: "skjold_…", mono: true)
                }
                MacSettingsRow(title: "Klienthemmelighet",
                               detail: form.bool("skjoldIdHasSecret") ? "En hemmelighet er lagret. Skriv en ny for å bytte." : "Vises bare én gang i Skjold-hjem.") {
                    MSAField(label: "Klienthemmelighet", text: form.text("skjoldIdClientSecret"), prompt: "skh_…",
                             secret: true, saved: form.bool("skjoldIdHasSecret"))
                }
                MSARow("Omdirigeringsadresse",
                       help: config != nil && config?.redirectUriAllowed != true ? nil : "Registrer nøyaktig denne adressen hos klienten.",
                       error: config != nil && config?.redirectUriAllowed != true
                           ? "Skjold-hjem godtar bare https, eller http til en lokal adresse. Sett en https-adresse under Fjerntilgang." : nil,
                       stack: true) {
                    MSACopyText(text: redirectUri)
                    Button { msaCopy(redirectUri, router: router) } label: {
                        Label("Kopier", systemImage: "doc.on.doc")
                    }
                    .buttonStyle(.webSmall)
                }
                MacSettingsRow(title: "Knappetekst") {
                    MSAField(label: "Knappetekst", text: form.text("skjoldIdLabel"), prompt: "Logg inn med Skjold")
                }
                MacSettingsRow(title: "Omfang", detail: "OIDC-scopes som spørres om.") {
                    MSAField(label: "Omfang", text: form.text("skjoldIdScopes"), prompt: "openid profile email", mono: true)
                }
                MacSettingsRow(title: "Opprett brukere automatisk",
                               detail: "Ukjente Skjold-kontoer får en ny vanlig bruker. Av: kontoen må først kobles under Konto.") {
                    WebSwitch(isOn: form.toggle("skjoldIdAutoCreateUsers"), label: "Opprett brukere automatisk")
                }
            }
        }
    }

    private func test() async {
        testing = true
        defer { testing = false }
        do {
            let r = try await model.api.msaSkjoldTest()
            router.show("Kontakt med \(r.issuer ?? "utstederen") – oppdagelse og nøkler OK", tone: .success)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}
#endif
