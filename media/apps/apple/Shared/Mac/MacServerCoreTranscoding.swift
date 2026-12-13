#if os(macOS)
import SwiftUI

// Server › Transkoding (`TranscodingPage` i web/src/pages/settings/ServerPages.tsx): Jellyfin-overføringen, kvalitet,
// maskinvare, grenser og nedlasting til enheter, med «Forberedte filer» og «Vis avanserte innstillinger».

// MARK: - API

/// `POST /api/admin/jellyfin/sync`
struct MSAJellyfinSyncResult: Decodable, Sendable {
    var ok: Bool?
    var error: String?
}

/// `POST /api/engine/hw-fallback/reset`
struct MSAHwFallbackReset: Decodable, Sendable {
    struct Sync: Decodable, Sendable { var ok: Bool?; var error: String? }
    var jellyfinSync: Sync?
}

/// `GET /api/admin/downloads`: filene som er konvertert for nedlasting til appene.
struct MSAPreparedDownloads: Decodable, Sendable {
    struct Job: Decodable, Identifiable, Sendable {
        var id: String
        var user: String?
        var itemId: String?
        var title: String?
        var quality: String?
        var status: String?
        var progress: Double?
        var size: Double?
        var error: String?
        var createdAt: String?
        var original: Bool?

        enum CodingKeys: String, CodingKey { case id, user, itemId, title, quality, status, progress, size, error, createdAt, original }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = (c.optional(.id) as FlexibleID?)?.stringValue ?? UUID().uuidString
            user = c.optional(.user)
            itemId = c.optional(.itemId)
            title = c.optional(.title)
            quality = c.optional(.quality)
            status = c.optional(.status)
            progress = c.optional(.progress)
            size = c.optional(.size)
            error = c.optional(.error)
            createdAt = c.optional(.createdAt)
            original = c.optional(.original)
        }
    }
    var dir: String?
    var diskBytes: Double?
    var jobs: [Job]?
}

extension APIClient {
    func msaJellyfinSync() async throws -> MSAJellyfinSyncResult {
        try await send("POST", "/api/admin/jellyfin/sync")
    }

    func msaResetHwFallback() async throws -> MSAHwFallbackReset {
        try await send("POST", "/api/engine/hw-fallback/reset")
    }

    func msaPreparedDownloads() async throws -> MSAPreparedDownloads {
        try await get("/api/admin/downloads")
    }

    func msaDeletePreparedDownload(_ id: String) async throws {
        try await perform("DELETE", "/api/admin/downloads/\(APIClient.pathComponent(id))")
    }
}

// MARK: - Siden

struct MSATranscodingPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @AppStorage("skjold.settings.advanced.transkoding") private var advanced = false
    @State private var form: MSASettingsForm?
    @State private var sys: MSASystem?
    @State private var syncing = false
    @State private var prepared = false
    @State private var hwBusy = false
    @State private var hwDone = false

    private static let jfLead = "Med Jellyfin som motor"

    var body: some View {
        MacSettingsPageLayout(page: .transkoding) {
            MSAAdvancedToggle(isOn: $advanced)
        } content: {
            MSAFormBody(form: form) { form in
                sections(form)
            }
        }
        .task {
            // «Vis filer» fra en lenke (`?vis=nedlastinger` på web)
            if router.settingsQuery?.page == .transkoding,
               router.settingsQuery?.items.contains(where: { $0.name == "vis" && $0.value == "nedlastinger" }) == true {
                prepared = true
            }
            let f = MSASettingsForm(model: model, router: router)
            form = f
            await loadSystem()
            await f.load()
        }
        .onDisappear {
            if router.settingsQuery?.page == .transkoding { router.settingsQuery = nil }
        }
        .sheet(isPresented: $prepared) {
            MSAPreparedDownloadsSheet { prepared = false }
                .environment(model)
                .environment(router)
        }
    }

    private func loadSystem() async {
        let api = model.api
        if let s = try? await api.msaSystem() { sys = s }
    }

    @ViewBuilder
    private func sections(_ form: MSASettingsForm) -> some View {
        let jf = msaUsesJellyfin(form, sys)
        let caps = sys?.capabilities
        let hwAccel = form.string("hwAccel")
        let toneMap = form.string("toneMapAlgorithm")
        let bt2390 = caps?.toneMap?.bt2390 == true
        if jf {
            MacSettingsGroup(title: "Jellyfin") {
                jellyfinRow
            }
        }
        MacSettingsGroup(title: "Kvalitet") {
            MacSettingsRow(title: "Transkoderkvalitet",
                           detail: "Høyere kvalitet gir bedre bilde for samme bitrate, men krever mer av prosessoren.") {
                MSASelect(label: "Transkoderkvalitet", value: form.text("transcodeQuality"), options: [
                    MSAOption(value: "auto", label: "Automatisk", hint: "veryfast, CRF 21"),
                    MSAOption(value: "speed", label: "Foretrekk hastighet", hint: "superfast, CRF 23"),
                    MSAOption(value: "quality", label: "Foretrekk kvalitet", hint: "medium, CRF 19"),
                ])
            }
            MacSettingsRow(title: "Slå av videotranskoding",
                           detail: "Bare direkte avspilling og remuksing. Videoer som må gjøres om, kan da ikke spilles på den enheten.") {
                WebSwitch(isOn: form.toggle("disableVideoTranscoding"), label: "Slå av videotranskoding")
            }
            MacSettingsRow(title: "HDR-tonemapping", detail: "Gjør HDR om til SDR med riktige farger for skjermer uten HDR.") {
                WebSwitch(isOn: form.toggle("hdrToneMapping"), label: "HDR-tonemapping")
            }
            if form.bool("hdrToneMapping") {
                MacSettingsRow(title: "Maskinvare-tonemapping",
                               detail: "Tonemapper på grafikkortet når maskinvareakselerasjon er på: NVIDIA med CUDA, Intel og AMD med OpenCL. Feiler det, tar prosessoren over.") {
                    WebSwitch(isOn: form.toggle("hdrToneMappingHw"), label: "Maskinvare-tonemapping")
                }
                MacSettingsRow(title: "Programvare-tonemapping", detail: softwareToneMapDetail(caps)) {
                    WebSwitch(isOn: form.toggle("hdrToneMappingSw"), label: "Programvare-tonemapping")
                }
            }
            if form.bool("hdrToneMapping") && advanced {
                MacSettingsRow(title: "Tonemapping-metode",
                               detail: "Hable gir god kontrast, Reinhard er mykere, Möbius bevarer lyse partier.",
                               disabledReason: !jf && toneMap == "bt2390" && caps != nil && !bt2390
                                   ? "ffmpeg på serveren mangler tonemapx – Hable brukes i stedet." : nil) {
                    MSASelect(label: "Tonemapping-metode", value: form.text("toneMapAlgorithm"), options: [
                        MSAOption(value: "hable", label: "Hable"),
                        MSAOption(value: "reinhard", label: "Reinhard"),
                        MSAOption(value: "mobius", label: "Möbius"),
                        MSAOption(value: "bt2390", label: "BT.2390",
                                  hint: jf || bt2390 ? nil : "krever jellyfin-ffmpeg",
                                  disabled: !jf && caps != nil && !bt2390),
                    ])
                }
            }
        }
        MacSettingsGroup(title: "Maskinvare") {
            if let fallback = sys?.hwFallback, !hwDone {
                hwFallbackNote(fallback)
            }
            MacSettingsRow(title: "Maskinvareakselerasjon", detail: "Bruk grafikkbrikken til å dekode og kode video.",
                           disabledReason: hwMissing(hwAccel, caps) ? "ffmpeg på serveren har ikke h264_\(hwAccel) – transkoding vil feile." : nil) {
                MSASelect(label: "Maskinvareakselerasjon", value: form.text("hwAccel"), options: [
                    MSAOption(value: "none", label: "Av (bare prosessor)"),
                    MSAOption(value: "vaapi", label: "VA-API", hint: "Intel/AMD på Linux"),
                    MSAOption(value: "qsv", label: "Intel Quick Sync"),
                    MSAOption(value: "nvenc", label: "NVIDIA NVENC"),
                    MSAOption(value: "videotoolbox", label: "VideoToolbox", hint: "macOS"),
                ])
            }
            if hwAccel != "none" {
                MacSettingsRow(title: "Maskinvarekoding",
                               detail: "Av: grafikkbrikken dekoder, men prosessoren koder – nyttig når bildet blir dårlig.") {
                    WebSwitch(isOn: form.toggle("hwEncoding"), label: "Maskinvarekoding")
                }
            }
            if (hwAccel == "vaapi" || hwAccel == "qsv") && advanced {
                MacSettingsRow(title: "Grafikkenhet",
                               detail: (caps?.renderDevices ?? []).isEmpty
                                   ? "Vanligvis /dev/dri/renderD128."
                                   : "Funnet: \((caps?.renderDevices ?? []).joined(separator: ", "))") {
                    MSAField(label: "Grafikkenhet", text: form.text("vaapiDevice"), prompt: "/dev/dri/renderD128", mono: true)
                }
            }
            if advanced {
                MacSettingsRow(title: "Tråder", detail: "0 = automatisk. Gjelder koding med prosessoren.") {
                    MSANumberField(label: "Tråder", value: form.number("transcodeThreads"), range: 0...64)
                }
            }
        }
        MacSettingsGroup(title: "Grenser") {
            MacSettingsRow(title: "Maks samtidige transkodinger",
                           detail: "Nye strømmer som må gjøres om, avvises med en melding når grensen er nådd.",
                           disabledReason: jf ? "\(Self.jfLead) har Jellyfin ingen slik grense." : nil) {
                WebSelect(label: "Maks samtidige transkodinger", value: form.number("maxTranscodes"),
                          options: MSAFormat.counts(1...8, zero: "Ubegrenset"))
                    .disabled(jf)
            }
            if advanced {
                MacSettingsRow(title: "Strupebuffer",
                               detail: "Transkoderen tar pause når den er så langt foran avspillingen. 0 = aldri pause.",
                               disabledReason: jf ? "\(Self.jfLead) strupes aldri transkoderen – det gjør spoling raskere." : nil) {
                    MSANumberField(label: "Strupebuffer", value: form.number("throttleBufferSec"), range: 0...3600, unit: "sekunder")
                        .disabled(jf)
                }
                MSARow("Midlertidig mappe",
                       help: jf ? "Den innebygde Jellyfin bruker undermappen jellyfin/ her." : "Der videobiter skrives mens noe spilles. Rask disk anbefales.",
                       stack: true) {
                    MSAField(label: "Midlertidig mappe", text: form.text("transcodeTempDir"), mono: true, width: nil)
                }
            }
        }
        MacSettingsGroup(title: "Nedlasting til enheter", description: "Filer som konverteres i bakgrunnen når noen laster ned til en app.") {
            MacSettingsRow(title: "Hastighet", detail: "Tregere gir mindre filer med samme kvalitet.") {
                MSASelect(label: "Hastighet for bakgrunnskonvertering", value: form.text("backgroundPreset"),
                          options: ["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow"].map {
                              MSAOption(value: $0, label: $0, hint: $0 == "veryfast" ? "standard" : nil)
                          })
            }
            MacSettingsRow(title: "Maks samtidige konverteringer", detail: "Hvor mange nedlastinger som gjøres klare samtidig.") {
                WebSelect(label: "Maks samtidige konverteringer", value: form.number("maxBackgroundTranscodes", 1),
                          options: MSAFormat.counts(1...8))
            }
            if advanced {
                MSARow("Mappe for nedlastinger",
                       help: "Ferdige filer lagres her. Eksisterende filer flyttes når du bytter mappe.", stack: true) {
                    MSAField(label: "Mappe for nedlastinger", text: form.text("downloadsDir"), mono: true, width: nil)
                }
            }
            MacSettingsRow(title: "Forberedte filer", detail: "Alle filer som er konvertert for nedlasting.") {
                Button("Vis filer") { prepared = true }.buttonStyle(.web)
            }
        }
    }

    private var jellyfinRow: some View {
        let sync = sys?.jellyfinSync
        let at = sync?.at
        let ok = sync?.ok == true
        let title = at != nil ? (ok ? "Overført til Jellyfin" : "Overføringen feilet") : "Overfør til Jellyfin"
        let help: String? = at != nil ? (ok ? MacAgo.text(at) : sync?.error) : "Innstillingene her overføres til Jellyfin når du lagrer."
        return MacSettingsRow(title: title, detail: help) {
            if at != nil { MacDot(tone: ok ? .green : .red) }
            Button { Task { await runSync() } } label: {
                Label(syncing ? "Overfører …" : "Overfør nå", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.web)
            .disabled(syncing)
        }
    }

    /// `HwFallbackNote`: maskinvarekoding feilet, og serveren koder med prosessoren.
    private func hwFallbackNote(_ fallback: MSASystem.HwFallback) -> some View {
        var text = Text("Maskinvarekoding feilet, så serveren koder nå med prosessoren\(fallback.since.map { " (siden \(MacAgo.text($0)))" } ?? "").")
        if let reason = fallback.reason, !reason.isEmpty {
            text = text + Text(" Årsak: ") + Text(reason).font(.webMono(WebUI.fsSmall))
        }
        return MSANote(tone: .amber, text: text) {
            Button(hwBusy ? "Slår på …" : "Slå på maskinvarekoding igjen") { Task { await resetHw() } }
                .buttonStyle(.webSmallPrimary)
                .disabled(hwBusy)
        }
    }

    /// Hjelpeteksten til «Programvare-tonemapping», som på web (med Silo FFmpeg-versjonen når serveren har den).
    private func softwareToneMapDetail(_ caps: MSASystem.Capabilities?) -> String {
        var text = "Tonemapper på prosessoren når grafikkortet ikke gjør det. Av: HDR uten grafikkort-tonemapping vises med flate farger."
        if let silo = caps?.transcodeFfmpeg, silo.silo == true {
            text += " Silo FFmpeg \(silo.version ?? "") tonemapper og skalerer i ett steg."
        }
        return text
    }

    private func hwMissing(_ id: String, _ caps: MSASystem.Capabilities?) -> Bool {
        guard let caps, caps.ready == true, let encoders = caps.encoders, id != "none", !id.isEmpty else { return false }
        return encoders[id] != true
    }

    private func runSync() async {
        syncing = true
        defer { syncing = false }
        do {
            let r = try await model.api.msaJellyfinSync()
            await loadSystem()
            router.show(r.ok == true ? "Innstillingene er overført til Jellyfin" : r.error ?? "Feil", tone: r.ok == true ? .success : .error)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    private func resetHw() async {
        hwBusy = true
        defer { hwBusy = false }
        do {
            let r = try await model.api.msaResetHwFallback()
            if let sync = r.jellyfinSync, sync.ok != true {
                router.show("Slått på, men overføringen til Jellyfin feilet: \(sync.error ?? "ukjent feil")", tone: .error)
            } else {
                router.show("Maskinvarekoding er slått på igjen", tone: .success)
            }
            hwDone = true
            await loadSystem()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Forberedte filer (Drawer på web)

struct MSAPreparedDownloadsSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let onClose: () -> Void
    @State private var data: MSAPreparedDownloads?
    @State private var error: String?
    @State private var deleting: MSAPreparedDownloads.Job?

    var body: some View {
        WebDialog("Forberedte filer", width: 760, onClose: onClose) {
            if let error, data == nil {
                MSAErrorBox(message: error) { Task { await load() } }
            } else if let data {
                MacSettingsFlow(spacing: 8) {
                    MacAPill(text: data.dir ?? "–", mono: true)
                    MacAPill(text: "\(MSAFormat.bytes(data.diskBytes)) på disk")
                    MacAPill(text: "\((data.jobs ?? []).count) filer")
                }
                ScrollView {
                    MacSettingsGroup {
                        if (data.jobs ?? []).isEmpty {
                            MacSettingsEmpty(title: "Ingen nedlastinger")
                        } else {
                            ForEach(data.jobs ?? []) { job in row(job) }
                        }
                    }
                }
                .frame(minHeight: 200, maxHeight: 520)
            } else {
                WebLoader()
            }
        }
        .task {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(5))
            }
        }
        .confirmationDialog("Slette filen?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { job in
            Button("Slett", role: .destructive) { Task { await delete(job) } }
            Button("Avbryt", role: .cancel) {}
        } message: { _ in
            Text("Brukeren må laste ned på nytt.")
        }
    }

    private static func status(_ s: String?) -> (String, MacAPill.Tone) {
        switch s ?? "" {
        case "ready": ("Klar", .green)
        case "processing": ("Konverterer", .gold)
        case "queued": ("I kø", .plain)
        case "failed": ("Feilet", .red)
        default: (s ?? "", MacAPill.Tone.plain)
        }
    }

    private func row(_ job: MSAPreparedDownloads.Job) -> some View {
        let (label, tone) = Self.status(job.status)
        let progress = job.status == "processing" ? " \(Int(((job.progress ?? 0) * 100).rounded())) %" : ""
        let help = [job.user, job.original == true ? "original" : job.quality, job.size.map { MSAFormat.bytes($0) },
                    job.createdAt.map { MSAFormat.dateTime($0) }, job.error.map { String($0.prefix(120)) }]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return MSARow(label: {
            Text(job.title ?? job.itemId ?? "–").lineLimit(1)
            MacAPill(text: label + progress, tone: tone)
        }, help: {
            MSAHelpText(text: help)
        }, control: {
            Button("Slett") { deleting = job }.buttonStyle(.webSmallDanger)
        })
    }

    private func load() async {
        do {
            data = try await model.api.msaPreparedDownloads()
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func delete(_ job: MSAPreparedDownloads.Job) async {
        deleting = nil
        do {
            try await model.api.msaDeletePreparedDownload(job.id)
            router.show("Filen er slettet", tone: .success)
            await load()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}
#endif
