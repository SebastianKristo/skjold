import SwiftUI

/* ---------------- Skjold Huske: tema, skrift og Liquid Glass ---------------- */
// Fargene kommer fra designtokenene (Shared/DesignTokens.swift, generert fra shared/design/tokens.json), aldri hex her.
// Mørk modus bruker stilen Glass, lys modus Papir. Skjold-gull er DS.SkjoldKonto. Listefargene kommer fra serveren.
// Liquid Glass (glassEffect) på iOS/iPadOS/macOS 26, med materialer som reserve på eldre systemer.

enum HuskeFarge {
    static func stil(_ s: ColorScheme) -> DS.Stil { s == .dark ? .glass : .papir }
    static func f(_ farge: DS.Farge, _ s: ColorScheme) -> Color { DS.color(farge, stil: stil(s)) }

    static let gull: Color = DS.SkjoldKonto.markAccent
    static let gullMork: Color = DS.SkjoldKonto.fillEnd
    static let paGull: Color = DS.SkjoldKonto.onFill

    /// De faste listene: Skjold-fargene fra designtokenene. Flagget er gullbåndet (Skjold-gull), se `smartFyll`.
    static func smart(_ id: String) -> Color {
        switch id {
        case "na": return DS.category(.amber)
        case "fremover": return DS.category(.purple)
        case "alt": return DS.category(.teal)
        case "merket": return gullMork
        case "haster": return DS.category(.red)
        case "meg": return DS.category(.blue)
        default: return DS.category(.neutral)
        }
    }

    /// Fyllet på kortet for en fast liste: en myk toning i listefargen (gull for Flagget).
    static func smartFyll(_ id: String) -> LinearGradient {
        if id == "merket" {
            return LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd], startPoint: .topLeading, endPoint: .bottomTrailing)
        }
        let c = smart(id)
        return LinearGradient(colors: [c.opacity(0.78), c], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    /// Teksten og ikonet på kortet (mørkt på gull, ellers lyst).
    static func paSmart(_ id: String) -> Color { id == "merket" ? paGull : DS.onCategory }

    static func smartSymbol(_ id: String) -> String {
        switch id {
        case "na": return "sun.max.fill"
        case "fremover": return "calendar"
        case "alt": return "tray.full.fill"
        case "merket": return "bookmark.fill"
        case "haster": return "exclamationmark.2"
        case "meg": return "person.crop.circle.fill"
        default: return "checkmark"
        }
    }

    /// Fargen serveren har gitt lista («#d9a441»). Uten farge: gull.
    static func liste(_ hex: String?) -> Color {
        guard let hex, let c = HuskeFarge.fraServer(hex) else { return gull }
        return c
    }

    /// Leser en farge fra data serveren sender (#rrggbb). Ingen faste farger i koden.
    static func fraServer(_ s: String) -> Color? {
        var t = s.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.hasPrefix("#") { t.removeFirst() }
        guard t.count == 6, let v = UInt32(t, radix: 16) else { return nil }
        return Color(.sRGB, red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255, opacity: 1)
    }
}

enum HuskeSkrift {
    static func sora(_ storrelse: CGFloat, _ vekt: Font.Weight = .regular, relativTil stil: Font.TextStyle = .body) -> Font {
        let navn = vekt == .regular || vekt == .light ? "Sora-Regular" : "Sora-SemiBold"
        return Font.custom(navn, size: storrelse, relativeTo: stil).weight(vekt)
    }

    static func mono(_ storrelse: CGFloat, relativTil stil: Font.TextStyle = .caption) -> Font {
        Font.custom("IBMPlexMono-SemiBold", size: storrelse, relativeTo: stil)
    }
}

/* ---------------- Liquid Glass med reserve ---------------- */

extension View {
    /// Glassflate i en form. iOS/macOS 26: Liquid Glass. Eldre: tynt materiale med en svak kant.
    @ViewBuilder
    func huskeGlass<S: Shape>(_ form: S, tonet: Color? = nil, interaktiv: Bool = false) -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            if let tonet {
                self.glassEffect(interaktiv ? Glass.regular.tint(tonet).interactive() : Glass.regular.tint(tonet), in: form)
            } else {
                self.glassEffect(interaktiv ? Glass.regular.interactive() : Glass.regular, in: form)
            }
        } else {
            self
                .background(.ultraThinMaterial, in: form)
                .background { if let tonet { form.fill(tonet.opacity(0.35)) } }
                .overlay { form.stroke(Color.primary.opacity(0.10), lineWidth: 0.5) }
        }
    }

    /// Kort på bakgrunnen (de faste listene, detaljfeltene).
    func huskeKort(_ s: ColorScheme, radius: CGFloat = DS.Radius.lg) -> some View {
        self.background(HuskeFarge.f(.surfaceRaised, s).opacity(s == .dark ? 0.72 : 1), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(HuskeFarge.f(.lineSubtle, s), lineWidth: 0.5) }
    }
}

/* ---------------- Knapper i systemets stil ---------------- */

extension View {
    /// Hovedknappen (den runde +, ✓ i arkene): fylt Liquid Glass på iOS/macOS 26, ellers fylt knapp.
    @ViewBuilder
    func huskeHovedknapp() -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            self.buttonStyle(.glassProminent)
        } else {
            self.buttonStyle(.borderedProminent)
        }
    }

    /// Vanlig glassknapp (X i arkene, ikonene over tastaturet), ellers kantet knapp.
    @ViewBuilder
    func huskeGlassknapp() -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            self.buttonStyle(.glass)
        } else {
            self.buttonStyle(.bordered)
        }
    }
}

/// Grupperer glassflater som står tett (iOS/macOS 26), så de smelter sammen. Ellers bare innholdet.
struct HuskeGlassGruppe<Innhold: View>: View {
    var avstand: CGFloat = 12
    @ViewBuilder var innhold: () -> Innhold

    var body: some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            GlassEffectContainer(spacing: avstand) { innhold() }
        } else {
            innhold()
        }
    }
}

/// Bakgrunnen: mørk flate med en pustende glød øverst (indigo til venstre, Skjold-gull til høyre).
struct HuskeBakgrunn: View {
    @Environment(\.colorScheme) private var s
    @Environment(\.accessibilityReduceMotion) private var reduser
    @State private var puster = false

    var body: some View {
        ZStack(alignment: .top) {
            HuskeFarge.f(.surface, s)
            GeometryReader { g in
                ZStack {
                    RadialGradient(colors: [DS.category(.purple).opacity(s == .dark ? 0.40 : 0.16), .clear],
                                   center: .topLeading, startRadius: 0, endRadius: max(g.size.width * 0.75, 260))
                    RadialGradient(colors: [HuskeFarge.gullMork.opacity(s == .dark ? 0.30 : 0.18), .clear],
                                   center: .topTrailing, startRadius: 0, endRadius: max(g.size.width * 0.65, 240))
                }
                .frame(height: min(g.size.height, 420))
                .opacity(puster ? 1 : 0.78)
            }
        }
        .ignoresSafeArea()
        .onAppear {
            guard !reduser else { return }
            withAnimation(.easeInOut(duration: 4).repeatForever(autoreverses: true)) { puster = true }
        }
    }
}

/// Rund avatar med forbokstaver.
struct HuskeAvatar: View {
    let tekst: String
    var farge: Color = HuskeFarge.gull
    var storrelse: CGFloat = 20

    var body: some View {
        Text(tekst.prefix(2).uppercased())
            .font(HuskeSkrift.sora(storrelse * 0.42, .semibold))
            .foregroundStyle(DS.onCategory)
            .frame(width: storrelse, height: storrelse)
            .background(farge, in: Circle())
            .accessibilityHidden(true)
    }
}

/// Skjold-merket (fem stolper fra en felles topp) i gull.
struct HuskeMerke: View {
    var hoyde: CGFloat = 16
    var body: some View {
        SkjoldKontoMerke(height: hoyde, color: HuskeFarge.gull, middle: HuskeFarge.gull)
    }
}
