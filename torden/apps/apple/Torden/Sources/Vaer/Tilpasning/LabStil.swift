import SwiftUI
import UIKit

/* ---------------- Skjold Torden: små hjelpere værsiden fra Skjoldlab bruker ---------------- */
// Skjoldlab har disse i resten av appen (tema, søkefelt, logoer, julemodus). Her er de skrevet for Torden med samme navn
// og samme form, så den kopierte koden i Vaer/Lab kan stå uendret. Se torden/docs/vaer-fra-lab.md.

/// Nøkler i UserDefaults per konto. Torden har én konto om gangen, så nøkkelen er den samme.
enum AcctScope {
    static func key(_ base: String) -> String { base }
}

/// Designtokenene fra Skjoldlab som værsiden bruker (bare «surfaceRaised» i Papir).
enum DS {
    enum Farge: String { case surfaceRaised }
    enum Stil { case papir, glass }
    static func fixed(_ farge: Farge, stil: Stil, dark: Bool) -> Color {
        switch (stil, dark) {
        case (.papir, false): return Color(hex: "#FFFDF8")
        case (.papir, true): return Color(hex: "#211E18")
        case (.glass, false): return Color.white.opacity(0.9)
        case (.glass, true): return Color.white.opacity(0.14)
        }
    }
}

enum Brief34C {
    static func rgb(_ v: UInt32, _ a: Double = 1) -> Color {
        Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255, opacity: a)
    }
}

struct PaperScrollKey: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

extension Color {
    /// «#RRGGBB» som i Skjoldlab. (Torden har også Color(hex: 0xRRGGBB) i Tema.swift.)
    init(hex: String) {
        let v = UInt64(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0xA0A0AA
        self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
}

/* ---------- Søkefeltet (✕ til venstre når det står tekst) ---------- */

struct SearchGlass27: View {
    var size: CGFloat = 16
    var color: Color? = nil

    var body: some View {
        Image(systemName: "magnifyingglass")
            .font(.system(size: size, weight: .semibold))
            .foregroundStyle(color ?? Color.white.opacity(0.6))
            .accessibilityHidden(true)
    }
}

struct SearchClear27: View {
    var color: Color? = nil
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(Color(white: 0.5).opacity(0.22)).frame(width: 26, height: 26)
                Image(systemName: "xmark").font(.system(size: 11, weight: .bold)).foregroundStyle(color ?? Color.white)
            }
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.leading, -10)
        .padding(.trailing, -8)
        .accessibilityLabel("Tøm søket")
    }
}

struct SearchField27<Lead: View>: View {
    @Binding var text: String
    let placeholder: String
    var font: Font = .system(size: 15, weight: .medium)
    var ink: Color? = nil
    var placeholderColor: Color? = nil
    var submitLabel: SubmitLabel = .search
    var keyboard: UIKeyboardType = .default
    var autocap: TextInputAutocapitalization = .sentences
    var focus: FocusState<Bool>.Binding? = nil
    var onClear: () -> Void = {}
    var onSubmit: () -> Void = {}
    let lead: Lead

    init(text: Binding<String>, placeholder: String, font: Font = .system(size: 15, weight: .medium), ink: Color? = nil, placeholderColor: Color? = nil,
         submitLabel: SubmitLabel = .search, keyboard: UIKeyboardType = .default, autocap: TextInputAutocapitalization = .sentences,
         focus: FocusState<Bool>.Binding? = nil, onClear: @escaping () -> Void = {}, onSubmit: @escaping () -> Void = {},
         @ViewBuilder lead: () -> Lead) {
        self._text = text
        self.placeholder = placeholder
        self.font = font
        self.ink = ink
        self.placeholderColor = placeholderColor
        self.submitLabel = submitLabel
        self.keyboard = keyboard
        self.autocap = autocap
        self.focus = focus
        self.onClear = onClear
        self.onSubmit = onSubmit
        self.lead = lead()
    }

    var body: some View {
        HStack(spacing: 10) {
            if text.isEmpty {
                lead
            } else {
                SearchClear27(color: ink) {
                    text = ""
                    onClear()
                }
            }
            withFocus(field)
        }
    }

    private var field: some View {
        TextField("", text: $text, prompt: Text(placeholder).foregroundColor(placeholderColor ?? Color.white.opacity(0.6)))
            .font(font)
            .foregroundStyle(ink ?? Color.white)
            .autocorrectionDisabled()
            .textInputAutocapitalization(autocap)
            .keyboardType(keyboard)
            .submitLabel(submitLabel)
            .onSubmit(onSubmit)
    }

    @ViewBuilder private func withFocus<V: View>(_ v: V) -> some View {
        if let f = focus { v.focused(f) } else { v }
    }
}

extension SearchField27 where Lead == SearchGlass27 {
    init(text: Binding<String>, placeholder: String, font: Font = .system(size: 15, weight: .medium), ink: Color? = nil, placeholderColor: Color? = nil,
         submitLabel: SubmitLabel = .search, keyboard: UIKeyboardType = .default, autocap: TextInputAutocapitalization = .sentences,
         focus: FocusState<Bool>.Binding? = nil, iconSize: CGFloat = 16,
         onClear: @escaping () -> Void = {}, onSubmit: @escaping () -> Void = {}) {
        self.init(text: text, placeholder: placeholder, font: font, ink: ink, placeholderColor: placeholderColor, submitLabel: submitLabel,
                  keyboard: keyboard, autocap: autocap, focus: focus, onClear: onClear, onSubmit: onSubmit) {
            SearchGlass27(size: iconSize, color: placeholderColor)
        }
    }
}

/* ---------- Dra ned for å oppdatere, og kantsveip som lukker ---------- */

extension View {
    /// Dra ned for å oppdatere (i Skjoldlab med én lasting per skjerm).
    func oppfrisk(_ nokkel: String, _ arbeid: @escaping @MainActor () async -> Void) -> some View {
        refreshable { await arbeid() }
    }

    /// Sveip fra venstre kant lukker fullskjermvisningen (Kart, MET mot ECMWF).
    func edgeSwipeClose30(enabled: Bool = true, _ close: @escaping () -> Void) -> some View {
        simultaneousGesture(
            DragGesture(minimumDistance: 24)
                .onEnded { v in
                    guard enabled, v.startLocation.x < 28, v.translation.width > 90, abs(v.translation.height) < 80 else { return }
                    close()
                }
        )
    }
}

/* ---------- Merkene for kildene ---------- */

/// Rundt merke for kilden: «M» for MET Norway, «E» for ECMWF. Tegnet her (ingen logoer fra andre).
struct WxLogo30: View {
    let asset: String
    let size: CGFloat

    private var met: Bool { asset == "MetMerke" }

    var body: some View {
        ZStack {
            Circle().fill(met ? Color(hex: "#1F5F7A") : Color(hex: "#7A4A1F"))
            Circle().strokeBorder(Color.white.opacity(0.35), lineWidth: Swift.max(1, size / 18))
            Text(met ? "M" : "E")
                .font(.system(size: size * 0.5, weight: .bold, design: .rounded))
                .foregroundStyle(met ? Color(hex: "#BFEAFF") : Color(hex: "#FFD9B8"))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// «[merke] MET» i tabellhodet.
struct WxLogoLabel30: View {
    let asset: String
    let text: String
    let color: Color

    var body: some View {
        HStack(spacing: 6) {
            WxLogo30(asset: asset, size: 18)
            Text(text).foregroundStyle(color)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/* ---------- Julemodus (finnes ikke i Torden) ---------- */

/// Når snøfallet i julemodus vises i Skjoldlab: snø (WMO 71–77, 85–86) eller minusgrader.
enum Glimt40Weather {
    static func snowy(code: Int, temp: Double) -> Bool {
        let snowCode: Bool = (71...77).contains(code) || code == 85 || code == 86
        return snowCode || temp < 0
    }
}

/// Snøfallet i julemodus. Torden har ingen julemodus, så det tegnes ingenting.
struct Glimt40Snow: View {
    var count: Int = 16
    var color: Color = Color.white
    var body: some View { EmptyView() }
}

/// Julepynten på Glimt-figuren. Torden har ingen julemodus, så det tegnes ingenting.
struct Glimt40DressAuto: View {
    let S: CGFloat
    let H: CGFloat
    var t: Double = 0
    var still: Bool = false
    var id: String = ""
    var body: some View { EmptyView() }
}

/* ---------- Datoer («yyyy-MM-dd» i norsk tid), som i Skjoldlab ---------- */

let isoDayFormatter: DateFormatter = {
    let f: DateFormatter = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.calendar = Calendar(identifier: .gregorian)
    f.timeZone = TimeZone(identifier: "Europe/Oslo")
    f.dateFormat = "yyyy-MM-dd"
    return f
}()

func isoDay(_ d: Date) -> String { isoDayFormatter.string(from: d) }
func parseDay(_ s: String) -> Date? { isoDayFormatter.date(from: String(s.prefix(10))) }
