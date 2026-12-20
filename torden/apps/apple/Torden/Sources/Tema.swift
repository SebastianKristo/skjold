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

    // Den eksisterende blågrå flaten i Tordens stedsmeny, også brukt ved redigering.
    static let vaerPanelTopp = Color(hex: 0x232A35)
    static let vaerPanelBunn = Color(hex: 0x1A1F27)
    static var vaerPanelBakgrunn: LinearGradient {
        LinearGradient(colors: [vaerPanelTopp, vaerPanelBunn], startPoint: .top, endPoint: .bottom)
    }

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

    /// Kortene over himmelen: Liquid Glass i et avrundet rektangel (iOS/macOS 26), slik Apple beskriver egne glassflater.
    /// Ingen farget flate under glasset. Eldre systemer: tynt materiale med en svak kant.
    @ViewBuilder
    func kort(radius: CGFloat = 30) -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            self.glassEffect(.regular, in: .rect(cornerRadius: radius))
        } else {
            self
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
                .overlay { RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Color.white.opacity(0.12), lineWidth: 0.7) }
        }
    }
}

extension View {
    /// Seksjon i et ark: en rolig fylt flate, ikke glass (arket er allerede glass; ikke glass på glass).
    func seksjon(radius: CGFloat = 24) -> some View {
        self.background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

extension View {
    /// Lar glassflater i en `GlassGruppe` smelte over i hverandre (morphing) når valget flytter seg eller de dukker opp.
    @ViewBuilder
    func glassID<ID: Hashable & Sendable>(_ id: ID, i navnerom: Namespace.ID) -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            self.glassEffectID(id, in: navnerom)
        } else {
            self
        }
    }

    /// Hovedknapp: fremhevet glass i Skjold-gull på iOS/macOS 26, gullkapsel ellers.
    @ViewBuilder
    func gullKnapp() -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            self.buttonStyle(.glassProminent).tint(T.gull).foregroundStyle(T.paGull)
        } else {
            self.buttonStyle(GullKapselStil())
        }
    }

    /// Vanlig knapp: glass på iOS/macOS 26, glasskapsel med materiale ellers.
    @ViewBuilder
    func glassKnapp() -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            self.buttonStyle(.glass)
        } else {
            self.buttonStyle(GlassKapselStil())
        }
    }

    /// Myk overgang der innholdet glir inn under de flytende glasskontrollene (iOS 26).
    @ViewBuilder
    func mykKant() -> some View {
        #if os(iOS)
        if #available(iOS 26.0, *) {
            self.scrollEdgeEffectStyle(.soft, for: .all)
        } else {
            self
        }
        #else
        self
        #endif
    }

    /// Himmelen fortsetter (speilet og uskarpt) under sidepanel og verktøylinjer på iPad og Mac (iOS/macOS 26).
    @ViewBuilder
    func bakgrunnForlenget() -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            self.backgroundExtensionEffect()
        } else {
            self
        }
    }

    /// Tekstfelt: en rolig fylt kapsel. Ikke glass, for feltene står i ark og kort som allerede er glass.
    func glassFelt(hoyde: CGFloat = 48) -> some View {
        self
            .textFieldStyle(.plain)
            .font(S.sora(16))
            .foregroundStyle(T.tekst)
            .padding(.horizontal, 16)
            .frame(height: hoyde)
            .background(Color.white.opacity(0.08), in: Capsule())
    }
}

/// Reserve for `.glassProminent` på eldre systemer.
struct GullKapselStil: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(S.sora(15, .semibold))
            .foregroundStyle(T.paGull)
            .padding(.horizontal, 18).padding(.vertical, 11)
            .background(T.gullLys, in: Capsule())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
    }
}

/// Reserve for `.glass` på eldre systemer.
struct GlassKapselStil: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(S.sora(15, .semibold))
            .foregroundStyle(T.tekst)
            .padding(.horizontal, 18).padding(.vertical, 11)
            .background(.ultraThinMaterial, in: Capsule())
            .overlay { Capsule().stroke(Color.white.opacity(0.14), lineWidth: 0.7) }
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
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
            if bruker?.via == "lokal" {
                // Uten innlogging: et personsymbol i stedet for forbokstaver.
                Image(systemName: "person.fill")
                    .font(.system(size: storrelse * 0.42, weight: .semibold))
                    .foregroundStyle(T.paGull)
            } else {
                Text(forbokstaver.isEmpty ? "?" : forbokstaver)
                    .font(S.sora(storrelse * 0.38, .semibold))
                    .foregroundStyle(T.paGull)
            }
            if let u = TordenAPI.bildeURL(bruker?.bilde) {
                AsyncImage(url: u) { b in b.resizable().scaledToFill() } placeholder: { Color.clear }
                    .clipShape(Circle())
            }
        }
        .frame(width: storrelse, height: storrelse)
        .overlay {
            if bruker?.via == "skjold" {
                let farger = ["#f0c46a", "#e0705a", "#b04a9a", "#7a8cff", "#5fb3a1"]
                ZStack {
                    ForEach(farger.indices, id: \.self) { i in
                        Circle().trim(from: 0, to: 65 / 360)
                            .stroke(Color(hex: farger[i]), style: StrokeStyle(lineWidth: storrelse / 20, lineCap: .round))
                            .rotationEffect(.degrees(Double(i) * 72 - 122.5))
                    }
                }
                .padding(-storrelse / 14)
            }
        }
        .accessibilityHidden(true)
    }
}
