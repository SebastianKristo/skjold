#if os(macOS)
import SwiftUI
import UniformTypeIdentifiers

// Felles byggeklosser for serversidene Biblioteker, Forside og visning og Metadata og plugins i Mac-appen
// (MacServerLibrary*.swift). De følger webens settings/ui.tsx: skjemaet mot /api/settings med lagrelinjen
// (`useSettingsForm`), «Vis avanserte innstillinger», `Note`, `Choice`, `NumberField`, `Drawer` og `Sheet`, og en liten
// JSON-type som beholder rekkefølgen på feltene (innstillingene og plugin-oppsettet er vilkårlig JSON).
// Alle typer har prefikset MSB.

// MARK: - JSON med rekkefølge

/// Et felt i et JSON-objekt.
struct MSBPair: Equatable, Sendable {
    var key: String
    var value: MSBJSON
}

/// JSON-verdi som beholder rekkefølgen på feltene (som `Object.keys` i nettleseren).
enum MSBJSON: Equatable, Sendable, Encodable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([MSBJSON])
    case object([MSBPair])

    // MARK: Lesing

    subscript(key: String) -> MSBJSON? {
        guard case .object(let pairs) = self else { return nil }
        return pairs.first { $0.key == key }?.value
    }

    var pairs: [MSBPair] {
        if case .object(let p) = self { return p }
        return []
    }

    var keys: [String] { pairs.map(\.key) }

    var boolValue: Bool? {
        if case .bool(let b) = self { return b }
        return nil
    }

    var doubleValue: Double? {
        switch self {
        case .number(let d): return d
        case .string(let s): return Double(s)
        default: return nil
        }
    }

    var intValue: Int? { doubleValue.map { Int($0) } }

    var stringValue: String? {
        if case .string(let s) = self { return s }
        return nil
    }

    var arrayValue: [MSBJSON]? {
        if case .array(let a) = self { return a }
        return nil
    }

    var isNull: Bool { self == .null }
    var isObject: Bool { if case .object = self { return true } else { return false } }

    /// Teksten slik et felt viser verdien (`String(value ?? '')`).
    var displayText: String {
        switch self {
        case .null: return ""
        case .bool(let b): return b ? "true" : "false"
        case .number(let d): return MSBJSON.format(d)
        case .string(let s): return s
        default: return serialized()
        }
    }

    /// Et objekt med feltet satt (lagt til sist hvis det ikke fantes).
    func setting(_ key: String, _ value: MSBJSON) -> MSBJSON {
        var p = pairs
        if let i = p.firstIndex(where: { $0.key == key }) { p[i].value = value } else { p.append(MSBPair(key: key, value: value)) }
        return .object(p)
    }

    static func == (a: MSBJSON, b: MSBJSON) -> Bool {
        switch (a, b) {
        case (.null, .null): return true
        case (.bool(let x), .bool(let y)): return x == y
        case (.number(let x), .number(let y)): return x == y
        case (.string(let x), .string(let y)): return x == y
        case (.array(let x), .array(let y)): return x == y
        case (.object(let x), .object(let y)):
            guard x.count == y.count else { return false }
            for pair in x where b[pair.key] != pair.value { return false }
            return true
        default: return false
        }
    }

    // MARK: Skriving

    static func format(_ d: Double) -> String {
        if d.isFinite, d == d.rounded(), abs(d) < 1e15 { return String(Int64(d)) }
        return d.isFinite ? String(d) : "null"
    }

    private static func quote(_ s: String) -> String {
        var out = "\""
        for scalar in s.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            default:
                if scalar.value < 0x20 {
                    out += String(format: "\\u%04x", scalar.value)
                } else {
                    out.unicodeScalars.append(scalar)
                }
            }
        }
        return out + "\""
    }

    /// Som `JSON.stringify(x)` eller `JSON.stringify(x, null, 2)` med `pretty`.
    func serialized(pretty: Bool = false, level: Int = 0) -> String {
        let pad = pretty ? String(repeating: "  ", count: level + 1) : ""
        let end = pretty ? "\n" + String(repeating: "  ", count: level) : ""
        let nl = pretty ? "\n" : ""
        switch self {
        case .null: return "null"
        case .bool(let b): return b ? "true" : "false"
        case .number(let d): return MSBJSON.format(d)
        case .string(let s): return MSBJSON.quote(s)
        case .array(let a):
            if a.isEmpty { return "[]" }
            return "[" + nl + a.map { pad + $0.serialized(pretty: pretty, level: level + 1) }.joined(separator: "," + nl) + end + "]"
        case .object(let p):
            if p.isEmpty { return "{}" }
            let sep = pretty ? ": " : ":"
            return "{" + nl + p.map { pad + MSBJSON.quote($0.key) + sep + $0.value.serialized(pretty: pretty, level: level + 1) }
                .joined(separator: "," + nl) + end + "}"
        }
    }

    private struct Key: CodingKey {
        var stringValue: String
        var intValue: Int? { nil }
        init(_ s: String) { stringValue = s }
        init?(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { nil }
    }

    func encode(to encoder: Encoder) throws {
        switch self {
        case .null:
            var c = encoder.singleValueContainer()
            try c.encodeNil()
        case .bool(let b):
            var c = encoder.singleValueContainer()
            try c.encode(b)
        case .number(let d):
            var c = encoder.singleValueContainer()
            if d.isFinite, d == d.rounded(), abs(d) < 1e15 { try c.encode(Int64(d)) } else { try c.encode(d) }
        case .string(let s):
            var c = encoder.singleValueContainer()
            try c.encode(s)
        case .array(let a):
            var c = encoder.unkeyedContainer()
            for x in a { try c.encode(x) }
        case .object(let p):
            var c = encoder.container(keyedBy: Key.self)
            for pair in p { try c.encode(pair.value, forKey: Key(pair.key)) }
        }
    }

    // MARK: Tolking

    static func parse(_ text: String) throws -> MSBJSON {
        try parse(Data(text.utf8))
    }

    static func parse(_ data: Data) throws -> MSBJSON {
        var parser = MSBJSONParser(bytes: [UInt8](data))
        return try parser.parseDocument()
    }
}

struct MSBJSONError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

/// En enkel JSON-leser som beholder rekkefølgen på feltene.
private struct MSBJSONParser {
    let bytes: [UInt8]
    var i = 0

    init(bytes: [UInt8]) { self.bytes = bytes }

    mutating func parseDocument() throws -> MSBJSON {
        skip()
        let v = try value()
        skip()
        if i < bytes.count { throw fail("Uventet tegn") }
        return v
    }

    private func fail(_ what: String) -> MSBJSONError {
        MSBJSONError(message: "\(what) ved tegn \(i + 1)")
    }

    private mutating func skip() {
        while i < bytes.count, [0x20, 0x0A, 0x0D, 0x09].contains(bytes[i]) { i += 1 }
    }

    private mutating func value() throws -> MSBJSON {
        guard i < bytes.count else { throw fail("Uventet slutt") }
        switch bytes[i] {
        case UInt8(ascii: "{"): return try object()
        case UInt8(ascii: "["): return try array()
        case UInt8(ascii: "\""): return .string(try string())
        case UInt8(ascii: "t"): try literal("true"); return .bool(true)
        case UInt8(ascii: "f"): try literal("false"); return .bool(false)
        case UInt8(ascii: "n"): try literal("null"); return .null
        default: return try number()
        }
    }

    private mutating func literal(_ word: String) throws {
        let w = Array(word.utf8)
        guard i + w.count <= bytes.count, Array(bytes[i..<(i + w.count)]) == w else { throw fail("Ukjent verdi") }
        i += w.count
    }

    private mutating func number() throws -> MSBJSON {
        let start = i
        while i < bytes.count, "+-0123456789.eE".utf8.contains(bytes[i]) { i += 1 }
        guard i > start, let text = String(bytes: bytes[start..<i], encoding: .utf8), let d = Double(text) else {
            throw fail("Ugyldig tall")
        }
        return .number(d)
    }

    private mutating func hex4() throws -> UInt32 {
        guard i + 4 <= bytes.count, let s = String(bytes: bytes[i..<(i + 4)], encoding: .utf8), let v = UInt32(s, radix: 16) else {
            throw fail("Ugyldig \\u-kode")
        }
        i += 4
        return v
    }

    private mutating func string() throws -> String {
        i += 1 // "
        var out: [UInt8] = []
        while i < bytes.count {
            let b = bytes[i]
            if b == UInt8(ascii: "\"") {
                i += 1
                return String(decoding: out, as: UTF8.self)
            }
            if b == UInt8(ascii: "\\") {
                i += 1
                guard i < bytes.count else { break }
                let e = bytes[i]
                i += 1
                switch e {
                case UInt8(ascii: "n"): out.append(0x0A)
                case UInt8(ascii: "r"): out.append(0x0D)
                case UInt8(ascii: "t"): out.append(0x09)
                case UInt8(ascii: "b"): out.append(0x08)
                case UInt8(ascii: "f"): out.append(0x0C)
                case UInt8(ascii: "u"):
                    var code = try hex4()
                    if (0xD800...0xDBFF).contains(code), i + 1 < bytes.count, bytes[i] == UInt8(ascii: "\\"), bytes[i + 1] == UInt8(ascii: "u") {
                        i += 2
                        let low = try hex4()
                        code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00)
                    }
                    let scalar = Unicode.Scalar(code) ?? "\u{FFFD}"
                    out.append(contentsOf: Array(String(Character(scalar)).utf8))
                default: out.append(e)
                }
                continue
            }
            out.append(b)
            i += 1
        }
        throw fail("Teksten slutter ikke")
    }

    private mutating func array() throws -> MSBJSON {
        i += 1
        var items: [MSBJSON] = []
        skip()
        if i < bytes.count, bytes[i] == UInt8(ascii: "]") { i += 1; return .array(items) }
        while true {
            skip()
            items.append(try value())
            skip()
            guard i < bytes.count else { throw fail("Uventet slutt") }
            if bytes[i] == UInt8(ascii: ",") { i += 1; continue }
            if bytes[i] == UInt8(ascii: "]") { i += 1; return .array(items) }
            throw fail("Forventet , eller ]")
        }
    }

    private mutating func object() throws -> MSBJSON {
        i += 1
        var pairs: [MSBPair] = []
        skip()
        if i < bytes.count, bytes[i] == UInt8(ascii: "}") { i += 1; return .object(pairs) }
        while true {
            skip()
            guard i < bytes.count, bytes[i] == UInt8(ascii: "\"") else { throw fail("Forventet feltnavn") }
            let key = try string()
            skip()
            guard i < bytes.count, bytes[i] == UInt8(ascii: ":") else { throw fail("Forventet :") }
            i += 1
            skip()
            let v = try value()
            if let existing = pairs.firstIndex(where: { $0.key == key }) { pairs[existing].value = v } else { pairs.append(MSBPair(key: key, value: v)) }
            skip()
            guard i < bytes.count else { throw fail("Uventet slutt") }
            if bytes[i] == UInt8(ascii: ",") { i += 1; continue }
            if bytes[i] == UInt8(ascii: "}") { i += 1; return .object(pairs) }
            throw fail("Forventet , eller }")
        }
    }
}

extension APIClient {
    /// En forespørsel der svaret leses som JSON med rekkefølge (innstillingene og plugin-oppsettet).
    func msbJSON(_ method: String, _ path: String, query: [URLQueryItem] = [], body: (any Encodable)? = nil) async throws -> MSBJSON {
        let data = try await self.data(method, path, query: query, body: body)
        if data.isEmpty { return .null }
        do {
            return try MSBJSON.parse(data)
        } catch {
            throw APIError.decoding(error.localizedDescription)
        }
    }
}

// MARK: - Skjemaet mot /api/settings (useSettingsForm)

/// Et utkast av serverinnstillingene: bare endrede felt sendes med PATCH /api/settings når du lagrer (lagrelinjen).
@MainActor
@Observable
final class MSBSettingsForm: MacDraftForm {
    private(set) var data: MSBJSON?
    private(set) var draft: [String: MSBJSON] = [:]
    private(set) var isSaving = false
    private(set) var error: String?
    private let model: AppModel
    private let router: MacRouter

    init(model: AppModel, router: MacRouter) {
        self.model = model
        self.router = router
    }

    var loaded: Bool { data != nil }

    var dirtyKeys: [String] {
        draft.keys.filter { draft[$0] != data?[$0] }.sorted()
    }

    var isDirty: Bool { !dirtyKeys.isEmpty }

    func load() async {
        do {
            data = try await model.api.msbJSON("GET", "/api/settings")
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }

    func value(_ key: String) -> MSBJSON? { draft[key] ?? data?[key] }
    func bool(_ key: String, _ fallback: Bool = false) -> Bool { value(key)?.boolValue ?? fallback }
    func int(_ key: String, _ fallback: Int = 0) -> Int { value(key)?.intValue ?? fallback }
    func string(_ key: String) -> String { value(key)?.stringValue ?? "" }
    /// Feltet finnes i svaret (eldre servere mangler noen).
    func has(_ key: String) -> Bool { data?[key] != nil }

    func set(_ key: String, _ value: MSBJSON) { draft[key] = value }

    func boolBinding(_ key: String, _ fallback: Bool = false) -> Binding<Bool> {
        Binding(get: { self.bool(key, fallback) }, set: { self.set(key, .bool($0)) })
    }

    func intBinding(_ key: String, _ fallback: Int = 0) -> Binding<Int> {
        Binding(get: { self.int(key, fallback) }, set: { self.set(key, .number(Double($0))) })
    }

    func stringBinding(_ key: String) -> Binding<String> {
        Binding(get: { self.string(key) }, set: { self.set(key, .string($0)) })
    }

    func save() async { _ = await commit() }

    /// Lagrer endringene. true når det gikk (TMDB-arket lukkes da).
    @discardableResult
    func commit() async -> Bool {
        let keys = dirtyKeys
        guard !keys.isEmpty else { return false }
        let patch = MSBJSON.object(keys.compactMap { k in draft[k].map { MSBPair(key: k, value: $0) } })
        isSaving = true
        defer { isSaving = false }
        do {
            let next = try await model.api.msbJSON("PATCH", "/api/settings", body: patch)
            if next.isObject { data = next } else { await load() }
            draft = [:]
            router.show("Endringene er lagret", tone: .success)
            return true
        } catch {
            router.show(error.localizedDescription, tone: .error)
            return false
        }
    }

    func discard() {
        draft = [:]
        router.show("Endringene er forkastet")
    }

    /// Lagrer med en gang, utenom lagrelinjen (rekkefølgen på bibliotekene, `patchSettingsNow`).
    func patchNow(_ pairs: [MSBPair]) async throws {
        let next = try await model.api.msbJSON("PATCH", "/api/settings", body: MSBJSON.object(pairs))
        if next.isObject { data = next }
        for p in pairs { draft[p.key] = nil }
    }
}

// MARK: - Formatering (settings/ui.tsx, utils/format.ts)

enum MSBFormat {
    private static let numberFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.numberStyle = .decimal
        f.maximumFractionDigits = 0
        return f
    }()

    private static let dateTimeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = "d. MMM HH:mm"
        return f
    }()

    private static let timeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = "HH:mm"
        return f
    }()

    private static let fullFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateStyle = .short
        f.timeStyle = .medium
        return f
    }()

    /// «1 234»
    static func number(_ n: Int) -> String {
        numberFormatter.string(from: NSNumber(value: n)) ?? String(n)
    }

    /// `fmtBytes`: 1000-baserte enheter med én desimal, «1,2 GB».
    static func bytes(_ n: Double?, digits: Int = 1) -> String {
        guard let n else { return "–" }
        let units = ["B", "KB", "MB", "GB", "TB", "PB"]
        var v = n
        var i = 0
        while v >= 1000 && i < units.count - 1 {
            v /= 1000
            i += 1
        }
        let f = NumberFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.numberStyle = .decimal
        f.maximumFractionDigits = i > 0 ? digits : 0
        return "\(f.string(from: NSNumber(value: v)) ?? String(v)) \(units[i])"
    }

    /// `formatDateTime`: «12. des. 18:40».
    static func dateTime(_ iso: String?) -> String {
        guard let iso, let date = MacRelative.parse(iso) else { return "–" }
        return dateTimeFormatter.string(from: date)
    }

    /// `toLocaleString('nb-NO')`.
    static func full(_ iso: String?) -> String {
        guard let iso, let date = MacRelative.parse(iso) else { return "–" }
        return fullFormatter.string(from: date)
    }

    /// `formatRelative`: «akkurat nå», «for 3 timer siden».
    static func relative(_ iso: String?) -> String? {
        guard let iso, let date = MacRelative.parse(iso) else { return nil }
        if abs(Date().timeIntervalSince(date)) < 60 { return "akkurat nå" }
        return MacRelative.text(iso)
    }

    /// `whenText`: «i dag kl. 18:40», «i morgen kl. 00:40», ellers dato og tid.
    static func when(_ iso: String) -> String {
        guard let date = MacRelative.parse(iso) else { return "–" }
        let cal = Calendar.current
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: Date()), to: cal.startOfDay(for: date)).day ?? 99
        let time = timeFormatter.string(from: date)
        if days == 0 { return "i dag kl. \(time)" }
        if days == 1 { return "i morgen kl. \(time)" }
        return dateTimeFormatter.string(from: date)
    }

    /// «hvert minutt», «hvert 2. minutt», «hvert 30. sekund».
    static func every(_ sec: Int) -> String {
        if sec % 60 == 0 { return sec == 60 ? "hvert minutt" : "hvert \(sec / 60). minutt" }
        return "hvert \(sec). sekund"
    }
}

// MARK: - Sidehodet: «Vis avanserte innstillinger» (.spage__adv)

struct MSBAdvancedToggle: View {
    @Binding var isOn: Bool

    var body: some View {
        HStack(spacing: 12) {
            Text("Vis avanserte innstillinger")
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
            WebSwitch(isOn: $isOn, label: "Vis avanserte innstillinger")
                .scaleEffect(0.82)
                .frame(width: 36, height: 22)
        }
        .padding(.leading, 14)
        .padding(.trailing, 8)
        .frame(height: 36)
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

// MARK: - Rader

/// `Row` med etikett og hjelpetekst som egne visninger (prikker, ikoner, piller). `stack` = kontrollen under teksten.
struct MSBRow<Label: View, Help: View, Control: View>: View {
    var disabledReason: String?
    var stack: Bool
    let label: Label
    let help: Help
    let control: Control

    init(disabledReason: String? = nil, stack: Bool = false, @ViewBuilder label: () -> Label,
         @ViewBuilder help: () -> Help, @ViewBuilder control: () -> Control) {
        self.disabledReason = disabledReason
        self.stack = stack
        self.label = label()
        self.help = help()
        self.control = control()
    }

    var body: some View {
        Group {
            if stack {
                VStack(alignment: .leading, spacing: 12) {
                    text
                    control.frame(maxWidth: .infinity, alignment: .leading)
                }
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
                .foregroundStyle(WebUI.text)
            help
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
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

extension MSBRow where Help == EmptyView {
    init(disabledReason: String? = nil, stack: Bool = false, @ViewBuilder label: () -> Label, @ViewBuilder control: () -> Control) {
        self.init(disabledReason: disabledReason, stack: stack, label: label, help: { EmptyView() }, control: control)
    }
}

// MARK: - Merknad (.anote)

struct MSBNote<Action: View>: View {
    enum Tone { case info, amber, red, green }
    var tone: Tone = .info
    let text: Text
    @ViewBuilder var action: Action

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(color)
            text
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(tone == .red ? WebUI.text : WebUI.text2)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            action
        }
    }

    private var symbol: String {
        switch tone {
        case .info: "info.circle"
        case .green: "checkmark.circle"
        case .amber, .red: "exclamationmark.triangle"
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

extension MSBNote where Action == EmptyView {
    init(tone: Tone = .info, text: Text) {
        self.init(tone: tone, text: text) { EmptyView() }
    }
}

extension View {
    /// En rad i et kort som bare har en merknad (`.arow` med `.anote`).
    func msbNoteRow() -> some View {
        padding(.horizontal, 24)
            .padding(.vertical, 16)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Kortflaten (`.agroup`) rundt noe som ikke er en `MacSettingsGroup`.
    func msbCard() -> some View {
        let shape = RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous)
        return background(shape.fill(WebUI.surface2))
            .overlay(shape.strokeBorder(WebUI.line, lineWidth: 1))
            .clipShape(shape)
    }
}

// MARK: - Valgkort (.achoice)

struct MSBChoiceOption<Value: Hashable> {
    var value: Value
    var label: String
    var badge: String? = nil
    var hint: String? = nil
    var disabled = false
}

struct MSBChoice<Value: Hashable>: View {
    let label: String
    @Binding var value: Value
    let options: [MSBChoiceOption<Value>]

    var body: some View {
        VStack(spacing: 8) {
            ForEach(Array(options.enumerated()), id: \.offset) { _, option in
                MSBChoiceCard(option: option, isOn: option.value == value) { value = option.value }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(label)
    }
}

private struct MSBChoiceCard<Value: Hashable>: View {
    let option: MSBChoiceOption<Value>
    let isOn: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
        Button(action: action) {
            HStack(alignment: .top, spacing: 14) {
                ZStack {
                    Circle().strokeBorder(isOn ? WebUI.accent : WebUI.lineStrong, lineWidth: 1.5)
                    if isOn { Circle().fill(WebUI.accent).frame(width: 8, height: 8) }
                }
                .frame(width: 18, height: 18)
                .padding(.top, 1)
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        Text(option.label).font(.web(WebUI.fsBody, .medium)).foregroundStyle(WebUI.text)
                        if let badge = option.badge { MacAPill(text: badge, tone: .gold) }
                    }
                    if let hint = option.hint {
                        Text(hint)
                            .font(.web(WebUI.fsSmall))
                            .foregroundStyle(WebUI.text2)
                            .lineSpacing(2)
                            .fixedSize(horizontal: false, vertical: true)
                            .multilineTextAlignment(.leading)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(shape.fill(isOn ? WebUI.accentBase.opacity(0.06) : WebUI.surface2))
            .overlay(shape.strokeBorder(isOn ? WebUI.accentBase.opacity(0.6) : (hovering ? WebUI.lineStrong : WebUI.line), lineWidth: 1))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .disabled(option.disabled)
        .opacity(option.disabled ? 0.5 : 1)
        .onHover { hovering = $0 && !option.disabled }
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

// MARK: - Tallfelt (NumberField)

/// Tall høyrestilt i mono, med enheten etter. Verdien holdes innenfor min/max når feltet forlates.
struct MSBNumberField: View {
    let label: String
    @Binding var value: Double
    var min: Double? = nil
    var max: Double? = nil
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
                .multilineTextAlignment(.trailing)
                .foregroundStyle(WebUI.text)
                .focused($focused)
                .frame(width: 84)
                .padding(.leading, 12)
                .padding(.trailing, unit == nil ? 12 : 8)
                .onSubmit(commit)
            if let unit {
                Text(unit)
                    .font(.webMono(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .lineLimit(1)
                    .padding(.trailing, 12)
            }
        }
        .frame(height: 38)
        .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface3))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
            .strokeBorder(focused ? WebUI.accentBase : WebUI.lineStrong, lineWidth: 1))
        .opacity(isEnabled ? 1 : 0.45)
        .fixedSize()
        .accessibilityLabel(label)
        .onAppear { text = MSBJSON.format(value) }
        .onChange(of: value) { _, v in
            if !focused { text = MSBJSON.format(v) }
        }
        .onChange(of: text) { _, t in
            let trimmed = t.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
            if !trimmed.isEmpty, let n = Double(trimmed), n.isFinite, n != value { value = n }
        }
        .onChange(of: focused) { _, f in
            if !f { commit() }
        }
    }

    private func commit() {
        var n = Double(text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")) ?? value
        if !n.isFinite { n = value }
        if let min { n = Swift.max(min, n) }
        if let max { n = Swift.min(max, n) }
        text = MSBJSON.format(n)
        if n != value { value = n }
    }
}

extension MSBNumberField {
    /// Heltall (de fleste innstillingene).
    init(label: String, int: Binding<Int>, min: Int? = nil, max: Int? = nil, unit: String? = nil) {
        self.init(label: label,
                  value: Binding(get: { Double(int.wrappedValue) }, set: { int.wrappedValue = Int($0.rounded()) }),
                  min: min.map { Double($0) }, max: max.map { Double($0) }, unit: unit)
    }
}

// MARK: - Skuff og ark (Drawer, Sheet)

/// `Drawer` på web (panelet fra høyre) vises som en webdialog med fast høyde og rulling i midten. `wide` = 820 bred.
struct MSBDrawer<Content: View, Footer: View>: View {
    let title: String
    var systemImage: String?
    var wide = false
    let onClose: () -> Void
    let content: Content
    let footer: Footer

    init(_ title: String, systemImage: String? = nil, wide: Bool = false, onClose: @escaping () -> Void,
         @ViewBuilder content: () -> Content, @ViewBuilder footer: () -> Footer) {
        self.title = title
        self.systemImage = systemImage
        self.wide = wide
        self.onClose = onClose
        self.content = content()
        self.footer = footer()
    }

    var body: some View {
        MacDialogShell(title: title, systemImage: systemImage, width: wide ? 820 : 560, height: 640, headerDivider: true,
                       onClose: onClose) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) { content }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(24)
            }
        } footer: {
            footer
        }
    }
}

extension MSBDrawer where Footer == EmptyView {
    init(_ title: String, systemImage: String? = nil, wide: Bool = false, onClose: @escaping () -> Void,
         @ViewBuilder content: () -> Content) {
        self.init(title, systemImage: systemImage, wide: wide, onClose: onClose, content: content, footer: { EmptyView() })
    }
}

/// `Sheet` på web: et smalere ark med felt og knappene nederst.
struct MSBSheet<Content: View, Footer: View>: View {
    let title: String
    var systemImage: String?
    let onClose: () -> Void
    let content: Content
    let footer: Footer

    init(_ title: String, systemImage: String? = nil, onClose: @escaping () -> Void,
         @ViewBuilder content: () -> Content, @ViewBuilder footer: () -> Footer) {
        self.title = title
        self.systemImage = systemImage
        self.onClose = onClose
        self.content = content()
        self.footer = footer()
    }

    var body: some View {
        MacDialogShell(title: title, systemImage: systemImage, width: 520, onClose: onClose) {
            VStack(alignment: .leading, spacing: 16) { content }
                .frame(maxWidth: .infinity, alignment: .leading)
                .macDialogBody()
        } footer: {
            footer
        }
    }
}

/// `window.confirm` som webdialog.
struct MSBConfirmDialog: View {
    let title: String
    let message: String
    let confirmTitle: String
    var danger = false
    let onCancel: () -> Void
    let onConfirm: () -> Void

    var body: some View {
        MacDialogShell(title: title, systemImage: danger ? "trash" : "questionmark.circle", width: 460, onClose: onCancel) {
            Text(message)
                .font(.web(WebUI.fsBody))
                .foregroundStyle(WebUI.text2)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .macDialogBody()
        } footer: {
            Button("Avbryt", action: onCancel).buttonStyle(.webGhost)
            Button(confirmTitle, action: onConfirm)
                .buttonStyle(danger ? WebButtonStyle(kind: .danger) : WebButtonStyle(kind: .primary))
                .keyboardShortcut(.defaultAction)
        }
    }
}

// MARK: - Tilstander i kort (Empty, Loading, ErrorBox)

struct MSBLoadingCard: View {
    var body: some View {
        MacSettingsGroup { MacSettingsEmpty(title: "Laster …") }
    }
}

struct MSBErrorBox: View {
    let message: String
    var retry: (() -> Void)? = nil

    var body: some View {
        MacSettingsGroup {
            VStack(spacing: 8) {
                MacSettingsEmpty(title: "Kunne ikke laste", message: message)
                if let retry {
                    Button("Prøv igjen", action: retry).buttonStyle(.webSmall).padding(.bottom, 20)
                }
            }
        }
    }
}

/// Seksjonshode med knapper til høyre (`Section aside` med knapper).
struct MSBSectionHead<Aside: View>: View {
    let title: String
    var description: String? = nil
    @ViewBuilder var aside: Aside

    var body: some View {
        HStack(alignment: .center, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.web(WebUI.fsSmall, .semibold)).tracking(0.3).foregroundStyle(WebUI.text2)
                if let description {
                    Text(description).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 8)
            HStack(spacing: 8) { aside }
        }
        .padding(.horizontal, 4)
    }
}

/// `.a-pre`: mono-tekst på nesten svart flate.
struct MSBPre: View {
    let text: String
    var color: Color = WebUI.text2

    var body: some View {
        Text(text)
            .font(.webMono(WebUI.fsCaption, medium: false))
            .foregroundStyle(color)
            .lineSpacing(4)
            .textSelection(.enabled)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(Color(macHex: 0x09090A)))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// `.a-code`: redigerbar mono-tekst (JSON).
struct MSBCodeEditor: View {
    let label: String
    @Binding var text: String
    var height: CGFloat = 360

    var body: some View {
        TextEditor(text: $text)
            .font(.webMono(WebUI.fsCaption, medium: false))
            .scrollContentBackground(.hidden)
            .autocorrectionDisabled()
            .padding(8)
            .frame(height: height)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(Color(macHex: 0x09090A)))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
            .accessibilityLabel(label)
    }
}

// MARK: - Dra for å endre rekkefølge

/// Flytter elementet som dras dit pekeren er (som `onDragOver` på web), og melder fra når det slippes.
struct MSBReorderDropDelegate: DropDelegate {
    let target: String
    @Binding var dragging: String?
    let move: (_ from: String, _ to: String) -> Void
    var onDrop: () -> Void = {}

    func dropEntered(info: DropInfo) {
        guard let dragging, dragging != target else { return }
        withAnimation(.easeOut(duration: 0.15)) { move(dragging, target) }
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        DropProposal(operation: .move)
    }

    func performDrop(info: DropInfo) -> Bool {
        dragging = nil
        onDrop()
        return true
    }
}

/// Håndtaket (`.a-drag`).
struct MSBDragHandle: View {
    var body: some View {
        Image(systemName: "line.3.horizontal")
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(WebUI.text3)
            .frame(width: 24, height: 28)
            .contentShape(Rectangle())
    }
}

/// Liten ikonknapp i rader (`Button size="sm" variant="ghost" iconOnly`).
struct MSBIconButton: View {
    let systemImage: String
    let label: String
    let action: () -> Void
    @State private var hovering = false
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(isEnabled ? (hovering ? WebUI.text : WebUI.text2) : WebUI.text3)
                .frame(width: 32, height: 32)
                .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(hovering && isEnabled ? WebUI.fill : .clear))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .help(label)
        .accessibilityLabel(label)
    }
}

extension MacRouter {
    /// Verdien til et valg i adressen (`?vis=…`, `?rediger=…`) når siden åpnes fra et annet sted i appen.
    func msbQueryValue(_ name: String, for page: MacSettingsPage) -> String? {
        guard let q = settingsQuery, q.page == page else { return nil }
        return q.items.first { $0.name == name }?.value
    }

    /// Glemmer valgene i adressen når siden har brukt dem (`setParams({}, { replace: true })`).
    func msbClearQuery(for page: MacSettingsPage) {
        if settingsQuery?.page == page { settingsQuery = nil }
    }
}
#endif
