import SwiftUI

/* ---------------- «Logg inn med Skjold» ---------------- */
// Den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md i samle-repoet), lik den i Skjold Media og
// Skjold Notat: kapsel, Skjold-kontomerket (fem stolper) og «Logg inn med Skjold». Fargene kommer fra designtokenene
// (DS.SkjoldKonto i shared/design/tokens.json), aldri hex her.
// Delt mellom Skjoldlab-appen, Kalender for iPhone/iPad og Kalender for Mac (project.yml).
// Knappen vises bare når serveren sier at innlogging med Skjold er mulig (skjoldInnlogging i /api/discovery).

/// Skjold-kontomerket: fem stolper som henger fra en felles topp. `color` på stolpene, `middle` på den midterste.
struct SkjoldKontoMerke: View {
    var height: CGFloat = 16
    var color: Color = DS.SkjoldKonto.secondaryText
    var middle: Color = DS.SkjoldKonto.markAccent

    var body: some View {
        Canvas { context, size in
            let scale: CGFloat = size.height / 117.65
            let bars: [(x: CGFloat, h: CGFloat)] = [(0, 58.82), (36.76, 88.24), (73.53, 117.65), (110.29, 88.24), (147.06, 58.82)]
            for (i, bar) in bars.enumerated() {
                let rect = CGRect(x: bar.x * scale, y: 0, width: 22.06 * scale, height: bar.h * scale)
                context.fill(Path(roundedRect: rect, cornerRadius: 11.03 * scale), with: .color(i == 2 ? middle : color))
            }
        }
        .frame(width: height * 169.12 / 117.65, height: height)
        .accessibilityHidden(true)
    }
}

/// «Logg inn med Skjold». Primær: gull med mørk tekst. Sekundær: mørk med gull kant (når en annen knapp er hovedknappen).
/// 52 høy på iPhone/iPad, 44 på Mac. Trykk krymper litt, tastaturfokus gir gull ring, `isLoading` viser en spinner.
struct SkjoldKontoKnapp: View {
    enum Variant { case primary, secondary }

    var title: String = "Logg inn med Skjold"
    var variant: Variant = .primary
    var isLoading: Bool = false
    let action: () -> Void

    #if os(macOS)
    private let height: CGFloat = 44, markHeight: CGFloat = 14, fontSize: CGFloat = 15, gap: CGFloat = 8
    #else
    private let height: CGFloat = 52, markHeight: CGFloat = 16, fontSize: CGFloat = 16, gap: CGFloat = 10
    #endif

    private var ink: Color { variant == .primary ? DS.SkjoldKonto.onFill : DS.SkjoldKonto.secondaryText }

    var body: some View {
        Button(action: action) {
            HStack(spacing: gap) {
                if isLoading {
                    ProgressView().tint(ink).scaleEffect(0.8).frame(width: markHeight * 169.12 / 117.65, height: markHeight)
                } else {
                    SkjoldKontoMerke(height: markHeight, color: ink,
                                     middle: variant == .primary ? DS.SkjoldKonto.onFill : DS.SkjoldKonto.markAccent)
                }
                Text(title).lineLimit(1)
            }
            // Sora SemiBold når fonten finnes, ellers systemfonten (SwiftUI faller tilbake av seg selv).
            .font(.custom("Sora-SemiBold", size: fontSize, relativeTo: .body).weight(.semibold))
            .foregroundStyle(ink)
            .padding(.horizontal, 22)
            .frame(maxWidth: .infinity, minHeight: height)
            .background { bakgrunn }
            .contentShape(Capsule())
        }
        .buttonStyle(SkjoldKontoKnappStil(variant: variant))
        .disabled(isLoading)
        .accessibilityLabel(title)
        .accessibilityIdentifier("skjoldInnlogging")
    }

    @ViewBuilder private var bakgrunn: some View {
        switch variant {
        case .primary:
            Capsule().fill(LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd],
                                          startPoint: .topLeading, endPoint: .bottomTrailing))
        case .secondary:
            Capsule().fill(DS.SkjoldKonto.secondarySurface)
                .overlay { Capsule().strokeBorder(DS.SkjoldKonto.secondaryBorder, lineWidth: 1.5) }
        }
    }
}

/// Trykk (98 % og litt mørkere), gull fokusring utenfor kanten og 45 % synlighet når knappen er av.
private struct SkjoldKontoKnappStil: ButtonStyle {
    let variant: SkjoldKontoKnapp.Variant

    func makeBody(configuration: Configuration) -> some View {
        StilKropp(configuration: configuration, variant: variant)
    }

    private struct StilKropp: View {
        let configuration: ButtonStyleConfiguration
        let variant: SkjoldKontoKnapp.Variant
        @Environment(\.isEnabled) private var isEnabled
        @Environment(\.isFocused) private var isFocused
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            configuration.label
                .overlay {
                    if configuration.isPressed {
                        Capsule().fill(variant == .primary ? DS.SkjoldKonto.onFill.opacity(0.10) : DS.SkjoldKonto.secondaryBorder.opacity(0.08))
                            .allowsHitTesting(false)
                    }
                }
                .overlay {
                    if isFocused {
                        Capsule().inset(by: -5).stroke(DS.SkjoldKonto.focus, lineWidth: 2).allowsHitTesting(false)
                    }
                }
                .scaleEffect(configuration.isPressed && !reduceMotion ? 0.98 : 1)
                .opacity(isEnabled ? 1 : 0.45)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.12), value: configuration.isPressed)
        }
    }
}

/// «eller med brukernavn og passord» mellom Skjold-knappen og passordskjemaet.
struct SkjoldKontoSkille: View {
    var label: String = "eller med brukernavn og passord"
    var color: Color = .secondary

    var body: some View {
        HStack(spacing: 12) {
            Rectangle().fill(color.opacity(0.35)).frame(height: 0.5)
            Text(label).font(.footnote).foregroundStyle(color).lineLimit(1).fixedSize()
            Rectangle().fill(color.opacity(0.35)).frame(height: 0.5)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Spør serveren om «Logg inn med Skjold» er mulig (skjoldInnlogging i /api/discovery). Svarer false ved feil.
enum SkjoldInnloggingSjekk {
    static func mulig(base: String) async -> Bool {
        var b: String = base.trimmingCharacters(in: .whitespacesAndNewlines)
        while b.hasSuffix("/") { b.removeLast() }
        guard let url = URL(string: b + "/api/discovery") else { return false }
        var req = URLRequest(url: url)
        req.timeoutInterval = 6
        req.cachePolicy = .reloadIgnoringLocalCacheData
        guard let pair = try? await HomelabHTTP.session.data(for: req),
              (pair.1 as? HTTPURLResponse)?.statusCode == 200,
              let obj = (try? JSONSerialization.jsonObject(with: pair.0)) as? [String: Any] else { return false }
        return (obj["skjoldInnlogging"] as? Bool) == true
    }
}
