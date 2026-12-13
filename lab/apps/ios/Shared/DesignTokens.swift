// GENERERT av scripts/design-tokens.mjs fra shared/design/tokens.json – ikke rediger.
// Designtokens for iOS. Fargene ligger i DesignTokens.xcassets (Any/Dark og økt kontrast); modus følger colorScheme,
// stilen (papir/glass) velges i kode. Se docs/designsystem.md.
//
// Bruk:
//   .foregroundStyle(DS.color(.textPrimary, stil: .papir))
//   .background(DSFyll(.surfaceRaised))          // stilen hentes fra miljøet (.environment(\.dsStil, .glass))
//   .font(.ds(.body))                             // systemfont, skalerer med Dynamic Type
//   .padding(DS.Space.lg)

import SwiftUI

enum DS {
    /// Visuell stil. Glass har bare mørk modus (Q13): i lys modus gir glass samme farger som papir.
    enum Stil: String, CaseIterable, Sendable {
        case papir
        case glass

        fileprivate var assetPrefix: String {
            switch self {
            case .papir: return "DSPapir"
            case .glass: return "DSGlass"
            }
        }
    }

    /// Semantiske farger.
    enum Farge: String, CaseIterable, Sendable {
        case surface
        case surfaceRaised
        case surfaceSunken
        case line
        case textPrimary
        case textSecondary
        case textTertiary
        case accent
        case onAccent
        case success
        case onSuccess
        case warning
        case onWarning
        case danger
        case onDanger
        case focus
        case scrim
        case surfaceField
        case surfaceChip
        case surfaceOverlay
        case lineSubtle
        case info
        case onInfo
        case successSoft
        case warningSoft
        case dangerSoft
        case navInk
        case qrInk
        case qrPaper

        fileprivate var assetSuffix: String {
            switch self {
            case .surface: return "Surface"
            case .surfaceRaised: return "SurfaceRaised"
            case .surfaceSunken: return "SurfaceSunken"
            case .line: return "Line"
            case .textPrimary: return "TextPrimary"
            case .textSecondary: return "TextSecondary"
            case .textTertiary: return "TextTertiary"
            case .accent: return "Accent"
            case .onAccent: return "OnAccent"
            case .success: return "Success"
            case .onSuccess: return "OnSuccess"
            case .warning: return "Warning"
            case .onWarning: return "OnWarning"
            case .danger: return "Danger"
            case .onDanger: return "OnDanger"
            case .focus: return "Focus"
            case .scrim: return "Scrim"
            case .surfaceField: return "SurfaceField"
            case .surfaceChip: return "SurfaceChip"
            case .surfaceOverlay: return "SurfaceOverlay"
            case .lineSubtle: return "LineSubtle"
            case .info: return "Info"
            case .onInfo: return "OnInfo"
            case .successSoft: return "SuccessSoft"
            case .warningSoft: return "WarningSoft"
            case .dangerSoft: return "DangerSoft"
            case .navInk: return "NavInk"
            case .qrInk: return "QrInk"
            case .qrPaper: return "QrPaper"
            }
        }
    }

    /// Kategorifarger (fyll). Tekst og ikon oppå bruker DS.onCategory (≥ 4.5:1).
    enum Kategori: String, CaseIterable, Sendable {
        case blue
        case red
        case purple
        case green
        case teal
        case pink
        case amber
        case brown
        case neutral

        fileprivate var assetName: String {
            switch self {
            case .blue: return "DSCategoryBlue"
            case .red: return "DSCategoryRed"
            case .purple: return "DSCategoryPurple"
            case .green: return "DSCategoryGreen"
            case .teal: return "DSCategoryTeal"
            case .pink: return "DSCategoryPink"
            case .amber: return "DSCategoryAmber"
            case .brown: return "DSCategoryBrown"
            case .neutral: return "DSCategoryNeutral"
            }
        }
    }

    /// Fargen for en token i en stil. Lys/mørk og økt kontrast velges av systemet (asset-katalogen).
    static func color(_ farge: Farge, stil: Stil) -> Color {
        Color(stil.assetPrefix + farge.assetSuffix, bundle: nil)
    }

    static func category(_ kategori: Kategori) -> Color {
        Color(kategori.assetName, bundle: nil)
    }

    static var onCategory: Color { Color("DSOnCategory", bundle: nil) }
    /// Tekst på en lys farge brukeren har valgt selv (velges etter luminansen i stedet for onCategory).
    static var onCategoryLight: Color { Color("DSOnCategoryLight", bundle: nil) }

    /// Tekststiler. size/lineHeight er tokenverdiene i pt; textStyle er iOS-stilen som styrer Dynamic Type.
    enum Tekst: String, CaseIterable, Sendable {
        case caption
        case footnote
        case subheadline
        case callout
        case body
        case headline
        case title3
        case title2
        case largeTitle

        var size: CGFloat {
            switch self {
            case .caption: return 11
            case .footnote: return 12
            case .subheadline: return 13
            case .callout: return 14
            case .body: return 16
            case .headline: return 18
            case .title3: return 22
            case .title2: return 28
            case .largeTitle: return 44
            }
        }

        var lineHeight: CGFloat {
            switch self {
            case .caption: return 14
            case .footnote: return 16
            case .subheadline: return 18
            case .callout: return 20
            case .body: return 24
            case .headline: return 24
            case .title3: return 28
            case .title2: return 34
            case .largeTitle: return 52
            }
        }

        var weight: Font.Weight {
            switch self {
            case .caption: return .medium
            case .footnote: return .regular
            case .subheadline: return .regular
            case .callout: return .regular
            case .body: return .regular
            case .headline: return .semibold
            case .title3: return .semibold
            case .title2: return .bold
            case .largeTitle: return .bold
            }
        }

        var textStyle: Font.TextStyle {
            switch self {
            case .caption: return .caption2
            case .footnote: return .caption
            case .subheadline: return .footnote
            case .callout: return .subheadline
            case .body: return .body
            case .headline: return .headline
            case .title3: return .title3
            case .title2: return .title
            case .largeTitle: return .largeTitle
            }
        }

        /// Ekstra linjeavstand for å nå lineHeight (SwiftUI legger den mellom linjene).
        var lineSpacing: CGFloat { max(0, lineHeight - size * 1.2) }
    }

    /// «Logg inn med Skjold»: faste merkefarger (like i alle stiler og moduser).
    enum SkjoldKonto {
        static let fillStart = Color(.sRGB, red: 0.9412, green: 0.7686, blue: 0.4157, opacity: 1)
        static let fillEnd = Color(.sRGB, red: 0.851, green: 0.6431, blue: 0.2549, opacity: 1)
        static let onFill = Color(.sRGB, red: 0.0431, green: 0.0431, blue: 0.0471, opacity: 1)
        static let secondarySurface = Color(.sRGB, red: 0.0431, green: 0.0431, blue: 0.0471, opacity: 1)
        static let secondaryText = Color(.sRGB, red: 0.949, green: 0.949, blue: 0.9333, opacity: 1)
        static let secondaryBorder = Color(.sRGB, red: 0.851, green: 0.6431, blue: 0.2549, opacity: 1)
        static let markAccent = Color(.sRGB, red: 0.9412, green: 0.7686, blue: 0.4157, opacity: 1)
        static let focus = Color(.sRGB, red: 0.9412, green: 0.7686, blue: 0.4157, opacity: 1)
        static let ringCloud = Color(.sRGB, red: 0.9412, green: 0.7686, blue: 0.4157, opacity: 1)
        static let ringBilder = Color(.sRGB, red: 0.8784, green: 0.4392, blue: 0.3529, opacity: 1)
        static let ringMedia = Color(.sRGB, red: 0.6902, green: 0.2902, blue: 0.6039, opacity: 1)
        static let ringSkriv = Color(.sRGB, red: 0.4784, green: 0.549, blue: 1, opacity: 1)
        static let ringNotat = Color(.sRGB, red: 0.3725, green: 0.702, blue: 0.6314, opacity: 1)
    }

    enum Space {
        static let xs: CGFloat = 4
        static let sm: CGFloat = 8
        static let md: CGFloat = 12
        static let lg: CGFloat = 16
        static let xl: CGFloat = 24
        static let xxl: CGFloat = 32
    }

    enum Radius {
        static let sm: CGFloat = 8
        static let md: CGFloat = 12
        static let lg: CGFloat = 16
        static let xl: CGFloat = 20
        static let full: CGFloat = 999
    }

    struct Skygge: Sendable {
        let y: CGFloat
        let blur: CGFloat
        let alpha: Double

        static let low = Skygge(y: 1, blur: 3, alpha: 0.08)
        static let mid = Skygge(y: 4, blur: 12, alpha: 0.12)
        static let high = Skygge(y: 12, blur: 32, alpha: 0.2)
    }

    /// Lag (zIndex).
    enum Z {
        static let base: Double = 0
        static let raised: Double = 10
        static let sticky: Double = 100
        static let nav: Double = 200
        static let sheet: Double = 300
        static let toast: Double = 400
    }

    /// Bevegelse. Varigheter i sekunder. animation(…, reduce:) gir nil når «Reduser bevegelse» er på.
    enum Motion {
        static let fast: Double = 0.15
        static let normal: Double = 0.25
        static let slow: Double = 0.4
        static let page: Double = 0.26
        static let back: Double = 0.22
        static let press: Double = 0.09
        static let release: Double = 0.3
        static let reduced: Double = 0
        static let distancePage: Double = 18
        static let distanceBack: Double = 12
        static let distanceList: Double = 6
        static let scalePress: CGFloat = 0.97
        static let scalePressCard: CGFloat = 0.985
        static let scaleSheet: CGFloat = 0.96
        static let stagger: Double = 0.025
        static let staggerMax: Int = 8
        static let reducedFade: Double = 0.15

        /// Fjær for dra, sveip og slipp (nesten ingen overskyting). Ved «Reduser bevegelse»: kort toning i stedet.
        static let springStiffness: Double = 380
        static let springDamping: Double = 34
        static func spring(reduce: Bool = false, initialVelocity: Double = 0) -> Animation {
            if reduce { return .easeOut(duration: reducedFade) }
            return .interpolatingSpring(mass: 1, stiffness: springStiffness, damping: springDamping, initialVelocity: initialVelocity)
        }

        enum Easing: Sendable {
            case standard
            case enter
            case exit
            case emphasized
            case release
        }

        static func animation(_ duration: Double, easing: Easing = .standard, reduce: Bool = false) -> Animation? {
            if reduce { return nil }
            switch easing {
            case .standard: return Animation.timingCurve(0.2, 0, 0, 1, duration: duration)
            case .enter: return Animation.timingCurve(0, 0, 0.2, 1, duration: duration)
            case .exit: return Animation.timingCurve(0.4, 0, 1, 1, duration: duration)
            case .emphasized: return Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: duration)
            case .release: return Animation.timingCurve(0.34, 1.3, 0.64, 1, duration: duration)
            }
        }
    }
}

extension Font {
    /// Systemfonten i en tokenstil (skalerer med Dynamic Type).
    static func ds(_ stil: DS.Tekst) -> Font {
        .system(stil.textStyle, design: .default, weight: stil.weight)
    }

    /// En egen font (f.eks. Papir-fontene) i tokenstørrelsen, skalert relativt til tekststilen.
    static func ds(_ stil: DS.Tekst, custom navn: String) -> Font {
        .custom(navn, size: stil.size, relativeTo: stil.textStyle).weight(stil.weight)
    }
}

private struct DSStilKey: EnvironmentKey {
    static let defaultValue: DS.Stil = .papir
}

extension EnvironmentValues {
    /// Valgt stil (papir/glass) for DSFyll. Modus følger colorScheme.
    var dsStil: DS.Stil {
        get { self[DSStilKey.self] }
        set { self[DSStilKey.self] = newValue }
    }
}

/// En fargetoken som ShapeStyle: stilen leses fra miljøet (\.dsStil).
struct DSFyll: ShapeStyle {
    let farge: DS.Farge

    init(_ farge: DS.Farge) {
        self.farge = farge
    }

    func resolve(in environment: EnvironmentValues) -> Color {
        DS.color(farge, stil: environment.dsStil)
    }
}

extension View {
    /// Skygge fra tokenene.
    func dsShadow(_ skygge: DS.Skygge) -> some View {
        shadow(color: Color.black.opacity(skygge.alpha), radius: skygge.blur / 2, x: 0, y: skygge.y)
    }
}
