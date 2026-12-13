import AppKit
import SwiftUI

/// Skjold-merkevaren: bakgrunn #0B0B0C, Skjold-gull #D9A441/#F0C46A, Sora og IBM Plex Mono (fra Ressurser/Fonts).
enum Tema {
    static let bakgrunn = Color(red: 0x0B / 255, green: 0x0B / 255, blue: 0x0C / 255)
    static let gull = Color(red: 0xD9 / 255, green: 0xA4 / 255, blue: 0x41 / 255)
    static let gullLys = Color(red: 0xF0 / 255, green: 0xC4 / 255, blue: 0x6A / 255)
    static let indigo = Color(red: 0.36, green: 0.33, blue: 0.86)
    static let tekst = Color.white
    static let dempet = Color.white.opacity(0.62)
    static let svak = Color.white.opacity(0.38)
    static let rod = Color(red: 0.94, green: 0.36, blue: 0.36)
    static let gronn = Color(red: 0.40, green: 0.80, blue: 0.52)
    static let kant = Color.white.opacity(0.10)
}

/// Bevegelse, med de samme verdiene som de andre Skjold-appene (drive/app/docs/bevegelse.md):
/// trykk 120 ms, ting som kommer inn 220–340 ms med en kurve som bremser ned, og fjær uten etterslag når noe slippes.
enum Bevegelse {
    /// Fjær for trykk og ting som slippes (rask, nesten uten etterslag).
    static let fjaer = Animation.spring(response: 0.28, dampingFraction: 0.92)
    /// Noe kommer inn (feillinjen, nytt innhold): 220 ms, bremser ned (cubic-bezier(.2,.8,.2,1)).
    static let inn = Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.22)
    /// Bytte av hele visningen (innlogging ↔ status): 340 ms.
    static let side = Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.34)
    /// Med «Reduser bevegelse»: bare en kort toning.
    static let toning = Animation.easeOut(duration: 0.15)
}

extension Font {
    static func sora(_ storrelse: CGFloat, _ vekt: Font.Weight = .regular) -> Font {
        let navn: String
        switch vekt {
        case .light, .thin, .ultraLight: navn = "Sora-Light"
        case .semibold, .bold, .heavy, .black: navn = "Sora-SemiBold"
        default: navn = "Sora-Regular"
        }
        return .custom(navn, size: storrelse)
    }

    static func plexMono(_ storrelse: CGFloat, _ vekt: Font.Weight = .regular) -> Font {
        .custom(vekt == .medium || vekt == .semibold || vekt == .bold ? "IBMPlexMono-Medium" : "IBMPlexMono-Regular", size: storrelse)
    }
}

extension View {
    /// Liquid Glass på macOS 26, ellers et materiale som reserve.
    @ViewBuilder
    func skjoldGlass(_ radius: CGFloat = 18) -> some View {
        #if compiler(>=6.2)
        if #available(macOS 26.0, *) {
            self.glassEffect(.regular, in: .rect(cornerRadius: radius))
        } else {
            self.background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Tema.kant))
        }
        #else
        self.background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Tema.kant))
        #endif
    }

    /// Sekundærknapp: glassknapp på macOS 26, ellers en kantlinje.
    @ViewBuilder
    func skjoldGlassKnapp() -> some View {
        #if compiler(>=6.2)
        if #available(macOS 26.0, *) {
            self.buttonStyle(.glass)
        } else {
            self.buttonStyle(Kantknapp())
        }
        #else
        self.buttonStyle(Kantknapp())
        #endif
    }
}

/// Hovedknappen: hvit kapsel med mørk tekst.
/// Krymper til 0,97 (brede knapper 0,985) mens den holdes, og fjærer tilbake. Står stille med «Reduser bevegelse».
struct Trykkrymp: ViewModifier {
    let trykket: Bool
    var skala: CGFloat = 0.97
    @Environment(\.accessibilityReduceMotion) private var redusert

    func body(content: Content) -> some View {
        content
            .scaleEffect(trykket && !redusert ? skala : 1)
            .animation(redusert ? nil : Bevegelse.fjaer, value: trykket)
    }
}

struct Kapselknapp: ButtonStyle {
    var aktiv = true

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.sora(14, .semibold))
            .foregroundStyle(Tema.bakgrunn)
            .padding(.horizontal, 22)
            .frame(height: 40)
            .frame(maxWidth: .infinity)
            .background(Capsule().fill(Color.white.opacity(aktiv ? (configuration.isPressed ? 0.8 : 1) : 0.35)))
            .contentShape(Capsule())
            .modifier(Trykkrymp(trykket: configuration.isPressed, skala: 0.985))
            .animation(.easeOut(duration: 0.12), value: aktiv)
    }
}

/// Reserve for glassknappen på eldre macOS.
struct Kantknapp: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.sora(13))
            .foregroundStyle(Tema.tekst)
            .padding(.horizontal, 16)
            .frame(height: 34)
            .background(Capsule().fill(Color.white.opacity(configuration.isPressed ? 0.14 : 0.07)))
            .overlay(Capsule().stroke(Tema.kant))
            .contentShape(Capsule())
            .modifier(Trykkrymp(trykket: configuration.isPressed))
    }
}

/// Svart bakgrunn med pustende glød øverst: indigo til venstre, Skjold-gull til høyre (samme mal som de andre
/// Skjold-appene ved oppsett og innlogging).
struct Glod: View {
    var varm = false
    @State private var pust = false
    @Environment(\.accessibilityReduceMotion) private var redusert

    var body: some View {
        GeometryReader { g in
            ZStack {
                Tema.bakgrunn
                RadialGradient(colors: [Tema.indigo.opacity(varm ? 0.30 : 0.42), .clear], center: .topLeading,
                               startRadius: 10, endRadius: g.size.width * (pust ? 0.75 : 0.62))
                RadialGradient(colors: [Tema.gull.opacity(varm ? 0.46 : 0.34), .clear], center: .topTrailing,
                               startRadius: 10, endRadius: g.size.width * (pust ? 0.68 : 0.80))
            }
        }
        .ignoresSafeArea()
        .animation(.easeInOut(duration: 0.34), value: varm)
        .onAppear {
            // Gløden puster rolig; med «Reduser bevegelse» står den stille.
            guard !redusert else { return }
            withAnimation(.easeInOut(duration: 4).repeatForever(autoreverses: true)) { pust = true }
        }
    }
}

/// Logoen: appikonet.
struct Logo: View {
    var storrelse: CGFloat = 36

    var body: some View {
        Image(nsImage: NSApplication.shared.applicationIconImage)
            .resizable()
            .interpolation(.high)
            .frame(width: storrelse, height: storrelse)
    }
}

/// Tekstfelt med ikon foran. Rød ramme når feltet har en feil.
struct Felt: View {
    let ikon: String
    let tittel: String
    @Binding var tekst: String
    var hemmelig = false
    var feil = false

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: ikon)
                .foregroundStyle(Tema.svak)
                .frame(width: 18)
            Group {
                if hemmelig {
                    SecureField(tittel, text: $tekst)
                } else {
                    TextField(tittel, text: $tekst)
                }
            }
            .textFieldStyle(.plain)
            .font(.sora(14))
            .foregroundStyle(Tema.tekst)
        }
        .padding(.horizontal, 14)
        .frame(height: 42)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.white.opacity(0.06)))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(feil ? Tema.rod : Tema.kant))
    }
}

/// Rød feillinje med ⓘ-ikon.
struct Feillinje: View {
    let tekst: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Image(systemName: "info.circle")
            Text(tekst).fixedSize(horizontal: false, vertical: true)
        }
        .font(.sora(12))
        .foregroundStyle(Tema.rod)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
