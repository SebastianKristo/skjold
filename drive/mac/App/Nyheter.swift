import SwiftUI

// «Nytt i Skjold Drive» i Finder-appen: et lite ark i vinduet etter en oppdatering, og «Hva er nytt» i vinduet og i
// menylinjen. Samme regler som de andre Skjold-appene (forbildet er Skjold Notat, notat/src/Nyheter.jsx):
// - Var du logget inn da appen startet, er det en oppdatering: nyhetene du ikke har sett, vises én gang.
// - Måtte du logge inn (ny installasjon eller ny innlogging), regnes alt som sett. Arket vises aldri under innloggingen.
// - «Sett» lagres per id i UserDefaults.
//
// Slik legger du til en nyhet:
// 1. Legg den ØVERST i `Nyheter.alle`. id må være unik og aldri endres (den lagres som sett på Macen).
// 2. Velg en tegning i `Nyhetstegning` (eller lag en ny der, med enkle former i et rom på 240 × 200).
// 3. Finnes nyheten også i Drive-web eller appen (drive/web/src/nyheter/drive.ts, drive/app/src/nyheter.ts), bruk samme id.
// Skriv kort og klart, på bokmål. Bare om ting som finnes.

struct Nyhet: Identifiable, Equatable {
    let id: String
    let tittel: String
    let tekst: String
    let tegning: Nyhetstegning
}

enum Nyheter {
    static let alle: [Nyhet] = [
        Nyhet(
            id: "drive-bevegelse",
            tittel: "Mykere bevegelser",
            tekst: "Knapper gir litt etter når du klikker. Innloggingen og statusen glir over i hverandre, og feilmeldinger glir inn i stedet for å skyve resten på plass. Har du slått på «Reduser bevegelse», blir det bare korte toninger.",
            tegning: .bevegelse
        ),
        Nyhet(
            id: "drive-mac-lagre",
            tittel: "Lagre rett i Skjold Drive",
            tekst: "Velg «Skjold Drive» under Steder i Lagre-dialogen, i alle programmer. Filen lastes opp med en gang. Høyreklikk i Finder og velg «Fjern nedlasting» for å frigjøre plass; filen blir liggende på serveren.",
            tegning: .lagre
        ),
    ]

    private static let nokkel = "nyheter-sett"

    /// Kalles én gang ved oppstart. Første gang: logget inn fra før = en oppdatering, ellers regnes alt som sett.
    static func start(varInnlogget: Bool) {
        let d = UserDefaults.standard
        guard d.stringArray(forKey: nokkel) == nil else { return }
        d.set(varInnlogget ? [] : alle.map(\.id), forKey: nokkel)
    }

    /// Nyhetene som ikke er sett.
    static var usette: [Nyhet] {
        guard let sett = UserDefaults.standard.stringArray(forKey: nokkel) else { return [] }
        return alle.filter { !sett.contains($0.id) }
    }

    static func merkSett(_ ids: [String]) {
        let d = UserDefaults.standard
        let sett = Set(d.stringArray(forKey: nokkel) ?? []).union(ids)
        d.set(Array(sett).sorted(), forKey: nokkel)
    }
}

// MARK: - Arket

/// Arket over vinduet: tegning øverst, tittel og tekst, prikker, og «Neste» / «Fortsett». Bla med pilene, prikkene,
/// «Neste» eller ved å dra sideveis (motstand i endene). Esc og ✕ lukker.
struct NyheterArk: View {
    let nyheter: [Nyhet]
    let ferdig: () -> Void

    @State private var i = 0
    @State private var retning: CGFloat = 1
    @State private var dra: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var redusert

    private var siste: Bool { i >= nyheter.count - 1 }

    var body: some View {
        let n = nyheter[min(i, nyheter.count - 1)]
        VStack(spacing: 0) {
            // ZStack: den gamle og den nye nyheten ligger oppå hverandre mens de bytter.
            ZStack {
                VStack(spacing: 0) {
                    ZStack(alignment: .topLeading) {
                        LinearGradient(colors: [Color(red: 0.965, green: 0.843, blue: 0.561), Color(red: 0.914, green: 0.722, blue: 0.353), Color(red: 0.788, green: 0.541, blue: 0.173)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing)
                        n.tegning
                            .frame(maxWidth: 240, maxHeight: 200)
                            .padding(.horizontal, 40)
                            .padding(.top, 34)
                            .padding(.bottom, 12)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                        HStack(spacing: 8) {
                            Logo(storrelse: 24).clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            Text("Nytt i Skjold Drive").font(.sora(12, .semibold)).foregroundStyle(Color(red: 0.165, green: 0.114, blue: 0.024))
                        }
                        .padding(.leading, 16)
                        .padding(.top, 14)
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .padding(10)

                    VStack(alignment: .leading, spacing: 8) {
                        Text(n.tittel).font(.sora(21, .semibold)).foregroundStyle(Tema.tekst)
                        Text(n.tekst).font(.sora(13.5)).foregroundStyle(Tema.dempet).fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 24)
                    .padding(.top, 8)
                }
                .id(n.id)
                .transition(sideovergang)
            }
            .frame(maxHeight: .infinity, alignment: .top)
            .offset(x: dra)
            .opacity(1 - min(0.5, abs(dra) / 400))

            if nyheter.count > 1 {
                HStack(spacing: 0) {
                    ForEach(nyheter.indices, id: \.self) { k in
                        Button { bla(k - i) } label: {
                            Circle().fill(k == i ? Tema.tekst : Color.white.opacity(0.22))
                                .frame(width: 7, height: 7)
                                .scaleEffect(k == i ? 1.25 : 1)
                                .frame(width: 21, height: 21)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Nyhet \(k + 1) av \(nyheter.count)")
                    }
                }
                .padding(.top, 14)
            }

            Button(siste ? "Fortsett" : "Neste") { siste ? ferdig() : bla(1) }
                .buttonStyle(Gullknapp())
                .keyboardShortcut(.defaultAction)
                .padding(.horizontal, 20)
                .padding(.top, 14)
                .padding(.bottom, 18)
        }
        .background(RoundedRectangle(cornerRadius: 28, style: .continuous).fill(Color(red: 0.078, green: 0.078, blue: 0.082)))
        .overlay(RoundedRectangle(cornerRadius: 28, style: .continuous).stroke(Tema.kant))
        .overlay(alignment: .topTrailing) {
            Button { ferdig() } label: {
                Image(systemName: "xmark").font(.system(size: 11, weight: .semibold)).frame(width: 26, height: 26)
            }
            .buttonStyle(.plain)
            .foregroundStyle(Tema.tekst)
            .skjoldGlass(13)
            .keyboardShortcut(.cancelAction)
            .accessibilityLabel("Lukk")
            .padding(20)
        }
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        .shadow(color: .black.opacity(0.45), radius: 25, y: 10)
        .gesture(
            DragGesture(minimumDistance: 8)
                .onChanged { g in
                    let dx = g.translation.width
                    // Motstand når det ikke finnes flere nyheter den veien.
                    let kant = (dx > 0 && i == 0) || (dx < 0 && siste)
                    dra = kant ? (dx < 0 ? -1 : 1) * gummi(abs(dx), 50) : dx
                }
                .onEnded { g in
                    let fart = g.predictedEndTranslation.width - g.translation.width
                    let d = (dra < -60 || fart < -120) && !siste ? 1 : (dra > 60 || fart > 120) && i > 0 ? -1 : 0
                    if d != 0 {
                        dra = 0
                        bla(d)
                    } else {
                        withAnimation(redusert ? Bevegelse.toning : Bevegelse.fjaer) { dra = 0 }
                    }
                }
        )
        .focusable()
        .focusEffectDisabled()
        .onKeyPress(.rightArrow) { bla(1); return .handled }
        .onKeyPress(.leftArrow) { bla(-1); return .handled }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Nytt i Skjold Drive")
    }

    private var sideovergang: AnyTransition {
        if redusert { return .opacity }
        return .asymmetric(insertion: .opacity.combined(with: .offset(x: 36 * retning)), removal: .opacity)
    }

    private func bla(_ d: Int) {
        let ny = max(0, min(nyheter.count - 1, i + d))
        guard ny != i else { return }
        retning = ny > i ? 1 : -1
        withAnimation(redusert ? Bevegelse.toning : Bevegelse.inn) { i = ny }
    }

    private func gummi(_ d: CGFloat, _ grense: CGFloat) -> CGFloat { d * grense / (d + grense) }
}

/// Hovedknappen i arket: Skjold-gull med mørk tekst.
struct Gullknapp: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.sora(14, .semibold))
            .foregroundStyle(Tema.bakgrunn)
            .frame(maxWidth: .infinity)
            .frame(height: 42)
            .background(Capsule().fill(LinearGradient(colors: [Tema.gullLys, Tema.gull], startPoint: .top, endPoint: .bottom)))
            .opacity(configuration.isPressed ? 0.85 : 1)
            .contentShape(Capsule())
            .modifier(Trykkrymp(trykket: configuration.isPressed, skala: 0.985))
    }
}

// MARK: - Tegningene

/// Egne, enkle tegninger i Skjold-stil (mørke flater, hvitt papir, Skjold-gull), tegnet i et rom på 240 × 200.
enum Nyhetstegning: View {
    /// Et ark som glir opp, med fartslinjer og kurven det bremser ned etter.
    case bevegelse
    /// Lagre-dialogen med «Skjold Drive» valgt under Steder.
    case lagre

    private static let m = Color(red: 0.078, green: 0.078, blue: 0.086)
    private static let m2 = Color(red: 0.137, green: 0.137, blue: 0.145)
    private static let m3 = Color(red: 0.227, green: 0.227, blue: 0.235)
    private static let p = Color(red: 0.949, green: 0.949, blue: 0.933)
    private static let p2 = Color(red: 0.788, green: 0.788, blue: 0.769)

    var body: some View {
        Canvas { ctx, size in
            let s = min(size.width / 240, size.height / 200)
            ctx.translateBy(x: (size.width - 240 * s) / 2, y: (size.height - 200 * s) / 2)
            ctx.scaleBy(x: s, y: s)
            switch self {
            case .bevegelse: Self.tegnBevegelse(ctx)
            case .lagre: Self.tegnLagre(ctx)
            }
        }
        .aspectRatio(240 / 200, contentMode: .fit)
        .accessibilityHidden(true)
    }

    private static func boks(_ ctx: GraphicsContext, _ x: CGFloat, _ y: CGFloat, _ b: CGFloat, _ h: CGFloat, _ r: CGFloat, _ f: Color) {
        ctx.fill(Path(roundedRect: CGRect(x: x, y: y, width: b, height: h), cornerRadius: r, style: .continuous), with: .color(f))
    }

    private static func linjer(_ ctx: GraphicsContext, _ x: CGFloat, _ y: CGFloat, _ bredder: [CGFloat], _ a: CGFloat = 11, _ h: CGFloat = 5, _ f: Color = Nyhetstegning.p2) {
        for (k, b) in bredder.enumerated() { boks(ctx, x, y + CGFloat(k) * a, b, h, h / 2, f) }
    }

    private static func tegnBevegelse(_ ctx: GraphicsContext) {
        var fart = Path()
        fart.move(to: CGPoint(x: 40, y: 160)); fart.addLine(to: CGPoint(x: 40, y: 104))
        fart.move(to: CGPoint(x: 26, y: 148)); fart.addLine(to: CGPoint(x: 26, y: 118))
        fart.move(to: CGPoint(x: 54, y: 150)); fart.addLine(to: CGPoint(x: 54, y: 128))
        ctx.stroke(fart, with: .color(m.opacity(0.45)), style: StrokeStyle(lineWidth: 5, lineCap: .round))
        boks(ctx, 70, 12, 100, 182, 22, m)
        boks(ctx, 76, 18, 88, 170, 17, m2)
        linjer(ctx, 86, 32, [52, 40, 46], 10, 5, m3)
        boks(ctx, 80, 76, 80, 108, 15, p)
        boks(ctx, 110, 82, 20, 4, 2, p2)
        boks(ctx, 90, 96, 44, 8, 3, m)
        linjer(ctx, 90, 112, [60, 52, 58])
        boks(ctx, 90, 160, 60, 14, 7, Tema.gull)
        var kurve = Path()
        kurve.move(to: CGPoint(x: 186, y: 172))
        kurve.addCurve(to: CGPoint(x: 220, y: 62), control1: CGPoint(x: 196, y: 120), control2: CGPoint(x: 202, y: 86))
        ctx.stroke(kurve, with: .color(m), style: StrokeStyle(lineWidth: 5, lineCap: .round))
        let prikk = Path(ellipseIn: CGRect(x: 212, y: 54, width: 16, height: 16))
        ctx.fill(prikk, with: .color(p))
        ctx.stroke(prikk, with: .color(m), lineWidth: 4)
    }

    private static func tegnLagre(_ ctx: GraphicsContext) {
        // Vinduet med trafikklysene
        boks(ctx, 14, 24, 212, 156, 14, m)
        for (k, f) in [Color(red: 0.906, green: 0.451, blue: 0.373), Tema.gull, Color(red: 0.498, green: 0.788, blue: 0.561)].enumerated() {
            ctx.fill(Path(ellipseIn: CGRect(x: 24 + CGFloat(k) * 12, y: 34, width: 8, height: 8)), with: .color(f))
        }
        // Sidestolpen: Steder, med Skjold Drive valgt
        boks(ctx, 20, 50, 62, 124, 9, m2)
        boks(ctx, 28, 58, 26, 4, 2, p2.opacity(0.6))
        boks(ctx, 26, 68, 50, 16, 8, Tema.gull)
        boks(ctx, 32, 72, 8, 8, 2, m)
        boks(ctx, 44, 74, 26, 4, 2, m)
        linjer(ctx, 30, 94, [40, 34, 44, 30], 13, 4, p2.opacity(0.6))
        // Mappene og filen som lagres
        for k in 0..<3 {
            let x = 96 + CGFloat(k) * 40
            boks(ctx, x, 60, 13, 7, 3, Tema.gull)
            boks(ctx, x, 64, 30, 22, 5, Tema.gull)
            boks(ctx, x + 2, 90, 24, 4, 2, p2)
        }
        boks(ctx, 96, 108, 30, 38, 4, p)
        linjer(ctx, 101, 116, [20, 16, 18, 12], 7, 3)
        // «Lagre»
        boks(ctx, 166, 150, 50, 18, 9, p)
        boks(ctx, 178, 157, 26, 4, 2, m)
        boks(ctx, 108, 152, 50, 14, 7, m3)
    }
}
