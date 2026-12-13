#if os(macOS)
import SwiftUI

// Felles byggeklosser for serversidene Direkte-TV og Gratis filmer på Mac (MacServerLiveTV*.swift), som de delene av
// web/src/pages/settings/ui.tsx de to sidene bruker: `Section` med knapp til høyre, `Row` med rik hjelpetekst,
// `Note`, `Choice`, `Select` med hint, `NumberField`, `Dot` med tekst og fmtBytes / fmtAgo. Alt har prefikset MSC.

// MARK: - JSON-kropper

/// En JSON-verdi i en PATCH/POST-kropp (med lister, som `freeFilmsSources`).
enum MSCJSON: Encodable, Sendable {
    case string(String)
    case int(Int)
    case double(Double)
    case bool(Bool)
    case strings([String])
    case null

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let v): try c.encode(v)
        case .int(let v): try c.encode(v)
        case .double(let v): try c.encode(v)
        case .bool(let v): try c.encode(v)
        case .strings(let v): try c.encode(v)
        case .null: try c.encodeNil()
        }
    }

    /// `null` når verdien mangler.
    static func optional(_ value: String?) -> MSCJSON { value.map(MSCJSON.string) ?? .null }
}

// MARK: - Format

enum MSCFormat {
    /// `fmtBytes` på web: «1,2 GB» (KB/MB/GB, tusen, én desimal).
    static func bytes(_ n: Double?, digits: Int = 1) -> String {
        guard let n else { return "–" }
        let units = ["B", "KB", "MB", "GB", "TB", "PB"]
        var v = n
        var i = 0
        while v >= 1000 && i < units.count - 1 {
            v /= 1000
            i += 1
        }
        return "\(number(v, digits: i > 0 ? digits : 0)) \(units[i])"
    }

    /// `bytesText` i api/livetv.ts: «12,4 GB» (kB, én desimal under 10).
    static func bytesText(_ n: Double?) -> String {
        guard let n else { return "–" }
        let units = ["B", "kB", "MB", "GB", "TB"]
        var v = n
        var i = 0
        while v >= 1000 && i < units.count - 1 {
            v /= 1000
            i += 1
        }
        return "\(number(v, digits: v < 10 && i > 1 ? 1 : 0)) \(units[i])"
    }

    /// Tall med norsk desimalkomma og mellomrom som tusenskille.
    static func number(_ v: Double, digits: Int = 0) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.numberStyle = .decimal
        f.maximumFractionDigits = digits
        f.minimumFractionDigits = 0
        return f.string(from: NSNumber(value: v)) ?? String(v)
    }

    /// `fmtAgo` på web: «nå nettopp», «for 5 min siden», «for 3 t siden», «for 2 d siden».
    static func ago(_ iso: String?) -> String {
        guard let iso, let date = MacRelative.parse(iso) else { return "aldri" }
        let d = Date().timeIntervalSince(date)
        if d < 60 { return "nå nettopp" }
        if d < 3600 { return "for \(Int(d / 60)) min siden" }
        if d < 86400 { return "for \(Int(d / 3600)) t siden" }
        return "for \(Int(d / 86400)) d siden"
    }

    /// «5. des., 14:03:12» (testdetaljene).
    static func when(_ iso: String?) -> String {
        guard let iso, let date = MacRelative.parse(iso) else { return "aldri" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = "d. MMM, HH:mm:ss"
        return f.string(from: date)
    }

    /// «3,2 Mbit/s»
    static func mbit(_ bw: Double?) -> String {
        guard let bw, bw > 0 else { return "–" }
        return "\(number(bw / 1_000_000, digits: 1)) Mbit/s"
    }

    static func ms(_ v: Double?) -> String { "\(Int((v ?? 0).rounded())) ms" }
}

/// Små bokstaver uten aksenter, så «tv 2» finner «TV 2» og «sverige» finner «Sverige – SVT».
func mscFold(_ s: String) -> String {
    s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "nb_NO")).lowercased()
}

/// Tekst med fete deler (`<b>` i hjelpetekstene på web).
func mscRich(_ parts: [(String, Bool)]) -> Text {
    var out = AttributedString()
    for (text, bold) in parts {
        var piece = AttributedString(text)
        if bold { piece.font = .web(WebUI.fsSmall, .semibold) }
        out += piece
    }
    return Text(out)
}

// MARK: - Seksjon og rad

/// `Section` med en knapp til høyre for overskriften (`aside`). Kortet under er `MacSettingsGroup`.
struct MSCSection<Aside: View, Content: View>: View {
    var title: String
    var description: String? = nil
    var plain = false
    @ViewBuilder var aside: Aside
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .bottom, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).font(.web(WebUI.fsSmall, .semibold)).tracking(0.3).foregroundStyle(WebUI.text2)
                    if let description {
                        Text(description)
                            .font(.web(WebUI.fsSmall))
                            .foregroundStyle(WebUI.text3)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 8)
                HStack(spacing: 8) { aside }
            }
            .padding(.horizontal, 4)
            if plain {
                content
            } else {
                MacSettingsGroup { content }
            }
        }
    }
}

extension MSCSection where Aside == EmptyView {
    init(title: String, description: String? = nil, plain: Bool = false, @ViewBuilder content: () -> Content) {
        self.init(title: title, description: description, plain: plain, aside: { EmptyView() }, content: content)
    }
}

/// `Row` (`.arow`) der etiketten og hjelpeteksten kan være hva som helst (piller, prikker, røde feil, mono).
struct MSCRow<Label: View, Help: View, Control: View>: View {
    let label: Label
    let help: Help
    let control: Control

    init(@ViewBuilder label: () -> Label, @ViewBuilder help: () -> Help, @ViewBuilder control: () -> Control) {
        self.label = label()
        self.help = help()
        self.control = control()
    }

    var body: some View {
        HStack(alignment: .center, spacing: 24) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) { label }
                    .font(.web(WebUI.fsBody, .medium))
                VStack(alignment: .leading, spacing: 2) { help }
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
            }
            Spacer(minLength: 0)
            HStack(spacing: 8) { control }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(minHeight: 64)
    }
}

extension MSCRow where Control == EmptyView {
    init(@ViewBuilder label: () -> Label, @ViewBuilder help: () -> Help) {
        self.init(label: label, help: help, control: { EmptyView() })
    }
}

/// Rød hjelpetekst (`.a-error`).
struct MSCError: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).foregroundStyle(WebUI.danger).fixedSize(horizontal: false, vertical: true)
    }
}

/// `.sstate`: prikk og tekst.
struct MSCState: View {
    var tone: MacDot.Tone
    let text: String

    var body: some View {
        HStack(spacing: 8) {
            MacDot(tone: tone)
            Text(text).font(.web(WebUI.fsSmall, .medium)).foregroundStyle(WebUI.text2).lineLimit(1)
        }
        .fixedSize()
    }
}

// MARK: - Merknad (Note)

/// `Note`: ikon (info, ⚠ eller ✓ i tonens farge), teksten og en valgfri knapp.
struct MSCNote<Message: View, Action: View>: View {
    enum Tone { case plain, amber, red, green }
    var tone: Tone = .plain
    @ViewBuilder var text: Message
    @ViewBuilder var action: Action

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(color)
                .frame(width: 16)
            VStack(alignment: .leading, spacing: 4) { text }
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(tone == .red ? WebUI.text : WebUI.text2)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .textSelection(.enabled)
            action
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var icon: String {
        switch tone {
        case .green: "checkmark"
        case .plain: "info.circle"
        default: "exclamationmark.triangle"
        }
    }

    private var color: Color {
        switch tone {
        case .plain: WebUI.info
        case .amber: WebUI.warning
        case .red: WebUI.danger
        case .green: WebUI.success
        }
    }
}

extension MSCNote where Action == EmptyView {
    init(tone: Tone = .plain, @ViewBuilder text: () -> Message) {
        self.init(tone: tone, text: text, action: { EmptyView() })
    }
}

extension MSCNote where Message == Text, Action == EmptyView {
    init(_ text: String, tone: Tone = .plain) {
        self.init(tone: tone, text: { Text(text) }, action: { EmptyView() })
    }
}

/// En merknad som egen rad i et kort.
struct MSCNoteRow<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        content
            .padding(.horizontal, 24)
            .padding(.vertical, 14)
    }
}

// MARK: - Nedtrekk med hint (Select)

struct MSCOption<Value: Hashable> {
    let value: Value
    let label: String
    var hint: String? = nil
}

/// `Select` fra ui.tsx: som `WebSelect`, men valgene kan ha et hint (grå tekst i menyen).
struct MSCSelect<Value: Hashable>: View {
    let label: String
    let value: Value
    let options: [MSCOption<Value>]
    var minWidth: CGFloat = 220
    var maxWidth: CGFloat? = nil
    let onChange: (Value) -> Void
    @State private var hovering = false
    @Environment(\.isEnabled) private var isEnabled

    init(label: String, value: Value, options: [MSCOption<Value>], minWidth: CGFloat = 220, maxWidth: CGFloat? = nil,
         onChange: @escaping (Value) -> Void) {
        self.label = label
        self.value = value
        self.options = options
        self.minWidth = minWidth
        self.maxWidth = maxWidth
        self.onChange = onChange
    }

    var body: some View {
        MacWebMenu {
            for option in options {
                MacMenuItem(option.label, hint: option.hint, checked: option.value == value) {
                    if option.value != value { onChange(option.value) }
                }
            }
        } label: {
            HStack(spacing: 12) {
                Text(current)
                    .font(.web(WebUI.fsControl))
                    .foregroundStyle(WebUI.text)
                    .lineLimit(1)
                    .truncationMode(.middle)
                Spacer(minLength: 0)
                Image(systemName: "chevron.down")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(WebUI.accentBase)
            }
            .padding(.leading, 14)
            .padding(.trailing, 12)
            .frame(minWidth: minWidth, maxWidth: maxWidth)
            .frame(height: 38)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface3))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
                .strokeBorder(hovering ? Color.white.opacity(0.22) : WebUI.lineStrong, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .fixedSize(horizontal: maxWidth == nil, vertical: true)
        .onHover { hovering = $0 && isEnabled }
        .opacity(isEnabled ? 1 : 0.45)
        .accessibilityLabel(label)
        .help(label)
    }

    private var current: String {
        options.first { $0.value == value }?.label ?? ""
    }
}

// MARK: - Valgkort (Choice)

/// `Choice`: radiokort med prikk, etikett og hint under.
struct MSCChoice<Value: Hashable>: View {
    struct Item {
        let value: Value
        let label: String
        var badge: String? = nil
        var hint: String? = nil
    }
    let value: Value
    let items: [Item]
    let onChange: (Value) -> Void

    var body: some View {
        VStack(spacing: 8) {
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                MSCChoiceCard(item: item, on: item.value == value) { onChange(item.value) }
            }
        }
    }
}

private struct MSCChoiceCard<Value: Hashable>: View {
    let item: MSCChoice<Value>.Item
    let on: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
        Button(action: action) {
            HStack(alignment: .top, spacing: 14) {
                Circle()
                    .strokeBorder(on ? WebUI.accentBase : WebUI.lineStrong, lineWidth: 1.5)
                    .frame(width: 18, height: 18)
                    .overlay { if on { Circle().fill(WebUI.accentBase).frame(width: 8, height: 8) } }
                    .padding(.top, 1)
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        Text(item.label).font(.web(WebUI.fsControl, .semibold)).foregroundStyle(WebUI.text)
                        if let badge = item.badge { MacAPill(text: badge, tone: .gold) }
                    }
                    if let hint = item.hint {
                        Text(hint)
                            .font(.web(WebUI.fsSmall))
                            .foregroundStyle(WebUI.text2)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(shape.fill(on ? WebUI.accentBase.opacity(0.06) : WebUI.surface2))
            .overlay(shape.strokeBorder(on ? WebUI.accentBase.opacity(0.6) : (hovering ? WebUI.lineStrong : WebUI.line), lineWidth: 1))
            .contentShape(shape)
        }
        .skjoldPlainButton()
        .onHover { hovering = $0 }
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

// MARK: - Tallfelt (NumberField)

/// `NumberField`: mono-tall med enhet etter; verdien sendes mens du skriver og holdes innenfor grensene når feltet
/// mister fokus.
struct MSCNumberField: View {
    let label: String
    let value: Int
    var min: Int? = nil
    var max: Int? = nil
    var unit: String? = nil
    var width: CGFloat = 80
    let onChange: (Int) -> Void
    @State private var text = ""
    @FocusState private var focused: Bool

    init(label: String, value: Int, min: Int? = nil, max: Int? = nil, unit: String? = nil, width: CGFloat = 80,
         onChange: @escaping (Int) -> Void) {
        self.label = label
        self.value = value
        self.min = min
        self.max = max
        self.unit = unit
        self.width = width
        self.onChange = onChange
    }

    var body: some View {
        HStack(spacing: 0) {
            TextField(label, text: $text)
                .textFieldStyle(.plain)
                .labelsHidden()
                .font(.webMono(WebUI.fsSmall))
                .foregroundStyle(WebUI.text)
                .focused($focused)
                .onSubmit(commit)
                .padding(.horizontal, 12)
                .frame(width: width)
            if let unit {
                Text(unit)
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text3)
                    .padding(.trailing, 12)
            }
        }
        .frame(height: 38)
        .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface3))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
            .strokeBorder(focused ? WebUI.accentBase : WebUI.lineStrong, lineWidth: 1))
        .fixedSize()
        .accessibilityLabel(label)
        .onAppear { text = String(value) }
        .onChange(of: value) { _, v in if !focused { text = String(v) } }
        .onChange(of: text) { _, t in
            if let n = Int(t.trimmingCharacters(in: .whitespaces)), n != value { onChange(n) }
        }
        .onChange(of: focused) { _, f in if !f { commit() } }
    }

    private func commit() {
        var n = Int(text.trimmingCharacters(in: .whitespaces)) ?? value
        if let min { n = Swift.max(min, n) }
        if let max { n = Swift.min(max, n) }
        text = String(n)
        if n != value { onChange(n) }
    }
}

// MARK: - Liten lenkeknapp (.ltv-link)

struct MSCLinkButton: View {
    let title: String
    let action: () -> Void
    @State private var hovering = false

    init(_ title: String, action: @escaping () -> Void) {
        self.title = title
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.web(WebUI.fsCaption, .medium))
                .foregroundStyle(WebUI.accent)
                .underline(hovering)
        }
        .skjoldPlainButton()
        .onHover { hovering = $0 }
    }
}

// MARK: - Knapp med ikon

/// `Button` med ikon foran teksten (`icon="refresh"` osv.).
struct MSCIconLabel: View {
    let title: String
    let systemImage: String

    init(_ title: String, systemImage: String) {
        self.title = title
        self.systemImage = systemImage
    }

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: systemImage).font(.system(size: 12, weight: .semibold))
            Text(title)
        }
    }
}

// MARK: - Dialogramme (Drawer / Sheet)

/// `Drawer` / `Sheet` fra ui.tsx som webdialog: tittel og ✕, innhold som ruller, knappene nederst.
struct MSCDialog<Content: View, Footer: View>: View {
    let title: String
    var systemImage: String? = nil
    var width: CGFloat = 560
    var height: CGFloat = 620
    let onClose: () -> Void
    @ViewBuilder var content: Content
    @ViewBuilder var footer: Footer

    var body: some View {
        MacDialogShell(title: title, systemImage: systemImage, width: width, height: height, headerDivider: true, onClose: onClose) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) { content }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 24)
                    .padding(.vertical, 20)
            }
        } footer: {
            footer
        }
    }
}

extension MSCDialog where Footer == EmptyView {
    init(title: String, systemImage: String? = nil, width: CGFloat = 560, height: CGFloat = 620,
         onClose: @escaping () -> Void, @ViewBuilder content: () -> Content) {
        self.init(title: title, systemImage: systemImage, width: width, height: height, onClose: onClose,
                  content: content, footer: { EmptyView() })
    }
}

// MARK: - Kanalbrikken (ChannelChip)

/// `ChannelChip` fra LivePlayer.tsx: logoen på bakgrunnen serveren har valgt, ellers kanalmerket (initialene) på
/// kanalfargen. Bredden er 1,6 × høyden.
struct MSCChannelChip: View {
    @Environment(AppModel.self) private var model
    let name: String
    var color: String? = nil
    var logoUrl: String? = nil
    var logoBackground: String? = nil
    var size: CGFloat = 20
    var radius: CGFloat = 5

    init(name: String, color: String? = nil, logoUrl: String? = nil, logoBackground: String? = nil, size: CGFloat = 20,
         radius: CGFloat = 5) {
        self.name = name
        self.color = color
        self.logoUrl = logoUrl
        self.logoBackground = logoBackground
        self.size = size
        self.radius = radius
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        ZStack {
            if let url = model.api.imageURL(logoUrl, width: 160) {
                shape.fill(Self.color(logoBackground) ?? Color.clear)
                RemoteImage(url: url, contentMode: .fit, placeholderSymbol: nil)
                    .padding(max(3, size * 0.12))
            } else {
                shape.fill(Self.color(color) ?? WebUI.fillHover)
                Text(Self.mark(name))
                    .font(.system(size: max(10, size * (Self.mark(name).count > 4 ? 0.28 : 0.36)), weight: .bold))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .padding(.horizontal, 2)
            }
        }
        .frame(width: (size * 1.6).rounded(), height: size)
        .clipShape(shape)
        .help(name)
        .accessibilityLabel(name)
    }

    static func color(_ hex: String?) -> Color? {
        guard let hex, let value = UInt32(hex.replacingOccurrences(of: "#", with: ""), radix: 16) else { return nil }
        return Color(macHex: value)
    }

    /// `channelMark`: korte navn som de er, ellers forbokstavene (maks fire) eller de fem første tegnene.
    static func mark(_ name: String) -> String {
        let compact = name.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        if compact.count <= 6 { return compact }
        let words = compact.split(separator: " ")
        if words.count > 1 { return String(words.compactMap(\.first).prefix(4)).uppercased() }
        return String(compact.prefix(5))
    }
}

// MARK: - Fremdriftslinje (.free-dl-bar)

struct MSCProgressBar: View {
    let value: Double

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(WebUI.fill)
                Capsule().fill(WebUI.accentBase).frame(width: geo.size.width * min(1, max(0.02, value)))
            }
        }
        .frame(height: 4)
        .frame(maxWidth: 320)
        .accessibilityHidden(true)
    }
}
#endif
