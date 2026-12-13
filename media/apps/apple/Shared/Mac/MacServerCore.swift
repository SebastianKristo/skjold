#if os(macOS)
import SwiftUI
import AppKit

// Serverinnstillingene i Mac-appen, laget på nytt i Swift etter webklienten (web/src/pages/settings/ServerPages.tsx,
// UsersPage.tsx, DownloadersPage.tsx, felles UI i ui.tsx): samme innhold, rekkefølge, tekster, valg og oppførsel.
// Denne filen har det sidene deler (serverskjemaet mot /api/settings, systeminformasjonen, radene, merknadene og
// formateringen) og siden «Generelt». De andre sidene ligger i MacServerCore*.swift. Alle typene har prefikset MSA.

// MARK: - JSON-verdier

/// En verdi i `/api/settings`. Skjemaet holder alle nøklene serveren sender, og sender bare de endrede tilbake
/// (som `useSettingsForm` på web), så valg appen ikke kjenner blir stående urørt.
enum MSAValue: Codable, Equatable, Sendable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case null
    case array([MSAValue])
    case object([String: MSAValue])

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() {
            self = .null
        } else if let b = try? c.decode(Bool.self) {
            self = .bool(b)
        } else if let n = try? c.decode(Double.self) {
            self = .number(n)
        } else if let s = try? c.decode(String.self) {
            self = .string(s)
        } else if let a = try? c.decode([MSAValue].self) {
            self = .array(a)
        } else if let o = try? c.decode([String: MSAValue].self) {
            self = .object(o)
        } else {
            self = .null
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let v): try c.encode(v)
        case .number(let v):
            if v.rounded() == v, abs(v) < 1e15 { try c.encode(Int(v)) } else { try c.encode(v) }
        case .bool(let v): try c.encode(v)
        case .null: try c.encodeNil()
        case .array(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        }
    }

    var stringValue: String? {
        switch self {
        case .string(let s): s
        case .number(let n): n.rounded() == n ? String(Int(n)) : String(n)
        default: nil
        }
    }

    var doubleValue: Double? {
        switch self {
        case .number(let n): n
        case .string(let s): Double(s)
        case .bool(let b): b ? 1 : 0
        default: nil
        }
    }

    var boolValue: Bool? {
        switch self {
        case .bool(let b): b
        case .number(let n): n != 0
        default: nil
        }
    }
}

// MARK: - API

/// `GET /api/admin/system` (systeminformasjon, motor, ffmpeg). Alle felt er valgfrie, så eldre servere ikke krasjer.
struct MSASystem: Decodable, Sendable {
    struct Capabilities: Decodable, Sendable {
        struct ToneMap: Decodable, Sendable { var zscale: Bool?; var bt2390: Bool?; var gpu: Bool?; var cpu: Bool? }
        /// Egen ffmpeg for omkoding (Silo FFmpeg i Docker-imaget).
        struct TranscodeFfmpeg: Decodable, Sendable { var version: String?; var silo: Bool? }
        var ready: Bool?
        var ffmpegVersion: String?
        var toneMap: ToneMap?
        var transcodeFfmpeg: TranscodeFfmpeg?
        var encoders: [String: Bool]?
        var hwaccels: [String]?
        var renderDevices: [String]?
    }
    struct Engine: Decodable, Sendable {
        var mode: String?
        var ready: Bool?
        var version: String?
        var managed: Bool?
        var error: String?
    }
    struct JellyfinSync: Decodable, Sendable {
        var at: String?
        var ok: Bool?
        var error: String?
    }
    struct HwFallback: Decodable, Sendable {
        var reason: String?
        var since: String?
    }
    struct Database: Decodable, Sendable {
        var ok: Bool?
        var pingMs: Double?
        var sizeBytes: Double?
    }

    var version: String?
    var sha: String?
    var node: String?
    var platform: String?
    var uptimeSec: Double?
    var dataDir: String?
    var capabilities: Capabilities?
    var engine: Engine?
    var jellyfinSync: JellyfinSync?
    var hwFallback: HwFallback?
    var db: Database?
}

/// `POST /api/admin/system/check-update`
struct MSAUpdateCheck: Decodable, Sendable {
    var checked: Bool?
    var latest: String?
    var current: String?
    var updateAvailable: Bool?
    var message: String?
}

extension APIClient {
    func msaSettings() async throws -> [String: MSAValue] {
        try await get("/api/settings")
    }

    func msaPatchSettings(_ patch: [String: MSAValue]) async throws -> [String: MSAValue] {
        try await send("PATCH", "/api/settings", body: patch)
    }

    func msaSystem() async throws -> MSASystem {
        try await get("/api/admin/system")
    }

    func msaCheckUpdate() async throws -> MSAUpdateCheck {
        try await send("POST", "/api/admin/system/check-update")
    }
}

// MARK: - Serverskjemaet (useSettingsForm)

/// Utkastet til serverinnstillingene: endringene vises i lagrelinjen og sendes først ved «Lagre endringer».
/// Hemmeligheter (API-nøkler, klienthemmeligheten) sendes bare når de er skrevet inn.
@MainActor
@Observable
final class MSASettingsForm: MacDraftForm {
    private(set) var base: [String: MSAValue]?
    private(set) var draft: [String: MSAValue] = [:]
    private(set) var isSaving = false
    private(set) var loadError: String?
    /// Kalles etter en vellykket lagring med nøklene som ble sendt.
    @ObservationIgnored var onSaved: (([String]) async -> Void)?
    private let model: AppModel
    private let router: MacRouter

    init(model: AppModel, router: MacRouter) {
        self.model = model
        self.router = router
    }

    var loaded: Bool { base != nil }

    var dirtyKeys: [String] {
        guard let base else { return [] }
        return draft.keys.sorted().filter { key in
            guard let new = draft[key] else { return false }
            if let old = base[key] { return old != new }
            // Et tomt felt for en nøkkel serveren ikke sendte (hemmeligheter) er ingen endring.
            if case .string(let s) = new, s.isEmpty { return false }
            return true
        }
    }

    var isDirty: Bool { !dirtyKeys.isEmpty }

    func load() async {
        do {
            base = try await model.api.msaSettings()
            loadError = nil
        } catch is CancellationError {
        } catch {
            loadError = error.localizedDescription
        }
    }

    // MARK: Verdier

    func value(_ key: String) -> MSAValue? { draft[key] ?? base?[key] }
    func string(_ key: String) -> String { value(key)?.stringValue ?? "" }
    func bool(_ key: String) -> Bool { value(key)?.boolValue ?? false }
    func int(_ key: String, _ fallback: Int = 0) -> Int { value(key)?.doubleValue.map { Int($0) } ?? fallback }
    func set(_ key: String, _ value: MSAValue) { draft[key] = value }

    func text(_ key: String) -> Binding<String> {
        Binding(get: { self.string(key) }, set: { self.set(key, .string($0)) })
    }

    func toggle(_ key: String) -> Binding<Bool> {
        Binding(get: { self.bool(key) }, set: { self.set(key, .bool($0)) })
    }

    func number(_ key: String, _ fallback: Int = 0) -> Binding<Int> {
        Binding(get: { self.int(key, fallback) }, set: { self.set(key, .number(Double($0))) })
    }

    // MARK: Lagring

    func save() async {
        let keys = dirtyKeys
        guard !keys.isEmpty else { return }
        var patch: [String: MSAValue] = [:]
        for key in keys { patch[key] = draft[key] }
        isSaving = true
        defer { isSaving = false }
        do {
            let next = try await model.api.msaPatchSettings(patch)
            if next.count > 3 {
                base = next
            } else if let fresh = try? await model.api.msaSettings() {
                base = fresh
            }
            draft = [:]
            router.show("Endringene er lagret", tone: .success)
            await onSaved?(keys)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    func discard() {
        draft = [:]
        router.show("Endringene er forkastet")
    }
}

/// `FormBody`: lasting eller feil, så sidens seksjoner (koblet til lagrelinjen).
struct MSAFormBody<Content: View>: View {
    let form: MSASettingsForm?
    @ViewBuilder var content: (MSASettingsForm) -> Content

    var body: some View {
        if let form, form.loaded {
            VStack(alignment: .leading, spacing: 32) {
                content(form)
            }
            .macDraftForm(form)
        } else if let form, let error = form.loadError {
            MSAErrorBox(message: error) { Task { await form.load() } }
        } else {
            WebLoader()
        }
    }
}

/// Motoren: «jellyfin» i skjemaet, ellers det serveren melder.
@MainActor
func msaUsesJellyfin(_ form: MSASettingsForm?, _ sys: MSASystem?) -> Bool {
    let mode = form?.string("engineMode") ?? ""
    return (mode.isEmpty ? sys?.engine?.mode : mode) == "jellyfin"
}

// MARK: - Byggeklosser (Section, Row, Note, Disclosure …)

/// `Section` med egen overskrift: beskrivelse som tekst (kan ha lenker) og hva som helst til høyre (`aside`).
struct MSASection<Aside: View, Content: View>: View {
    var title: String? = nil
    var description: Text? = nil
    @ViewBuilder var aside: Aside
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    if let title {
                        Text(title).font(.web(WebUI.fsSmall, .semibold)).tracking(0.3).foregroundStyle(WebUI.text2)
                    }
                    if let description {
                        description
                            .font(.web(WebUI.fsSmall))
                            .foregroundStyle(WebUI.text3)
                            .tint(WebUI.accent)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 8)
                aside
            }
            .padding(.horizontal, 4)
            MacSettingsGroup { content }
        }
    }
}

extension MSASection where Aside == EmptyView {
    init(title: String? = nil, description: Text? = nil, @ViewBuilder content: () -> Content) {
        self.init(title: title, description: description, aside: { EmptyView() }, content: content)
    }
}

/// `Row` med egne visninger for etiketten og hjelpeteksten. `stack` = kontrollen under teksten (brede felt).
struct MSARow<Label: View, Help: View, Control: View>: View {
    var stack = false
    var disabledReason: String? = nil
    @ViewBuilder var label: Label
    @ViewBuilder var help: Help
    @ViewBuilder var control: Control

    var body: some View {
        Group {
            if stack {
                VStack(alignment: .leading, spacing: 12) {
                    text
                    HStack(spacing: 8) { control }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                HStack(alignment: .center, spacing: 24) {
                    text
                    Spacer(minLength: 0)
                    HStack(spacing: 8) { control }
                }
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(minHeight: 64)
    }

    private var text: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) { label }
                .font(.web(WebUI.fsBody, .medium))
            help
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
            if let disabledReason {
                SwiftUI.Label(disabledReason, systemImage: "info.circle")
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.warning)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 4)
            }
        }
        .opacity(disabledReason == nil ? 1 : 0.55)
    }
}

extension MSARow where Label == Text, Help == MSAHelpText {
    init(_ title: String, help: String? = nil, error: String? = nil, stack: Bool = false, disabledReason: String? = nil,
         @ViewBuilder control: () -> Control) {
        self.init(stack: stack, disabledReason: disabledReason,
                  label: { Text(title) }, help: { MSAHelpText(text: help, error: error) }, control: control)
    }
}

extension MSARow where Label == Text, Help == MSAHelpText, Control == EmptyView {
    init(_ title: String, help: String? = nil, error: String? = nil) {
        self.init(title, help: help, error: error) { EmptyView() }
    }
}

/// Hjelpeteksten under etiketten (og en rød feillinje).
struct MSAHelpText: View {
    let text: String?
    var error: String? = nil

    var body: some View {
        if let text, !text.isEmpty {
            Text(text)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
        }
        if let error, !error.isEmpty {
            Text(error)
                .foregroundStyle(WebUI.danger)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// `Note` (`.anote`): ikon, tekst og en valgfri knapp. `inRow` = med radens luft rundt (som `.arow > .anote`).
struct MSANote<Action: View>: View {
    enum Tone { case info, amber, red, green }
    var tone: Tone = .info
    var inRow = true
    let text: Text
    @ViewBuilder var action: Action

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(color)
            text
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(tone == .red ? WebUI.text : WebUI.text2)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .textSelection(.enabled)
            action
        }
        .padding(.horizontal, inRow ? 24 : 0)
        .padding(.vertical, inRow ? 16 : 0)
    }

    private var icon: String {
        switch tone {
        case .green: "checkmark.circle"
        case .info: "info.circle"
        default: "exclamationmark.triangle"
        }
    }

    private var color: Color {
        switch tone {
        case .info: WebUI.info
        case .amber: WebUI.warning
        case .red: WebUI.danger
        case .green: WebUI.success
        }
    }
}

extension MSANote where Action == EmptyView {
    init(tone: Tone = .info, inRow: Bool = true, text: Text) {
        self.init(tone: tone, inRow: inRow, text: text) { EmptyView() }
    }
}

/// `Disclosure` (`.sdisc`): en seksjon som foldes ut, med tittel, forklaring og pil.
struct MSADisclosure<Content: View>: View {
    let title: String
    var description: String? = nil
    @ViewBuilder var content: Content
    @State private var open = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(.easeOut(duration: 0.18)) { open.toggle() }
            } label: {
                HStack(spacing: 16) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(title).font(.web(WebUI.fsBody, .medium)).foregroundStyle(WebUI.text)
                        if let description {
                            Text(description)
                                .font(.web(WebUI.fsSmall))
                                .foregroundStyle(WebUI.text2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(WebUI.text3)
                        .rotationEffect(.degrees(open ? 180 : 0))
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 18)
                .contentShape(Rectangle())
            }
            .skjoldPlainButton()
            .accessibilityValue(open ? "Åpen" : "Lukket")
            if open {
                content
                    .padding(.horizontal, 16)
                    .padding(.bottom, 16)
            }
        }
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(Color.white.opacity(0.015)))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// «Vis avanserte innstillinger» øverst til høyre på sider med avanserte rader (`.spage__adv`).
struct MSAAdvancedToggle: View {
    @Binding var isOn: Bool

    var body: some View {
        HStack(spacing: 12) {
            Text("Vis avanserte innstillinger")
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
            WebSwitch(isOn: $isOn, label: "Vis avanserte innstillinger")
        }
        .padding(.leading, 14)
        .padding(.trailing, 6)
        .frame(height: 36)
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// `ErrorBox`: «Kunne ikke laste» med feilen og «Prøv igjen».
struct MSAErrorBox: View {
    let message: String
    var retry: (() -> Void)? = nil

    var body: some View {
        MacSettingsGroup {
            VStack(spacing: 6) {
                Text("Kunne ikke laste").font(.web(WebUI.fsBody, .semibold))
                Text(message).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).multilineTextAlignment(.center)
                if let retry {
                    Button("Prøv igjen", action: retry).buttonStyle(.webSmall).padding(.top, 6)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 28)
            .padding(.horizontal, 20)
        }
    }
}

/// Adresse i mono i en liten boks (`.scopy`), som kan merkes og kopieres.
struct MSACopyText: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.webMono(WebUI.fsSmall))
            .foregroundStyle(WebUI.text)
            .textSelection(.enabled)
            .lineLimit(2)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface2))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// `.apill` med et lite ikon foran (f.eks. «Skjold» med skjold).
struct MSAPill: View {
    let text: String
    var systemImage: String? = nil
    var tone: MacAPill.Tone = .plain

    var body: some View {
        HStack(spacing: 4) {
            if let systemImage { Image(systemName: systemImage).font(.system(size: 10, weight: .semibold)) }
            Text(text)
        }
        .font(.web(WebUI.fsCaption, .medium))
        .lineLimit(1)
        .foregroundStyle(foreground)
        .padding(.horizontal, 9)
        .frame(height: 22)
        .background(Capsule().fill(background))
    }

    private var foreground: Color {
        switch tone {
        case .plain: WebUI.text2
        case .gold: WebUI.accentLight
        case .green: WebUI.success
        case .amber: WebUI.warning
        case .red: WebUI.danger
        case .blue: WebUI.info
        }
    }

    private var background: Color {
        switch tone {
        case .plain: WebUI.fill
        case .gold: WebUI.accentBase.opacity(0.14)
        case .green: WebUI.success.opacity(0.12)
        case .amber: WebUI.warning.opacity(0.14)
        case .red: WebUI.danger.opacity(0.13)
        case .blue: WebUI.info.opacity(0.13)
        }
    }
}

// MARK: - Skjemakontroller

/// Et valg i `MSASelect`: med grå hint til høyre og avslått (som `SelectOption` på web).
struct MSAOption<Value: Hashable> {
    let value: Value
    let label: String
    var hint: String? = nil
    var disabled = false
}

/// Nedtrekket fra web (`.aselect`) med hint og avslåtte valg i menyen.
struct MSASelect<Value: Hashable>: View {
    let label: String
    @Binding var value: Value
    let options: [MSAOption<Value>]
    var minWidth: CGFloat = 220
    @State private var hovering = false
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        MacWebMenu {
            for option in options {
                MacMenuItem(option.label, hint: option.hint, checked: option.value == value, disabled: option.disabled) {
                    value = option.value
                }
            }
        } label: {
            HStack(spacing: 12) {
                Text(options.first { $0.value == value }?.label ?? "")
                    .font(.web(WebUI.fsControl))
                    .foregroundStyle(WebUI.text)
                    .lineLimit(1)
                Spacer(minLength: 0)
                Image(systemName: "chevron.down")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(WebUI.accentBase)
            }
            .padding(.leading, 14)
            .padding(.trailing, 12)
            .frame(minWidth: minWidth)
            .frame(height: 38)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface3))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
                .strokeBorder(hovering ? Color.white.opacity(0.22) : WebUI.lineStrong, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .fixedSize()
        .onHover { hovering = $0 && isEnabled }
        .opacity(isEnabled ? 1 : 0.45)
        .accessibilityLabel(label)
        .help(label)
    }
}

/// `TextField` fra web (`.afield`): med tekst foran og bak (`prefix`/`suffix`), hemmelig med øye, «lagret»-hint og
/// rød ramme. `width: nil` = fyller bredden (`wide`).
struct MSAField: View {
    let label: String
    @Binding var text: String
    var prompt: String? = nil
    var mono = false
    var secret = false
    /// En hemmelighet er lagret: tomt felt viser «•••••••• lagret».
    var saved = false
    var invalid = false
    var width: CGFloat? = 280
    var prefix: String? = nil
    var suffix: String? = nil
    var maxLength: Int? = nil
    var onSubmit: (() -> Void)? = nil
    @FocusState private var focused: Bool
    @State private var reveal = false
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        HStack(spacing: 0) {
            if let prefix { affix(prefix).padding(.leading, 12) }
            Group {
                if secret && !reveal {
                    SecureField(label, text: limited, prompt: promptText)
                } else {
                    TextField(label, text: limited, prompt: promptText)
                }
            }
            .textFieldStyle(.plain)
            .labelsHidden()
            .autocorrectionDisabled()
            .font(mono || secret ? .webMono(WebUI.fsSmall) : .web(WebUI.fsControl))
            .foregroundStyle(WebUI.text)
            .focused($focused)
            .onSubmit { onSubmit?() }
            .padding(.leading, prefix == nil ? 12 : 2)
            .padding(.trailing, suffix == nil ? 12 : 2)
            if let suffix { affix(suffix).padding(.trailing, 12) }
            if secret && !text.isEmpty {
                Button { reveal.toggle() } label: {
                    Image(systemName: reveal ? "eye.slash" : "eye")
                        .font(.system(size: 13))
                        .foregroundStyle(WebUI.text3)
                        .frame(width: 34, height: 38)
                        .contentShape(Rectangle())
                }
                .skjoldPlainButton()
                .help(reveal ? "Skjul" : "Vis")
            }
        }
        .frame(height: 38)
        .frame(width: width)
        .frame(maxWidth: width == nil ? .infinity : nil)
        .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface3))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(border, lineWidth: 1))
        .background(
            RoundedRectangle(cornerRadius: WebUI.rMD + 3, style: .continuous)
                .stroke(ring, lineWidth: 3)
                .padding(-2)
        )
        .opacity(isEnabled ? 1 : 0.5)
        .animation(.easeOut(duration: 0.15), value: focused)
        .accessibilityLabel(label)
    }

    private var limited: Binding<String> {
        Binding(get: { text }, set: { new in
            if let maxLength, new.count > maxLength { text = String(new.prefix(maxLength)) } else { text = new }
        })
    }

    private func affix(_ value: String) -> some View {
        Text(value)
            .font(.webMono(WebUI.fsSmall))
            .foregroundStyle(WebUI.text3)
            .lineLimit(1)
            .fixedSize()
    }

    private var promptText: Text? {
        let shown = saved && text.isEmpty ? "•••••••• lagret" : prompt
        return shown.map { Text($0).foregroundStyle(WebUI.text3) }
    }

    private var border: Color {
        if invalid { return WebUI.danger }
        return focused ? WebUI.accentBase : WebUI.lineStrong
    }

    private var ring: Color {
        if invalid { return WebUI.danger.opacity(0.14) }
        return focused ? WebUI.accentBase.opacity(0.14) : .clear
    }
}

/// `NumberField`: tall i mono med enhet bak; verdien holdes innenfor grensene når feltet forlates.
struct MSANumberField: View {
    let label: String
    @Binding var value: Int
    var range: ClosedRange<Int> = 0...Int.max
    var unit: String? = nil
    @State private var text = ""
    @FocusState private var focused: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        HStack(spacing: 0) {
            TextField(label, text: $text)
                .textFieldStyle(.plain)
                .labelsHidden()
                .font(.webMono(WebUI.fsSmall))
                .foregroundStyle(WebUI.text)
                .focused($focused)
                .onSubmit { commit() }
                .padding(.horizontal, 12)
            if let unit {
                Text(unit)
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text3)
                    .fixedSize()
                    .padding(.trailing, 12)
            }
        }
        .frame(width: unit == nil ? 96 : 170, height: 38)
        .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface3))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
            .strokeBorder(focused ? WebUI.accentBase : WebUI.lineStrong, lineWidth: 1))
        .opacity(isEnabled ? 1 : 0.5)
        .accessibilityLabel(label)
        .onAppear { text = String(value) }
        .onChange(of: value) { _, new in
            if Int(text.trimmingCharacters(in: .whitespaces)) != new { text = String(new) }
        }
        .onChange(of: text) { _, new in
            if let n = Int(new.trimmingCharacters(in: .whitespaces)), n != value { value = n }
        }
        .onChange(of: focused) { _, isFocused in
            if !isFocused { commit() }
        }
    }

    private func commit() {
        let n = Int(text.trimmingCharacters(in: .whitespaces)) ?? value
        let clamped = min(max(n, range.lowerBound), range.upperBound)
        text = String(clamped)
        if clamped != value { value = clamped }
    }
}

// MARK: - Formatering (fmtBytes, fmtDuration, formatDateTime)

enum MSAFormat {
    private static let number: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.numberStyle = .decimal
        return f
    }()

    private static let dayMonth: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.setLocalizedDateFormatFromTemplate("dMMM")
        return f
    }()

    private static let time: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = "HH:mm"
        return f
    }()

    /// 1 000-trinn som på web: «1,2 GB».
    static func bytes(_ n: Double?, digits: Int = 1) -> String {
        guard let n else { return "–" }
        let units = ["B", "KB", "MB", "GB", "TB", "PB"]
        var i = 0
        var v = n
        while v >= 1000 && i < units.count - 1 {
            v /= 1000
            i += 1
        }
        number.maximumFractionDigits = i > 0 ? digits : 0
        return "\(number.string(from: NSNumber(value: v)) ?? String(v)) \(units[i])"
    }

    /// «3 t 12 min», «2 d 4 t».
    static func duration(_ sec: Double?) -> String {
        guard let sec, sec.isFinite else { return "–" }
        let s = max(0, Int(sec.rounded()))
        let h = s / 3600
        let m = (s % 3600) / 60
        if h >= 24 { return "\(h / 24) d \(h % 24) t" }
        if h > 0 { return "\(h) t \(m) min" }
        if m > 0 { return "\(m) min" }
        return "\(s) s"
    }

    /// «13. des. 14:05» (formatDateTime på web).
    static func dateTime(_ iso: String?) -> String {
        guard let iso, let date = MacRelative.parse(iso) else { return "–" }
        return "\(dayMonth.string(from: date)) \(time.string(from: date))"
    }

    static func decimal(_ value: Double, digits: Int) -> String {
        number.maximumFractionDigits = digits
        number.minimumFractionDigits = digits
        defer { number.minimumFractionDigits = 0 }
        return number.string(from: NSNumber(value: value)) ?? String(value)
    }

    /// Tallvalg til et nedtrekk («Ubegrenset», 1, 2, 3 …).
    static func counts(_ range: ClosedRange<Int>, zero: String? = nil, suffix: String = "") -> [(value: Int, label: String)] {
        var out: [(value: Int, label: String)] = []
        if let zero { out.append((value: 0, label: zero)) }
        for n in range { out.append((value: n, label: "\(n)\(suffix)")) }
        return out
    }

    static func values(_ list: [Int], suffix: String = "", zero: String? = nil) -> [(value: Int, label: String)] {
        var out: [(value: Int, label: String)] = []
        if let zero { out.append((value: 0, label: zero)) }
        for n in list { out.append((value: n, label: "\(n)\(suffix)")) }
        return out
    }

    /// Klokkeslettet for en hel time («02:00»).
    static func hour(_ h: Int) -> String {
        String(format: "%02d:00", h)
    }
}

/// Legger tekst på utklippstavlen og sier fra (som `navigator.clipboard.writeText` på web).
@MainActor
func msaCopy(_ text: String, router: MacRouter) {
    let board = NSPasteboard.general
    board.clearContents()
    if board.setString(text, forType: .string) {
        router.show("Adressen er kopiert", tone: .success)
    } else {
        router.show("Kunne ikke kopiere – merk og kopier manuelt", tone: .error)
    }
}

// MARK: - Server › Generelt

/// Metadataspråkene (web/src/pages/settings/langs.ts).
enum MSALangs {
    static let all: [(value: String, label: String)] = [
        ("nb-NO", "Norsk bokmål"), ("nn-NO", "Norsk nynorsk"), ("sv-SE", "Svensk"), ("da-DK", "Dansk"), ("fi-FI", "Finsk"),
        ("en-US", "Engelsk (USA)"), ("en-GB", "Engelsk (Storbritannia)"), ("de-DE", "Tysk"), ("fr-FR", "Fransk"),
        ("es-ES", "Spansk"), ("it-IT", "Italiensk"), ("nl-NL", "Nederlandsk"), ("pl-PL", "Polsk"), ("ja-JP", "Japansk"),
    ]

    /// Listen, med dagens verdi til slutt når den ikke er blant språkene.
    static func options(including current: String) -> [(value: String, label: String)] {
        all.contains(where: { $0.value == current }) ? all : all + [(value: current, label: current)]
    }
}

/// Server › Generelt (`ServerGeneralPage`): navnet, oppsettveiviseren, metadataspråket, versjonen og systeminformasjonen.
struct MSAGeneralPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var form: MSASettingsForm?
    @State private var sys: MSASystem?
    @State private var updateText: String?
    @State private var updateTone: MacAPill.Tone?
    @State private var checking = false

    var body: some View {
        MacSettingsPageLayout(page: .server) {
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
    }

    @ViewBuilder
    private func sections(_ form: MSASettingsForm) -> some View {
        let languages = MSALangs.options(including: form.string("metadataLanguage"))
        MacSettingsGroup(title: "Server") {
            MacSettingsRow(title: "Servernavn", detail: "Vises i appene og ved innlogging.") {
                WebTextField(label: "Servernavn", text: form.text("serverName"))
            }
            if model.isAdmin && !model.isDemo {
                // «Kjør veiviseren» åpner oppsettveiviseren i Mac-appen (Mac/MacSetupWizard.swift)
                MacSettingsRow(title: "Oppsettveiviseren",
                               detail: "Gå gjennom førstegangsoppsettet på nytt: server, avspilling, biblioteker, undertekster og funksjoner.") {
                    Button("Kjør veiviseren") { model.runSetupWizard() }.buttonStyle(.webSmall)
                }
            }
            MacSettingsRow(title: "Metadataspråk", detail: "Språket for titler og beskrivelser.") {
                WebSelect(label: "Metadataspråk", value: form.text("metadataLanguage"), options: languages)
            }
        }
        MacSettingsGroup(title: "Versjon og oppdateringer") {
            MacSettingsRow(title: "Skjold Media", detail: sys.map { "Oppe i \(MSAFormat.duration($0.uptimeSec))" }) {
                Text("\(sys?.version ?? "…")\(sys?.sha.map { " · \($0)" } ?? "")")
                    .font(.webMono(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text)
                    .textSelection(.enabled)
            }
            MacSettingsRow(title: "Oppdateringer", detail: updateText ?? "Skjold oppdateres ved å hente nyeste Docker-image.") {
                if let updateTone {
                    MacAPill(text: updateTone == .green ? "Oppdatert" : "Ny versjon", tone: updateTone)
                }
                Button(checking ? "Sjekker …" : "Se etter oppdateringer") { Task { await check() } }
                    .buttonStyle(.web)
                    .disabled(checking)
            }
            engineRow
        }
        MacSettingsGroup(title: "Systeminformasjon", description: "Versjoner, maskinvare og lagring – nyttig ved feilsøking.") {
            MacSettingsRow(title: "Plattform") {
                muted(sys.map { "Node \($0.node ?? "–") · \($0.platform ?? "–")" } ?? "–")
            }
            MacSettingsRow(title: "ffmpeg",
                           detail: (sys?.capabilities?.hwaccels ?? []).isEmpty ? nil : "Maskinvare: \((sys?.capabilities?.hwaccels ?? []).joined(separator: ", "))") {
                muted(sys?.capabilities?.ffmpegVersion ?? "–")
            }
            MacSettingsRow(title: "Grafikkenheter") {
                let devices = (sys?.capabilities?.renderDevices ?? []).joined(separator: ", ")
                muted(devices.isEmpty ? "Ingen funnet" : devices)
            }
            MacSettingsRow(title: "Database", detail: databaseHelp) {
                muted(sys.map { MSAFormat.bytes($0.db?.sizeBytes) } ?? "–")
            }
            MSARow("Datamappe", stack: true) {
                Text(sys?.dataDir ?? "–")
                    .font(.webMono(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .textSelection(.enabled)
            }
        }
    }

    private var engineRow: some View {
        let jellyfin = sys?.engine?.mode == "jellyfin"
        let help = jellyfin
            ? "Jellyfin \(sys?.engine?.version ?? "") \(sys?.engine?.managed == true ? "(innebygd)" : "(ekstern)")"
            : "Skjolds egen skanner og transkoder"
        return MacSettingsRow(title: "Medie-motor", detail: help) {
            MacAPill(text: jellyfin ? "Jellyfin" : "Innebygd",
                     tone: jellyfin ? (sys?.engine?.ready == true ? .green : .red) : .gold)
            Button("Endre") { router.go(.settings(.metadata)) }.buttonStyle(.webSmall)
        }
    }

    private var databaseHelp: String? {
        guard let sys else { return nil }
        let ok = sys.db?.ok == true ? "OK" : "Feil"
        let ping = sys.db?.pingMs.map { " · \(MSAFormat.decimal($0, digits: 2)) ms" } ?? ""
        return ok + ping
    }

    private func muted(_ text: String) -> some View {
        Text(text)
            .font(.webMono(WebUI.fsSmall))
            .foregroundStyle(WebUI.text2)
            .textSelection(.enabled)
            .multilineTextAlignment(.trailing)
    }

    private func check() async {
        checking = true
        defer { checking = false }
        do {
            let r = try await model.api.msaCheckUpdate()
            if r.checked == true {
                if r.updateAvailable == true {
                    updateText = "Versjon \(r.latest ?? "") er tilgjengelig. Hent nyeste Docker-image for å oppdatere."
                    updateTone = .amber
                } else {
                    updateText = r.message ?? "Du har nyeste versjon (\(r.current ?? ""))."
                    updateTone = r.latest != nil ? .green : nil
                }
            } else {
                updateText = r.message ?? "Kunne ikke sjekke"
                updateTone = nil
            }
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}
#endif
