#if os(macOS)
import SwiftUI

// Server › Sonarr og Radarr (web/src/pages/settings/DownloadersPage.tsx, docs/ARR.md): adresse og API-nøkkel, test av
// tilkoblingen, «Varsle Skjold» (webhooken), kvalitetsprofil, rotmappe, språkprofil, minimum tilgjengelighet og
// hvem som kan be om innhold.

// MARK: - API

/// `POST /api/admin/arr/test`
struct MSAArrTest: Decodable, Sendable {
    struct Profile: Decodable, Sendable { var id: Int; var name: String? }
    struct Folder: Decodable, Sendable { var path: String; var freeSpace: Double? }
    var ok: Bool
    var version: String?
    var appName: String?
    var error: String?
    var qualityProfiles: [Profile]?
    var rootFolders: [Folder]?
    var languageProfiles: [Profile]?

    enum CodingKeys: String, CodingKey { case ok, version, appName, error, qualityProfiles, rootFolders, languageProfiles }

    init(ok: Bool, error: String?) {
        self.ok = ok
        self.error = error
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = c.value(.ok, false)
        version = c.optional(.version)
        appName = c.optional(.appName)
        error = c.optional(.error)
        qualityProfiles = c.optional(.qualityProfiles)
        rootFolders = c.optional(.rootFolders)
        languageProfiles = c.optional(.languageProfiles)
    }
}

/// «Varsle Skjold»: webhooken Skjold setter opp i Sonarr/Radarr.
struct MSAArrWebhook: Decodable, Sendable {
    struct Event: Decodable, Sendable { var type: String?; var at: String?; var title: String? }
    var ok: Bool?
    var url: String?
    var error: String?
    var lastEvent: Event?
}

private struct MSAArrTestBody: Encodable {
    var kind: String
    var url: String
    var apiKey: String
}

private struct MSAArrKindBody: Encodable {
    var kind: String
}

extension APIClient {
    func msaArrTest(kind: String, url: String, apiKey: String) async throws -> MSAArrTest {
        try await send("POST", "/api/admin/arr/test", body: MSAArrTestBody(kind: kind, url: url, apiKey: apiKey))
    }

    func msaArrWebhooks() async throws -> [String: MSAArrWebhook] {
        try await get("/api/admin/arr/webhooks")
    }

    func msaArrConnectWebhook(kind: String) async throws -> MSAArrWebhook {
        try await send("POST", "/api/admin/arr/webhooks", body: MSAArrKindBody(kind: kind))
    }
}

// MARK: - Siden

struct MSADownloadersPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var form: MSASettingsForm?

    var body: some View {
        MacSettingsPageLayout(page: .nedlastere) {
            MSAFormBody(form: form) { form in
                MSAArrCard(kind: .sonarr, form: form, configured: model.serverInfo?.arr?.sonarr == true)
                MSAArrCard(kind: .radarr, form: form, configured: model.serverInfo?.arr?.radarr == true)
                MacSettingsGroup(title: "Forespørsler",
                                 description: "Brukerne ber om innhold fra «Søk og last ned». Ventende forespørsler finner du under Status.") {
                    MacSettingsRow(title: "Brukere kan be om innhold", detail: "Av: bare administratorer kan laste ned.") {
                        WebSwitch(isOn: form.toggle("requestsEnabled"), label: "Brukere kan be om innhold")
                    }
                    MacSettingsRow(title: "Godkjenn automatisk",
                                   detail: "Hvem som får forespørslene sendt videre med en gang. De andre venter på godkjenning.") {
                        WebSeg(value: form.text("requestsAutoApprove"),
                               options: [("admins", "Bare administratorer"), ("everyone", "Alle")])
                    }
                }
            }
        }
        .task {
            let f = MSASettingsForm(model: model, router: router)
            // Serverinfoen sier om Sonarr og Radarr er satt opp (kalenderen, «Søk og last ned»).
            f.onSaved = { _ in await model.refreshSession(routeMaxAge: 3600) }
            form = f
            await f.load()
        }
    }
}

enum MSAArrKind: String {
    case sonarr, radarr

    var name: String { self == .sonarr ? "Sonarr" : "Radarr" }
    var port: Int { self == .sonarr ? 8989 : 7878 }
    var what: String {
        self == .sonarr
            ? "Serier: kommende episoder i kalenderen og nedlasting av serier, sesonger og episoder."
            : "Filmer: kino-, digitale og fysiske utgivelser i kalenderen og nedlasting av filmer."
    }
    var color: Color { self == .sonarr ? Color(macHex: 0x35C5F4) : Color(macHex: 0xFFC230) }
    var symbol: String { self == .sonarr ? "tv" : "film" }

    /// Nøkkelen i /api/settings for denne tjenesten (`sonarrUrl` / `radarrUrl` …).
    func key(_ suffix: String) -> String { rawValue + suffix }
}

/// `ArrCard`: én seksjon per tjeneste.
struct MSAArrCard: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let kind: MSAArrKind
    let form: MSASettingsForm
    let configured: Bool
    @State private var test: MSAArrTest?
    @State private var testing = false

    var body: some View {
        let url = form.string(kind.key("Url"))
        MSASection(title: kind.name) {
            state
        } content: {
            HStack(alignment: .center, spacing: 16) {
                Image(systemName: kind.symbol)
                    .font(.system(size: 16, weight: .medium))
                    .foregroundStyle(kind.color)
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(kind.color.opacity(0.12)))
                    .accessibilityHidden(true)
                Text(kind.what)
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 14)
            MacSettingsRow(title: "Adresse", detail: "F.eks. http://nas.local:\(kind.port), med URL-base hvis du bruker en.") {
                MSAField(label: "\(kind.name)-adresse", text: form.text(kind.key("Url")), prompt: "http://nas.local:\(kind.port)",
                         mono: true, width: 360)
            }
            MacSettingsRow(title: "API-nøkkel",
                           detail: form.bool(kind.key("HasKey")) ? "En nøkkel er lagret. Skriv en ny for å bytte den." : "Finnes i \(kind.name) under Settings › General.") {
                MSAField(label: "\(kind.name) API-nøkkel", text: form.text(kind.key("ApiKey")), prompt: "32 tegn",
                         secret: true, saved: form.bool(kind.key("HasKey")), width: 360)
            }
            MacSettingsRow(title: "Test tilkobling", detail: test?.ok == true ? testSummary : (test == nil ? "Henter versjon, kvalitetsprofiler og rotmapper." : nil),
                           error: test.flatMap { $0.ok ? nil : ($0.error ?? "Tilkoblingen feilet") }) {
                Button { Task { await runTest(quiet: false) } } label: {
                    Label(testing ? "Tester …" : "Test tilkobling", systemImage: "arrow.clockwise")
                }
                .buttonStyle(.web)
                .disabled(url.isEmpty || testing)
            }
            if let test, test.ok {
                MSAArrWebhookRow(kind: kind)
                MacSettingsRow(title: "Kvalitetsprofil", detail: "Brukes når Skjold legger til nye titler.") {
                    WebSelect(label: "Kvalitetsprofil",
                              value: Binding(get: { selected(kind.key("QualityProfileId"), test.qualityProfiles?.first?.id) },
                                             set: { form.set(kind.key("QualityProfileId"), .number(Double($0))) }),
                              options: (test.qualityProfiles ?? []).map { (value: $0.id, label: $0.name ?? "\($0.id)") })
                }
                MacSettingsRow(title: "Rotmappe", detail: "Hvor nye titler lagres. Bør være et av bibliotekene i Skjold.") {
                    MSASelect(label: "Rotmappe",
                              value: Binding(get: {
                                  let root = form.string(kind.key("RootFolder"))
                                  return root.isEmpty ? (test.rootFolders?.first?.path ?? "") : root
                              }, set: { form.set(kind.key("RootFolder"), .string($0)) }),
                              options: (test.rootFolders ?? []).map {
                                  MSAOption(value: $0.path, label: $0.path, hint: $0.freeSpace.map { "\(MSAFormat.bytes($0)) ledig" })
                              },
                              minWidth: 320)
                }
                if kind == .sonarr, let languages = test.languageProfiles, !languages.isEmpty {
                    MacSettingsRow(title: "Språkprofil", detail: "Bare Sonarr v3.") {
                        WebSelect(label: "Språkprofil",
                                  value: Binding(get: { selected("sonarrLanguageProfileId", languages.first?.id) },
                                                 set: { form.set("sonarrLanguageProfileId", .number(Double($0))) }),
                                  options: languages.map { (value: $0.id, label: $0.name ?? "\($0.id)") })
                    }
                }
                if kind == .radarr {
                    MacSettingsRow(title: "Minimum tilgjengelighet", detail: "Når Radarr begynner å lete etter en film.") {
                        WebSelect(label: "Minimum tilgjengelighet", value: form.text("radarrMinimumAvailability"),
                                  options: [("announced", "Annonsert"), ("inCinemas", "På kino"), ("released", "Utgitt")])
                    }
                }
            }
        }
        .task(id: configured) {
            // En tjeneste som er satt opp, fyller nedtrekkene med en gang.
            if configured && !url.isEmpty && form.bool(kind.key("HasKey")) { await runTest(quiet: true) }
        }
    }

    /// Lagret id, eller den første i listen når ingen er valgt (0).
    private func selected(_ key: String, _ first: Int?) -> Int {
        let v = form.int(key)
        return v != 0 ? v : (first ?? 0)
    }

    private var testSummary: String {
        guard let test else { return "" }
        return "\(test.appName ?? kind.name) \(test.version ?? "") · \(test.qualityProfiles?.count ?? 0) kvalitetsprofiler · \(test.rootFolders?.count ?? 0) rotmapper"
    }

    @ViewBuilder
    private var state: some View {
        HStack(spacing: 8) {
            if let test, test.ok {
                MacDot(tone: .green)
                Text("Tilkoblet · v\(test.version ?? "")")
            } else if configured {
                MacDot(tone: test != nil ? .red : .amber)
                Text(test != nil ? "Feil" : "Satt opp")
            } else {
                Text("Ikke satt opp").foregroundStyle(WebUI.text3)
            }
        }
        .font(.web(WebUI.fsSmall))
        .foregroundStyle(WebUI.text2)
    }

    private func runTest(quiet: Bool) async {
        let url = form.string(kind.key("Url"))
        guard !url.isEmpty else { return }
        testing = true
        defer { testing = false }
        do {
            let r = try await model.api.msaArrTest(kind: kind.rawValue, url: url, apiKey: form.string(kind.key("ApiKey")))
            test = r
            if !quiet {
                router.show(r.ok ? "\(kind.name) \(r.version ?? "") svarer" : r.error ?? "Tilkoblingen feilet", tone: r.ok ? .success : .error)
            }
        } catch is CancellationError {
        } catch {
            test = MSAArrTest(ok: false, error: error.localizedDescription)
        }
    }
}

/// «Varsle Skjold»: Sonarr/Radarr sier fra om nye filer, nye navn og slettinger, med «Koble til på nytt».
struct MSAArrWebhookRow: View {
    @Environment(AppModel.self) private var model
    let kind: MSAArrKind
    @State private var status: MSAArrWebhook?
    @State private var busy = false

    private static let events: [String: String] = [
        "Download": "ny fil", "Rename": "nytt navn", "MovieFileDelete": "fil slettet", "EpisodeFileDelete": "fil slettet",
        "MovieDelete": "film slettet", "SeriesDelete": "serie slettet", "ImportComplete": "import", "Test": "test",
    ]

    private static let stamp: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateStyle = .short
        f.timeStyle = .medium
        return f
    }()

    var body: some View {
        MSARow(label: {
            Text("Varsle Skjold")
        }, help: {
            if let error = status?.error {
                Text(error).foregroundStyle(WebUI.danger).fixedSize(horizontal: false, vertical: true)
            } else if status?.ok == true {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    MacDot(tone: .green)
                    Text("\(kind.name) sier fra om nye filer, nye navn og slettinger – biblioteket oppdateres med en gang.\(last)")
                        .fixedSize(horizontal: false, vertical: true)
                }
            } else {
                Text("Skjold kobler seg til \(kind.name) automatisk, så nye filer og filer som får nytt navn alltid kan spilles av.")
                    .fixedSize(horizontal: false, vertical: true)
            }
        }, control: {
            Button { Task { await connect() } } label: {
                Label(busy ? "Kobler til …" : status?.ok == true ? "Koble til på nytt" : "Koble til", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.web)
            .disabled(busy)
        })
        .task {
            if let all = try? await model.api.msaArrWebhooks() { status = all[kind.rawValue] }
        }
    }

    private var last: String {
        guard let event = status?.lastEvent, let type = event.type else { return "" }
        let what = Self.events[type] ?? type
        let title = event.title.map { " (\($0))" } ?? ""
        let at = event.at.flatMap(MacRelative.parse).map { Self.stamp.string(from: $0) } ?? ""
        return " Sist: \(what)\(title), \(at)."
    }

    private func connect() async {
        busy = true
        defer { busy = false }
        do {
            status = try await model.api.msaArrConnectWebhook(kind: kind.rawValue)
        } catch {
            status = MSAArrWebhook(ok: false, url: nil, error: error.localizedDescription, lastEvent: status?.lastEvent)
        }
    }
}
#endif
