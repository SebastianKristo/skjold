import SwiftUI

/* ---------------- Skjold Torden: farger, skrift og Liquid Glass ---------------- */
// Skjold-merkevaren: Sora og IBM Plex Mono, Skjold-gull (#D9A441 / #F0C46A) som aksent og #0B0B0C som bunn.
// Himmelen bak er natteblå og skifter med været og tiden på døgnet (Himmel.swift). Teksten er alltid lys.
// Liquid Glass (glassEffect) på iOS/iPadOS/macOS 26, med materialer som reserve på eldre systemer.

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: alpha)
    }

    /// Fra «#rrggbb» (fargene i appvelgeren kommer fra serveren).
    init?(hexTekst: String?) {
        guard var t = hexTekst?.trimmingCharacters(in: .whitespaces) else { return nil }
        if t.hasPrefix("#") { t.removeFirst() }
        guard t.count == 6, let v = UInt32(t, radix: 16) else { return nil }
        self.init(hex: v)
    }
}

enum T {
    static let bunn = Color(hex: 0x0B0B0C)
    static let gull = Color(hex: 0xD9A441)
    static let gullLys = Color(hex: 0xF0C46A)
    static let paGull = Color(hex: 0x16130C)

    static let tekst = Color.white
    static let dempet = Color.white.opacity(0.68)
    static let svak = Color.white.opacity(0.45)
    static let linje = Color.white.opacity(0.12)

    /// Kulde (blå) og varme (oransje) på temperaturene.
    static let kald = Color(hex: 0x8DB8FF)
    static let varm = Color(hex: 0xF5A26B)
    static let regn = Color(hex: 0x6FD3E8)
    static let regnMork = Color(hex: 0x3C8FB0)
    static let rod = Color(hex: 0xFF6B5E)
    static let gronn = Color(hex: 0x4FC58A)
    static let lilla = Color(hex: 0xA88CFF)

    static func temp(_ v: Double?) -> Color { (v ?? 0) <= 0 ? kald : varm }

    static func farevarsel(_ nivaa: String?) -> Color {
        switch nivaa?.lowercased() { case "rødt", "rod", "red": return rod; case "oransje", "orange": return Color(hex: 0xF2954B); default: return Color(hex: 0xF2CF4B) }
    }
}

enum S {
    /// Sora. Vektene som følger med appen er Regular og SemiBold.
    static func sora(_ storrelse: CGFloat, _ vekt: Font.Weight = .regular, _ stil: Font.TextStyle = .body) -> Font {
        let navn = (vekt == .regular || vekt == .light || vekt == .thin || vekt == .ultraLight) ? "Sora-Regular" : "Sora-SemiBold"
        return Font.custom(navn, size: storrelse, relativeTo: stil)
    }

    static func mono(_ storrelse: CGFloat, _ vekt: Font.Weight = .medium, _ stil: Font.TextStyle = .caption) -> Font {
        Font.custom(vekt == .semibold || vekt == .bold ? "IBMPlexMono-SemiBold" : "IBMPlexMono-Medium", size: storrelse, relativeTo: stil)
    }

    /// De store tallene (temperaturen nå).
    static func tall(_ storrelse: CGFloat) -> Font { Font.custom("Sora-SemiBold", size: storrelse, relativeTo: .largeTitle) }
}

/* ---------------- Liquid Glass med reserve ---------------- */

extension View {
    /// Glassflate i en form. iOS/macOS 26: Liquid Glass. Eldre: tynt materiale med en svak kant.
    @ViewBuilder
    func glass<Form: Shape>(_ form: Form, tonet: Color? = nil, interaktiv: Bool = false) -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            let g: Glass = tonet.map { Glass.regular.tint($0) } ?? Glass.regular
            self.glassEffect(interaktiv ? g.interactive() : g, in: form)
        } else {
            self
                .background(.ultraThinMaterial, in: form)
                .background { if let tonet { form.fill(tonet.opacity(0.35)) } }
                .overlay { form.stroke(Color.white.opacity(0.14), lineWidth: 0.7) }
        }
    }

    /// Kortene: glass med en svak farge (blå mot turkis), som i designet.
    func kort(radius: CGFloat = 30, tone: Color = Color(hex: 0x3550C8)) -> some View {
        self
            .background {
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .fill(LinearGradient(colors: [tone.opacity(0.34), Color(hex: 0x1C7C94).opacity(0.16), Color.white.opacity(0.03)],
                                         startPoint: .topLeading, endPoint: .bottomTrailing))
            }
            .glass(RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

/// Grupperer glassflater som står tett (iOS/macOS 26), så de smelter sammen. Ellers bare innholdet.
struct GlassGruppe<Innhold: View>: View {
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

/// Skjold-merket: fem kapsler fra en felles topp.
struct SkjoldMerke: View {
    var hoyde: CGFloat = 18
    var farge: Color = T.gullLys

    var body: some View {
        let b = hoyde * 169.12 / 117.65
        Canvas { c, str in
            let sk = str.height / 117.65
            let staver: [(CGFloat, CGFloat)] = [(0, 58.82), (36.76, 88.24), (73.53, 117.65), (110.29, 88.24), (147.06, 58.82)]
            for (x, h) in staver {
                let r = CGRect(x: x * sk, y: 0, width: 22.06 * sk, height: h * sk)
                c.fill(Path(roundedRect: r, cornerRadius: 11.03 * sk), with: .color(farge))
            }
        }
        .frame(width: b, height: hoyde)
        .accessibilityHidden(true)
    }
}

/// Rund avatar: bildet fra serveren, ellers forbokstavene.
struct Avatar: View {
    let bruker: Bruker?
    var storrelse: CGFloat = 34

    var body: some View {
        let navn = bruker?.visningsnavn ?? "?"
        let forbokstaver = navn.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined().uppercased()
        ZStack {
            Circle().fill(LinearGradient(colors: [T.gullLys, T.gull], startPoint: .top, endPoint: .bottom))
            Text(forbokstaver.isEmpty ? "?" : forbokstaver)
                .font(S.sora(storrelse * 0.38, .semibold))
                .foregroundStyle(T.paGull)
            if let u = TordenAPI.bildeURL(bruker?.bilde) {
                AsyncImage(url: u) { b in b.resizable().scaledToFill() } placeholder: { Color.clear }
                    .clipShape(Circle())
            }
        }
        .frame(width: storrelse, height: storrelse)
        .overlay { if bruker?.via == "skjold" { Circle().stroke(T.gullLys, lineWidth: 1.5).padding(-2.5) } }
        .accessibilityHidden(true)
    }
}
