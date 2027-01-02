#if os(macOS)
import SwiftUI

// Dialogene på Direkte-TV-siden på Mac (MacServerLiveTV.swift), som i LiveTvSettingsPage.tsx: «Test av <kanal>»
// (TestDetails), «Legg til kanaler» (PresetPicker) og «Egen kilde» (OwnSourceSheet).

// MARK: - Test av kanal

private let mscInputKind: [String: String] = [
    "skjold": "Skjold-adressen (riktig)",
    "annen-skjold": "en gammel Skjold-adresse",
    "kilden": "rett fra kringkasteren (gammel adresse)",
    "ukjent": "ukjent",
]
private let mscFfmpegKind: [String: String] = [
    "hardware": "maskinvarekodingen", "source": "kilden", "stopped": "stoppet uten feil", "other": "annen feil",
]

/// «Test kanalen»: variantene, kodekene, sporene og konklusjonen (svart bilde: finnes det et bildespor?), og
/// Jellyfin-veien (tuneren, hva Jellyfin har hentet fra Skjold og den siste ffmpeg-loggen).
struct MSCTestDetailsSheet: View {
    @Environment(\.dismiss) private var dismiss
    let name: String
    let test: MSCChannelTest
    let refreshing: Bool
    let onRefresh: () -> Void
    @State private var showCommand = false

    init(name: String, test: MSCChannelTest, refreshing: Bool, onRefresh: @escaping () -> Void) {
        self.name = name
        self.test = test
        self.refreshing = refreshing
        self.onRefresh = onRefresh
    }

    var body: some View {
        MSCDialog(title: "Test av \(name)", width: 760, height: 680, onClose: { dismiss() }) {
            if let d = test.diagnosis {
                diagnosis(d)
            } else {
                MSCNote(test.error ?? "Ingen detaljer", tone: .red)
            }
        }
    }

    @ViewBuilder
    private func diagnosis(_ d: MSCLiveDiagnosis) -> some View {
        MSCNote(d.verdict ?? "", tone: d.ok == true ? .green : .red)
        if let t = test.transcoding, t.hwFallback == true || (t.hwAccel ?? "none") != "none" {
            MSCNote("Omkoding: " + (t.hwFallback == true ? "programvare (maskinvarekoding feilet – se Transkoding)" : "maskinvare (\(t.hwAccel ?? ""))"))
        }
        if let r = test.relay {
            let vpn = r.kind == "proxy" || r.kind == "wireguard"
            MSCNote("Hentet via \(vpn ? "VPN-utgangen" : "noden") «\(r.name ?? "")»\(r.countryName.map { " (\($0))" } ?? "") – kringkasteren ser \(vpn ? "VPN-adressen" : "nodens IP-adresse").")
        }
        box {
            meta(Text("\(d.source ?? "") · ") + mono(d.address ?? "") + Text(" · \(MSCFormat.ms(test.ms))"))
            steps(d.steps ?? [])
            if let variants = d.variants, !variants.isEmpty {
                MSCDiagTable(headers: ["Variant", "Bitrate", "Kodeker", "Lyd"], rows: variants.map { v in
                    MSCDiagTable.Row(cells: [
                        .init(text: v.audioOnly == true ? "bare lyd" : (v.resolution ?? "ukjent"), pill: v.chosen == true ? "valgt" : nil),
                        .init(text: MSCFormat.mbit(v.bandwidth), numeric: true),
                        .init(text: v.codecs ?? "", mono: true),
                        .init(text: v.separateAudio == true ? "eget spor" : "i varianten"),
                    ], chosen: v.chosen == true)
                })
            }
            if let key = d.key {
                MSCDiagTable(headers: ["Nøkkel (\(key.method ?? ""))", "Svar", "Byte"], rows: (key.attempts ?? []).map { a in
                    MSCDiagTable.Row(cells: [
                        .init(text: a.label ?? "", pill: a.ok == true && key.works == a.label ? "virker" : nil),
                        .init(text: a.status.map(String.init) ?? a.error ?? "feil", numeric: true),
                        .init(text: (a.status ?? 999) < 400 ? String(Int(a.bytes ?? 0)) : "–", numeric: true),
                    ], chosen: a.ok == true)
                })
                meta(Text("Nøkkelen: ") + mono(key.address ?? "") + Text(" · IV fra \(key.iv ?? "–")"))
            }
            if let p = d.playlist {
                let skj = (p.discontinuities ?? 0) > 0 ? " · \(p.discontinuities ?? 0) \(p.discontinuities == 1 ? "skjøt" : "skjøter")" : ""
                meta(Text("Medielisten: \(p.segments ?? 0) segmenter · \(p.type.map { "type \($0)" } ?? "vanlig direkte-liste") · sekvens fra \(p.mediaSequence ?? 0)\(skj)"))
            }
            if let disc = d.discontinuity {
                let n = disc.count ?? 0
                MSCDiagTable(headers: ["Reklameavbrudd (\(n) \(n == 1 ? "skjøt" : "skjøter"))", "Lengde", "Bilde", "Lyd"],
                             rows: (disc.parts ?? []).map { part in
                    let unknown = part.format == "ukjent"
                    let audio = (part.audio ?? []).joined(separator: ", ")
                    return MSCDiagTable.Row(cells: [
                        .init(text: "Del \((part.index ?? 0) + 1) · \(part.segments ?? 0) segm."),
                        .init(text: "\(Int((part.seconds ?? 0).rounded())) s", numeric: true),
                        .init(text: unknown ? "–" : (part.video ?? "mangler"), mono: true),
                        .init(text: unknown ? "–" : (audio.isEmpty ? "mangler" : audio), mono: true),
                    ], chosen: false)
                })
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    MacAPill(text: disc.differentCodecs == true ? "ulike kodeker i delene" : "samme kodeker i delene",
                             tone: disc.differentCodecs == true ? .amber : .green)
                    meta(Text("Reklamen ligger i strømmen og spilles som hos kanalen. Direkte avspilling tåler skjøtene; Jellyfin-tuneren har «Ignore DTS» på."))
                }
            }
            if let tracks = d.audioTracks, !tracks.isEmpty {
                meta(Text("Lydspor: " + tracks.map { "\($0.name ?? "")\($0.language.map { " (\($0))" } ?? "")\($0.chosen == true ? " – valgt" : "")" }.joined(separator: ", ")))
            }
        }
        if let direct = test.direct {
            MSCNote(direct.ok == true
                        ? "Direkte avspilling via Skjold: ja (\((direct.codecs ?? []).joined(separator: ", "))). Spillerne bruker den først og faller tilbake til Jellyfin hvis den feiler."
                        : "Direkte avspilling via Skjold: nei – \(direct.reason ?? "ukjent grunn"). Kanalen spilles gjennom Jellyfin.",
                    tone: direct.ok == true ? .green : .plain)
        }
        if let jf = test.jellyfin {
            jellyfin(jf)
        }
    }

    @ViewBuilder
    private func jellyfin(_ jf: MSCJellyfinCheck) -> some View {
        let full = jf.verdict != nil
        box {
            Text("Jellyfin-veien").font(.web(WebUI.fsSmall, .semibold))
            if full {
                let bad = jf.needsRefresh == true || (jf.ffmpeg != nil && jf.ffmpeg?.kind != "stopped")
                MSCNote(tone: bad ? .red : .green) {
                    Text(jf.verdict ?? "")
                } action: {
                    if jf.needsRefresh == true {
                        Button(refreshing ? "Oppdaterer …" : "Oppdater kanaler i Jellyfin", action: onRefresh)
                            .buttonStyle(.webSmall)
                            .disabled(refreshing)
                    }
                }
            }
            if let err = jf.error {
                MSCNote(err, tone: .red)
            }
            if full {
                VStack(alignment: .leading, spacing: 6) {
                    if let tuner = jf.tuner {
                        step(tuner.ok == true, "Tuneren", tuner.detail ?? "")
                    }
                    let hits = jf.hits
                    step(hits?.feed != nil, "Hentet fra Skjold",
                         "hovedlisten \(MSCFormat.when(hits?.feed)) · medielisten \(MSCFormat.when(hits?.media)) · nøkkelen \(MSCFormat.when(hits?.key))")
                    if let ff = jf.ffmpeg {
                        let kind = ff.inputKind ?? "ukjent"
                        step(kind == "skjold" && ff.kind == "stopped", "ffmpeg",
                             "\(MSCFormat.when(ff.at)) · leser fra \(mscInputKind[kind] ?? kind) · \(mscFfmpegKind[ff.kind ?? ""] ?? (ff.kind ?? ""))")
                    } else {
                        step(false, "ffmpeg", "ingen logg for kanalen i Jellyfin")
                    }
                }
            }
            if let ff = jf.ffmpeg {
                if let input = ff.input {
                    meta(Text("Inndata: ") + mono(input))
                }
                if let lines = ff.errorLines, !lines.isEmpty {
                    MSCLogBlock(text: lines.joined(separator: "\n"))
                }
                if let command = ff.command {
                    Button {
                        withAnimation(.easeOut(duration: 0.15)) { showCommand.toggle() }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 10, weight: .semibold))
                                .rotationEffect(.degrees(showCommand ? 90 : 0))
                            Text("Kommandoen (\(ff.name ?? "ffmpeg"))")
                        }
                        .font(.web(WebUI.fsCaption))
                        .foregroundStyle(WebUI.text2)
                        .contentShape(Rectangle())
                    }
                    .skjoldPlainButton()
                    if showCommand { MSCLogBlock(text: command) }
                }
            }
        }
    }

    private func box<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) { content() }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.fill))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }

    private func meta(_ text: Text) -> some View {
        text.font(.web(WebUI.fsCaption))
            .foregroundStyle(WebUI.text2)
            .fixedSize(horizontal: false, vertical: true)
            .textSelection(.enabled)
    }

    private func mono(_ s: String) -> Text {
        Text(s).font(.webMono(WebUI.fsCaption, medium: false))
    }

    private func steps(_ list: [MSCLiveDiagnosis.Step]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(list.enumerated()), id: \.offset) { _, s in
                step(s.ok == true, s.label ?? "", s.detail ?? "")
            }
        }
    }

    private func step(_ ok: Bool, _ label: String, _ detail: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            MacDot(tone: ok ? .green : .red).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 1 }
            (Text(label).font(.web(WebUI.fsSmall, .semibold)) + Text("  " + detail).foregroundStyle(WebUI.text2))
                .font(.web(WebUI.fsSmall))
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
        }
    }
}

/// `.ltv-diag__table`: liten tabell med overskrifter; den valgte raden er uthevet.
private struct MSCDiagTable: View {
    struct Cell {
        var text: String
        var pill: String? = nil
        var numeric = false
        var mono = false
    }
    struct Row {
        var cells: [Cell]
        var chosen: Bool
    }
    let headers: [String]
    let rows: [Row]

    var body: some View {
        Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 0) {
            GridRow {
                ForEach(Array(headers.enumerated()), id: \.offset) { _, h in
                    Text(h).font(.web(WebUI.fsCaption, .semibold)).foregroundStyle(WebUI.text3).padding(.vertical, 6)
                }
            }
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                Divider().overlay(WebUI.line)
                GridRow {
                    ForEach(Array(row.cells.enumerated()), id: \.offset) { _, cell in
                        HStack(spacing: 6) {
                            Text(cell.text)
                                .font(cell.mono ? .webMono(WebUI.fsCaption, medium: false) : .web(WebUI.fsCaption))
                                .foregroundStyle(row.chosen ? WebUI.text : WebUI.text2)
                                .monospacedDigit()
                                .textSelection(.enabled)
                            if let pill = cell.pill { MacAPill(text: pill, tone: .green) }
                        }
                        .padding(.vertical, 6)
                        .gridColumnAlignment(cell.numeric ? .trailing : .leading)
                    }
                }
            }
        }
    }
}

/// `.ltv-diag__log`: loggen i mono på mørk bunn.
private struct MSCLogBlock: View {
    let text: String

    var body: some View {
        ScrollView(.horizontal) {
            Text(text)
                .font(.webMono(WebUI.fsCaption, medium: false))
                .foregroundStyle(WebUI.text2)
                .textSelection(.enabled)
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(Color.black.opacity(0.35)))
    }
}

// MARK: - Legg til kanaler

/// De ferdige, lovlige gratiskanalene i grupper (Norge, Sverige, Danmark, nyheter, Pluto …). Velg flere og legg dem til.
struct MSCPresetPickerSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.dismiss) private var dismiss
    let onAdded: (MSCLiveOverview) -> Void
    @State private var list: MSCPresetList?
    @State private var error: String?
    @State private var chosen: Set<String> = []
    @State private var saving = false

    init(onAdded: @escaping (MSCLiveOverview) -> Void) {
        self.onAdded = onAdded
    }

    var body: some View {
        MSCDialog(title: "Legg til kanaler", width: 820, height: 720, onClose: { dismiss() }) {
            MSCNote("Bare strømmer som kanalene selv tilbyr gratis. Offentlige kringkastere er sperret til sitt eget land – NRK virker i Norge, SVT i Sverige og DR i Danmark (eller via en Skjold-node i landet eller en VPN-utgang, se «Utganger: Skjold-noder og VPN»). Pluto TV er gratis med reklame, og utvalget følger landet. Til privat bruk.")
            if let error {
                WebErrorState(message: error) { Task { await load() } }
            } else if list == nil {
                WebLoader()
            }
            ForEach(list?.groups ?? []) { g in
                group(g)
            }
        } footer: {
            Button("Avbryt") { dismiss() }.buttonStyle(.webGhost)
            Button(saving ? "Legger til …" : chosen.isEmpty ? "Velg kanaler" : "Legg til \(chosen.count)") { add() }
                .buttonStyle(.webPrimary)
                .disabled(chosen.isEmpty || saving)
                .keyboardShortcut(.defaultAction)
        }
        .task { await load() }
    }

    private func load() async {
        do {
            list = try await model.api.mscLivePresets()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func add() {
        saving = true
        let ids = Array(chosen)
        Task {
            defer { saving = false }
            do {
                let overview = try await model.api.mscLiveAddPresets(ids)
                router.show("\(ids.count) \(ids.count == 1 ? "kanal" : "kanaler") lagt til – Jellyfin henter dem nå", tone: .success)
                onAdded(overview)
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    private func group(_ g: MSCPresetList.Group) -> some View {
        let channels = g.channels ?? []
        return VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(g.label).font(.web(WebUI.fsHeadline, .semibold))
                if let note = g.note {
                    Text(note).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, 4)
            VStack(alignment: .leading, spacing: 0) {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 240), spacing: 8)], spacing: 8) {
                    ForEach(channels) { p in
                        MSCPresetTile(preset: p, on: chosen.contains(p.id)) {
                            if chosen.contains(p.id) { chosen.remove(p.id) } else { chosen.insert(p.id) }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 16)
                Rectangle().fill(WebUI.line).frame(height: 1)
                MacSettingsFlow(spacing: 4) {
                    Text("Kilder:").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                    ForEach(Array(channels.enumerated()), id: \.element.id) { index, p in
                        HStack(spacing: 4) {
                            if let url = p.sourceUrl.flatMap(URL.init(string:)) {
                                Link(p.name, destination: url).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.accent)
                            } else {
                                Text(p.name).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                            }
                            if index < channels.count - 1 {
                                Text("·").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3)
                            }
                        }
                    }
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 14)
            }
            .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
        }
    }
}

/// `.ltv-preset`: kanalbrikken, navnet, «nr. 1 · Norge · barn · tablå» og en hake når den er valgt.
private struct MSCPresetTile: View {
    let preset: MSCPreset
    let on: Bool
    let toggle: () -> Void
    @State private var hovering = false

    var body: some View {
        let added = preset.added == true
        let shape = RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
        let meta = [added ? "lagt til" : "nr. \(preset.number ?? 0)", preset.geoLabel, preset.kids == true ? "barn" : nil,
                    preset.guideNote ?? "tablå"].compactMap { $0 }.joined(separator: " · ")
        Button(action: toggle) {
            HStack(spacing: 10) {
                MSCChannelChip(name: preset.name, color: preset.color, size: 30, radius: 6)
                VStack(alignment: .leading, spacing: 2) {
                    Text(preset.name).font(.web(WebUI.fsControl, .semibold)).foregroundStyle(WebUI.text).lineLimit(1)
                    Text(meta).font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3).lineLimit(2)
                }
                Spacer(minLength: 0)
                Text(on ? "✓" : "").font(.web(WebUI.fsControl, .bold)).foregroundStyle(WebUI.accentLight)
            }
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(shape.fill(on ? WebUI.accentBase.opacity(0.1) : Color.white.opacity(hovering && !added ? 0.07 : 0.04)))
            .overlay(shape.strokeBorder(on ? WebUI.accentLight.opacity(0.55) : Color.white.opacity(0.06), lineWidth: 1))
            .contentShape(shape)
        }
        .skjoldPlainButton()
        .disabled(added)
        .opacity(added ? 0.6 : 1)
        .onHover { hovering = $0 }
        .help(preset.termsNote ?? "")
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

// MARK: - Egen kilde

/// En M3U-spilleliste (og eventuelt XMLTV) du har lov til å bruke.
struct MSCOwnSourceSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.dismiss) private var dismiss
    let onAdded: (MSCLiveOverview) -> Void
    @State private var name = ""
    @State private var m3u = ""
    private struct Tuner: Decodable { let name, url: String }
    private struct ResultCount: Decodable { let count: Int }
    @State private var tuners: [Tuner] = []
    @State private var note = ""
    @State private var xmltv = ""
    @State private var ua = ""
    @State private var err: String?
    @State private var saving = false

    init(onAdded: @escaping (MSCLiveOverview) -> Void) {
        self.onAdded = onAdded
    }

    private var ready: Bool {
        !name.trimmingCharacters(in: .whitespaces).isEmpty && !m3u.trimmingCharacters(in: .whitespaces).isEmpty
    }

    var body: some View {
        MSCDialog(title: "Egen kilde", width: 560, height: 730, onClose: { dismiss() }) {
            MSCNote("Bruk bare kilder du har lov til å bruke. Innsamlede lister med betal-TV-kanaler er ikke lovlige.", tone: .amber)
            HStack {
                Button("Finn nettverkstunere") {
                    saving = true
                    err = nil
                    note = ""
                    Task {
                        defer { saving = false }
                        do {
                            tuners = try await model.api.get("/api/admin/livetv/tuners")
                            if tuners.isEmpty { note = "Ingen tunere funnet. Oppgi full adresse til lineup.json nedenfor." }
                        } catch { err = error.localizedDescription }
                    }
                }.disabled(saving)
                ForEach(tuners, id: \.url) { tuner in
                    Button(tuner.name) { name = tuner.name; m3u = tuner.url; note = "" }
                }
            }
            if !note.isEmpty { Text(note) }
            WebFieldGroup(label: "Navn") {
                WebTextField(label: "Navn", text: $name, prompt: "TV-boksen", width: nil)
            }
            WebFieldGroup(label: "M3U eller tuner", hint: "Adresse til spilleliste eller tunerens lineup.json.") {
                WebTextField(label: "M3U-adresse", text: $m3u, prompt: "http://192.168.1.20:8080/kanaler.m3u",
                             invalid: err?.contains("M3U") == true, width: nil, mono: true)
            }
            WebFieldGroup(label: "XMLTV-adresse (valgfri)", hint: "Programoversikten. Kanal-id-ene må stemme med tvg-id i spillelisten.") {
                WebTextField(label: "XMLTV-adresse", text: $xmltv, prompt: "http://tv.eksempel.no/guide.xml",
                             invalid: err?.contains("XMLTV") == true, width: nil, mono: true)
            }
            WebFieldGroup(label: "Brukeragent (valgfri)", hint: "Noen kilder krever en bestemt User-Agent.") {
                WebTextField(label: "Brukeragent", text: $ua, prompt: "Mozilla/5.0 …", width: nil, mono: true)
            }
            if let err {
                MSCNote(err, tone: .red)
            }
        } footer: {
            Button("Avbryt") { dismiss() }.buttonStyle(.webGhost)
            Button("Test tilkobling") {
                saving = true
                err = nil
                note = ""
                Task {
                    defer { saving = false }
                    do {
                        let result: ResultCount = try await model.api.send("POST", "/api/admin/livetv/sources/test",
                            body: ["m3uUrl": m3u.trimmingCharacters(in: .whitespaces), "userAgent": ua])
                        note = "Fant \(result.count) kanaler."
                    } catch { err = error.localizedDescription }
                }
            }.disabled(saving || m3u.isEmpty)
            Button(saving ? "Leser spillelisten …" : "Legg til") { save() }
                .buttonStyle(.webPrimary)
                .disabled(!ready || saving)
                .keyboardShortcut(.defaultAction)
        }
    }

    private func save() {
        saving = true
        err = nil
        var body: [String: MSCJSON] = [
            "name": .string(name.trimmingCharacters(in: .whitespaces)),
            "m3uUrl": .string(m3u.trimmingCharacters(in: .whitespaces)),
        ]
        let x = xmltv.trimmingCharacters(in: .whitespaces)
        let agent = ua.trimmingCharacters(in: .whitespaces)
        if !x.isEmpty { body["xmltvUrl"] = .string(x) }
        if !agent.isEmpty { body["userAgent"] = .string(agent) }
        Task {
            defer { saving = false }
            do {
                let overview = try await model.api.mscLiveAddSource(body)
                router.show("Kilden er lagt til", tone: .success)
                onAdded(overview)
            } catch {
                err = error.localizedDescription
            }
        }
    }
}
#endif
