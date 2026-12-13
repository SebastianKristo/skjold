#if os(macOS)
import SwiftUI

// «Opptak» (DVR) på Direkte-TV-siden på Mac, som `Recordings` i LiveTvSettingsPage.tsx: opptaksmappen (Jellyfin
// skanner den som biblioteket «Opptak»), «Rett i Serier», diskplass, standardkvalitet, komprimering (Av / Liten /
// Middels / Egendefinert, kodek), opptak samtidig, buffer før/etter, reklamehopp (Comskip, ffmpeg eller av) og status.
// GET/PATCH /api/admin/livetv/dvr; hvert valg lagres med en gang, som på web.

struct MSCLiveRecordingsSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var data: MSCDvrSettings?
    @State private var error: String?
    @State private var folder: String?
    @State private var customMb: String?
    @State private var busy = false

    init() {}

    private static let qualities: [(String, String)] = [
        ("best", "Beste tilgjengelige"), ("1080p", "1080p"), ("720p", "720p"), ("540p", "540p"), ("low", "Spar plass"),
    ]
    private static let compressModes: [(String, String)] = [("off", "Av"), ("small", "Liten"), ("medium", "Middels"), ("custom", "Egendefinert")]
    private static let pads = [0, 1, 2, 3, 5, 10, 15, 30]
    private static let hwName = ["vaapi": "VAAPI", "qsv": "Quick Sync", "nvenc": "NVENC", "videotoolbox": "VideoToolbox"]

    private static let description = "Planlagte opptak av kanalene til en mappe på serveren. Privat opptak av gratis-TV til eget bruk – ingen DRM-omgåelse og ingen deling."

    var body: some View {
        Group {
            if let data {
                content(data)
            } else if let error {
                MacSettingsGroup(title: "Opptak") {
                    WebErrorState(message: error) { Task { await load() } }
                }
            }
        }
        .task {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(30))
            }
        }
    }

    private func load() async {
        do {
            data = try await model.api.mscDvrSettings()
            error = nil
        } catch {
            if data == nil { self.error = error.localizedDescription }
        }
    }

    private func save(_ patch: [String: MSCJSON], _ ok: String = "Lagret") {
        busy = true
        Task {
            defer { busy = false }
            do {
                data = try await model.api.mscSaveDvrSettings(patch)
                router.show(ok, tone: .success)
                if patch["folder"] != nil { folder = nil }
                if patch["compressMbPerHour"] != nil { customMb = nil }
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    /// Bytes per time for et komprimeringsvalg (nil = av), som `compressBytesPerHour` i api/livetv.ts.
    private static func bytesPerHour(_ mode: String, _ customMb: Double?) -> Double? {
        switch mode {
        case "small": 840e6
        case "medium": 1500e6
        case "custom": min(6000, max(200, (customMb ?? 0) > 0 ? customMb! : 900)) * 1e6
        default: nil
        }
    }

    /// «≈ 560 MB» for 40 minutter.
    private static func per40(_ bph: Double?) -> String {
        guard let bph, bph > 0 else { return "" }
        return MSCFormat.bytesText(bph * 40 / 60)
    }

    private static func floorText(_ v: Double) -> String { String(Int(v.rounded(.down))) }

    @ViewBuilder
    private func content(_ data: MSCDvrSettings) -> some View {
        let st = data.status
        let comp = st?.compression
        let mode = data.compress ?? "off"
        let est = st?.estimate
        let savedFolder = data.folder ?? ""
        let currentFolder = folder ?? savedFolder
        MacSettingsGroup(title: "Opptak", description: Self.description) {
            MacSettingsRow(title: "Opptaksmappe", detail: folderHelp(st)) {
                WebTextField(label: "Opptaksmappe", text: Binding(get: { currentFolder }, set: { folder = $0 }), prompt: "/media/opptak", mono: true)
                Button("Lagre") { save(["folder": .string(currentFolder.trimmingCharacters(in: .whitespaces))], "Opptaksmappen er lagret") }
                    .buttonStyle(.webSmall)
                    .disabled(busy || folder == nil || currentFolder.trimmingCharacters(in: .whitespaces) == savedFolder)
            }
            if let series = data.seriesFolders, !series.isEmpty {
                MacSettingsRow(title: "Rett i Serier",
                               detail: "Opptakene legges i seriemappen (én mappe per program) og dukker opp i Serier-biblioteket sammen med resten. Mappen må være skrivbar i containeren (Unraid: «Access Mode: Read/Write» på stien).") {
                    VStack(alignment: .trailing, spacing: 6) {
                        ForEach(series) { f in
                            let current = savedFolder == f.folder
                            Button(current ? "✓ \(f.library) · \(f.folder)" : "Bruk \(f.library) · \(f.folder)") {
                                save(["folder": .string(f.folder)], "Opptakene lagres nå i \(f.folder)")
                            }
                            .buttonStyle(WebButtonStyle(kind: current ? .primary : .standard, height: 32))
                            .disabled(busy || current)
                        }
                    }
                }
            }
            MacSettingsRow(title: "Standardkvalitet", detail: qualityHelp(est)) {
                MSCSelect(label: "Standardkvalitet", value: data.quality ?? "best",
                          options: Self.qualities.map { MSCOption(value: $0.0, label: $0.1) }) { save(["quality": .string($0)]) }
            }
            MacSettingsRow(title: "Komprimer opptak", detail: compressHelp(est, mode)) {
                MSCSelect(label: "Komprimer opptak", value: mode,
                          options: Self.compressModes.map { id, label in
                              let bph = Self.bytesPerHour(id, data.compressMbPerHour)
                              return MSCOption(value: id, label: id == "off" ? "Av (som sendt, ingen omkoding)"
                                  : "\(label) – \(MSCFormat.bytesText(bph ?? 0)) per time (≈ \(Self.per40(bph)) for 40 min)")
                          }, minWidth: 260) { v in
                    save(["compress": .string(v)], v == "off" ? "Opptakene komprimeres ikke" : "Nye opptak komprimeres")
                }
            }
            if mode == "custom" {
                let saved = data.compressMbPerHour ?? 900
                MacSettingsRow(title: "Størrelse per time",
                               detail: "Egendefinert: \(Int(comp?.customMin ?? 200))–\(Int(comp?.customMax ?? 6000)) MB per time. Under ca. 1 000 MB per time skaleres 1080p ned til 720p med H.264 (H.265 klarer seg med mindre).") {
                    WebTextField(label: "MB per time", text: Binding(get: { customMb ?? Self.floorText(saved) }, set: { customMb = $0 }),
                                 prompt: "900", width: 120, mono: true)
                    Button("Lagre") {
                        save(["compressMbPerHour": .int(Int((Double(customMb ?? "") ?? saved).rounded()))], "Størrelsen er lagret")
                    }
                    .buttonStyle(.webSmall)
                    .disabled(busy || customMb == nil || Double(customMb ?? "") == saved || Double(customMb ?? "") == nil)
                }
            }
            if mode != "off" {
                MacSettingsRow(title: "Kodek", detail: codecHelp(comp)) {
                    if let comp {
                        MSCState(tone: comp.hardwareProblem != nil ? .amber : .green,
                                 text: (comp.encoder ?? "") + (comp.running.map { " · \(Int((($0.progress ?? 0) * 100).rounded())) %" } ?? ""))
                    }
                    MSCSelect(label: "Kodek", value: data.compressCodec ?? "auto",
                              options: [MSCOption(value: "auto", label: "Automatisk (H.265 når maskinvaren kan, ellers H.264)"),
                                        MSCOption(value: "hevc", label: "H.265"), MSCOption(value: "h264", label: "H.264")]) {
                        save(["compressCodec": .string($0)])
                    }
                }
            }
            MacSettingsRow(title: "Opptak samtidig",
                           detail: "Høyst så mange opptak om gangen (nettlinjen og disken). Opptaksmaskinen varsler om konflikter, og et opptak som ikke får plass, starter når et annet er ferdig.") {
                MSCSelect(label: "Opptak samtidig", value: data.maxConcurrent ?? 2,
                          options: [0, 1, 2, 3, 4, 6, 8].map { MSCOption(value: $0, label: $0 > 0 ? "Inntil \($0)" : "Ingen grense") }) {
                    save(["maxConcurrent": .int($0)])
                }
            }
            MacSettingsRow(title: "Buffer før",
                           detail: "Opptaket starter så mange minutter før programmet (sendinger starter ofte litt tidlig). Gjelder nye opptak; serier kan ha egen buffer.") {
                MSCSelect(label: "Buffer før", value: data.prePad ?? 1, options: Self.pads.map { MSCOption(value: $0, label: "\($0) min") }) {
                    save(["prePad": .int($0)])
                }
            }
            MacSettingsRow(title: "Buffer etter", detail: "Opptaket fortsetter så mange minutter etter programmet (sendinger blir ofte forsinket).") {
                MSCSelect(label: "Buffer etter", value: data.postPad ?? 5, options: Self.pads.map { MSCOption(value: $0, label: "\($0) min") }) {
                    save(["postPad": .int($0)])
                }
            }
            MacSettingsRow(title: "Reklamehopp",
                           detail: st?.comskip == true
                               ? "Etter opptaket finner serveren reklamepausene med Comskip (åpen kildekode). Spillerne viser «Hopp over reklame», og pausene kan rettes i segmentredigereren."
                               : "Comskip finnes ikke på serveren – reklamepausene finnes med svart bilde og stillhet (ffmpeg). Docker-bildet har Comskip.") {
                MSCState(tone: st?.comskip == true ? .green : .amber, text: st?.comskip == true ? "Comskip" : "ffmpeg")
                MSCSelect(label: "Reklamehopp", value: data.commercials ?? "auto",
                          options: [MSCOption(value: "auto", label: "Comskip (ffmpeg som reserve)"),
                                    MSCOption(value: "ffmpeg", label: "Bare ffmpeg (svart bilde + stillhet)"),
                                    MSCOption(value: "off", label: "Av")]) {
                    save(["commercials": .string($0)])
                }
            }
            let failed = st?.failedRecently ?? 0
            let now = st?.recordingNow ?? 0
            MacSettingsRow(title: "Status",
                           detail: failed > 0 ? "\(failed) opptak feilet siste uke – se Opptak og Logger › Varsler." : "Opptakene planlegges og tas opp av serveren, også når ingen ser på.") {
                MSCState(tone: now > 0 ? .red : failed > 0 ? .amber : .green,
                         text: "\(now > 0 ? "Tar opp \(now)" : "Klar") · \(st?.scheduled ?? 0) planlagt")
                Button("Opptak") { router.go(.liveTV) }.buttonStyle(.webSmall)
            }
        }
    }

    private func folderHelp(_ st: MSCDvrSettings.Status?) -> String {
        if let problem = st?.folderProblem {
            return problem + (st?.folderFallback == true ? " Til det er rettet, lagres opptakene i \(st?.folder ?? "")." : "")
        }
        if let disk = st?.disk {
            return "\(MSCFormat.bytesText(disk.free)) ledig av \(MSCFormat.bytesText(disk.total)) · opptakene bruker \(MSCFormat.bytesText(disk.used)). Jellyfin skanner mappen som biblioteket «Opptak». I Docker/Unraid må mappen være koblet til containeren."
        }
        return "Mappen finnes ikke ennå. Skjold lager den når du lagrer. I Docker/Unraid må mappen være koblet til containeren (f.eks. /mnt/user/opptak → /media/opptak)."
    }

    private func qualityHelp(_ est: MSCDvrSettings.Status.Estimate?) -> String {
        var s = "Varianten i kanalens strøm med høyest oppløsning som ikke overstiger valget, kopiert uten omkoding. Kan overstyres per opptak og per serie."
        if let hours = est?.hours {
            let compressed = est?.compress != nil && est?.compress != "off"
            s += " Med dette valget er det plass til ca. \(Self.floorText(est?.uncompressedHours ?? hours)) timer\(compressed ? " uten komprimering" : "")."
        }
        return s
    }

    private func compressHelp(_ est: MSCDvrSettings.Status.Estimate?, _ mode: String) -> String {
        var s = "Etter opptaket (og reklamesøket) kodes filen om til en mindre fil, én om gangen og med lav prioritet. Originalen byttes ut først når den nye filen er sjekket. Liten ≈ 840 MB per time (≈ \(Self.per40(840e6)) for 40 min), Middels ≈ 1,5 GB per time. Standard for nye opptak – kan overstyres per opptak og per serie."
        if let hours = est?.hours, mode != "off" {
            s += " Med komprimering er det plass til ca. \(Self.floorText(hours)) timer\(est?.uncompressedHours.map { " (uten: \(Self.floorText($0)))" } ?? "")."
        }
        return s
    }

    private func codecHelp(_ comp: MSCDvrSettings.Status.Compression?) -> String {
        guard let comp else { return "Automatisk: H.265 når maskinvaren kan det, ellers H.264." }
        let codec = comp.codecUsed == "hevc" ? "H.265 (HEVC)" : "H.264"
        let engine = comp.hardware.map { "\(Self.hwName[$0] ?? $0) (maskinvare, fra Transkoding)" } ?? "programvare (\(comp.encoder ?? ""))"
        var s = "Bruker nå \(codec) med \(engine). Feiler maskinvaren, brukes programvare."
        let queued = comp.queued ?? 0
        if let running = comp.running {
            s += " Komprimerer «\(running.title ?? "")» (\(Int(((running.progress ?? 0) * 100).rounded())) %)\(queued > 0 ? ", \(queued) i kø" : "")."
        } else if queued > 0 {
            s += " \(queued) i kø."
        }
        if let problem = comp.hardwareProblem { s += " Maskinvaren feilet nylig: \(problem)" }
        return s
    }
}
#endif
