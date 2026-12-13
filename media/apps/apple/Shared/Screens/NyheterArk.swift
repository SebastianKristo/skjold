import SwiftUI

// «Hva er nytt i Skjold Media»: arket som forteller om nyheter etter en oppdatering (listen står i App/Nyheter.swift).
// - iPhone: ark nedenfra i full høyde (Liquid Glass på iOS 26), kan dras ned. iPad: skjemaark midt på skjermen.
// - Mac: som webdialogen (fyll + 1 px kant, uten glass). ← og → blar, Retur går videre, Esc lukker.
// - Apple TV: hele skjermen. Venstre og høyre på fjernkontrollen blar, «Neste» / «Fortsett» har fokus,
//   Meny/tilbake lukker.
// Bla med fingeren (innholdet følger fingeren, motstand i endene), med prikkene eller med knappen.
// Bevegelse fra Design/Motion.swift; «Reduser bevegelse» gir bare en kort toning.
// Arket regnes som sett når det lukkes, uansett hvordan.

// MARK: - Visning

extension View {
    /// Viser «Hva er nytt»-arket med `nyheter`. Nyhetene merkes som sett når arket lukkes.
    func nyheterArk(isPresented: Binding<Bool>, nyheter: [Nyhet]) -> some View {
        modifier(NyheterArkModifier(isPresented: isPresented, nyheter: nyheter))
    }
}

private struct NyheterArkModifier: ViewModifier {
    @Binding var isPresented: Bool
    let nyheter: [Nyhet]

    func body(content: Content) -> some View {
        #if os(tvOS)
        content.fullScreenCover(isPresented: $isPresented, onDismiss: ferdig) {
            NyheterArk(nyheter: nyheter)
        }
        #elseif os(macOS)
        content.sheet(isPresented: $isPresented, onDismiss: ferdig) {
            NyheterArk(nyheter: nyheter)
                .frame(width: 460, height: 660)
        }
        #else
        content.sheet(isPresented: $isPresented, onDismiss: ferdig) {
            NyheterArk(nyheter: nyheter)
                .presentationDetents([.large])
                .presentationDragIndicator(.visible)
        }
        #endif
    }

    private func ferdig() {
        Nyheter.merkSett(nyheter.map(\.id))
    }
}

/// Viser arket én gang etter en oppdatering med nyheter brukeren ikke har sett. Aldri under innlogging, oppsett,
/// «Hvem ser på?» eller i demoen. Ligger på hovedvisningen (RootView.mainContent).
struct NyheterPresenter: ViewModifier {
    @Environment(AppModel.self) private var model
    @State private var nyheter: [Nyhet] = []
    @State private var vises = false
    @State private var sjekket = false

    private var klar: Bool {
        model.phase == .ready && !model.showProfilePicker && !model.showSetupWizard && !model.isDemo && model.linkRequest == nil
    }

    func body(content: Content) -> some View {
        content
            .task(id: klar) {
                guard klar, !sjekket else { return }
                // La appen tegne seg ferdig først
                try? await Task.sleep(for: .milliseconds(900))
                guard !Task.isCancelled, klar else { return }
                sjekket = true
                let usette = Nyheter.usette
                guard !usette.isEmpty else { return }
                nyheter = usette
                vises = true
            }
            .nyheterArk(isPresented: $vises, nyheter: nyheter)
    }
}

// MARK: - Arket

struct NyheterArk: View {
    let nyheter: [Nyhet]

    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var side = 0
    @State private var retning = 1
    @State private var dra: CGFloat = 0
    #if os(tvOS)
    @FocusState private var knappFokus: Bool
    #endif

    private var siste: Bool { side >= nyheter.count - 1 }

    var body: some View {
        VStack(spacing: 0) {
            if nyheter.indices.contains(side) {
                ZStack {
                    NyhetSide(nyhet: nyheter[side])
                        .id(nyheter[side].id)
                        .transition(overgang)
                }
                .offset(x: dra)
                .opacity(1 - min(0.5, abs(dra) / 400))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .clipped()
                .contentShape(Rectangle())
                #if os(iOS)
                .simultaneousGesture(blaGest)
                #endif
            }
            if nyheter.count > 1 {
                prikker
                    .padding(.top, NyhetMal.prikkTopp)
            }
            knapp
                .padding(.horizontal, NyhetMal.kant)
                .padding(.top, NyhetMal.knappTopp)
                .padding(.bottom, NyhetMal.knappBunn)
        }
        .frame(maxWidth: NyhetMal.maksBredde)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Brand.dark.ignoresSafeArea())
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Nytt i Skjold Media")
        #if os(tvOS)
        .onMoveCommand { r in
            switch r {
            case .left: bla(-1)
            case .right: bla(1)
            default: break
            }
        }
        .onAppear { knappFokus = true }
        #endif
        #if os(macOS)
        .background {
            // Piltastene blar (usynlige knapper med hurtigtast)
            Button("Forrige") { bla(-1) }.keyboardShortcut(.leftArrow, modifiers: []).opacity(0).accessibilityHidden(true)
            Button("Neste nyhet") { bla(1) }.keyboardShortcut(.rightArrow, modifiers: []).opacity(0).accessibilityHidden(true)
            Button("Lukk") { dismiss() }.keyboardShortcut(.cancelAction).opacity(0).accessibilityHidden(true)
        }
        #endif
    }

    private var overgang: AnyTransition {
        if reduceMotion { return .opacity }
        // Den nye nyheten glir inn fra siden du blar mot; den gamle tones bort.
        return .asymmetric(insertion: .offset(x: retning > 0 ? 40 : -40).combined(with: .opacity), removal: .opacity)
    }

    private func bla(_ d: Int) {
        let ny = max(0, min(nyheter.count - 1, side + d))
        guard ny != side else { return }
        Haptikk.valg()
        retning = ny > side ? 1 : -1
        withAnimation(reduceMotion ? Motion.reduced : Motion.enter()) { side = ny }
    }

    #if os(iOS)
    /// Innholdet følger fingeren sideveis, med motstand når det ikke finnes flere nyheter den veien.
    private var blaGest: some Gesture {
        DragGesture(minimumDistance: 12)
            .onChanged { v in
                let dx = v.translation.width
                guard abs(dx) > abs(v.translation.height) || dra != 0 else { return }
                let kant = (dx > 0 && side == 0) || (dx < 0 && siste)
                dra = kant ? (dx < 0 ? -1 : 1) * gummi(abs(dx), 50) : dx
            }
            .onEnded { v in
                guard dra != 0 else { return }
                let fart = v.predictedEndTranslation.width - v.translation.width
                var d = 0
                if (dra < -60 || fart < -120) && !siste { d = 1 } else if (dra > 60 || fart > 120) && side > 0 { d = -1 }
                if d != 0 {
                    var t = Transaction()
                    t.disablesAnimations = true
                    withTransaction(t) { dra = 0 }
                    bla(d)
                } else {
                    withAnimation(reduceMotion ? Motion.reduced : Motion.settle) { dra = 0 }
                }
            }
    }

    private func gummi(_ d: CGFloat, _ maks: CGFloat) -> CGFloat {
        maks * (1 - 1 / (d / maks + 1))
    }
    #endif

    private var prikker: some View {
        HStack(spacing: NyhetMal.prikkAvstand) {
            ForEach(Array(nyheter.enumerated()), id: \.element.id) { k, _ in
                let valgt = k == side
                Circle()
                    .fill(valgt ? Brand.goldLight : Brand.light.opacity(0.28))
                    .frame(width: NyhetMal.prikk, height: NyhetMal.prikk)
                    .scaleEffect(valgt && !reduceMotion ? 1.3 : 1)
                    .frame(width: NyhetMal.prikk * 3, height: NyhetMal.prikk * 3)
                    .contentShape(Rectangle())
                    #if !os(tvOS)
                    .onTapGesture { bla(k - side) }
                    #endif
                    .accessibilityLabel("Nyhet \(k + 1) av \(nyheter.count)")
                    .accessibilityAddTraits(valgt ? .isSelected : [])
                    .animation(reduceMotion ? Motion.reduced : Motion.enter(Motion.medium), value: side)
            }
        }
        .padding(.horizontal, 6)
        .skjoldGlass(.regular, in: Capsule())
    }

    private var knapp: some View {
        Button {
            if siste { dismiss() } else { bla(1) }
        } label: {
            Text(siste ? "Fortsett" : "Neste")
                .font(.sora(NyhetMal.knappTekst, .semibold))
                .frame(maxWidth: .infinity)
                #if !os(tvOS)
                .frame(height: NyhetMal.knappHoyde)
                #endif
                .contentShape(Capsule())
        }
        .skjoldPrimaryButton()
        .largeControlSize()
        #if os(tvOS)
        .focused($knappFokus)
        #else
        .keyboardShortcut(.defaultAction)
        #endif
    }
}

/// Én nyhet: tegningen øverst, så tittel og tekst.
private struct NyhetSide: View {
    let nyhet: Nyhet

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: NyhetMal.bildeHjorne, style: .continuous)
                    .fill(Brand.background)
                    .overlay {
                        RadialGradient(colors: [Brand.goldLight.opacity(0.22), .clear], center: UnitPoint(x: 0.8, y: 0), startRadius: 0, endRadius: 320)
                            .clipShape(RoundedRectangle(cornerRadius: NyhetMal.bildeHjorne, style: .continuous))
                    }
                    .overlay {
                        RoundedRectangle(cornerRadius: NyhetMal.bildeHjorne, style: .continuous)
                            .stroke(Color.white.opacity(0.08), lineWidth: 1)
                    }
                NyhetTegning(navn: nyhet.tegning)
                    .padding(NyhetMal.tegningLuft)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .accessibilityHidden(true)
                Text("NYTT I SKJOLD MEDIA")
                    .font(.plexMono(NyhetMal.merke, medium: true))
                    .tracking(1)
                    .foregroundStyle(Brand.goldLight)
                    .padding(.leading, 18)
                    .padding(.top, 16)
            }
            .padding(10)
            .frame(maxHeight: .infinity)

            VStack(alignment: .leading, spacing: 8) {
                Text(nyhet.tittel)
                    .font(.sora(NyhetMal.tittel, .semibold))
                    .foregroundStyle(Brand.light)
                    .fixedSize(horizontal: false, vertical: true)
                Text(nyhet.tekst)
                    .font(.system(size: NyhetMal.brod))
                    .foregroundStyle(Brand.light.opacity(0.64))
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, NyhetMal.kant + 6)
            .padding(.top, 6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
        }
    }
}

/// Mål for arket per plattform.
private enum NyhetMal {
    #if os(tvOS)
    static let maksBredde: CGFloat = 1000
    static let kant: CGFloat = 60
    static let tittel: CGFloat = 46
    static let brod: CGFloat = 30
    static let merke: CGFloat = 20
    static let knappTekst: CGFloat = 30
    static let knappHoyde: CGFloat = 80
    static let knappTopp: CGFloat = 30
    static let knappBunn: CGFloat = 60
    static let prikk: CGFloat = 12
    static let prikkAvstand: CGFloat = 4
    static let prikkTopp: CGFloat = 30
    static let bildeHjorne: CGFloat = 40
    static let tegningLuft: CGFloat = 70
    #else
    static let maksBredde: CGFloat = 560
    static let kant: CGFloat = 22
    static let tittel: CGFloat = 24
    static let brod: CGFloat = 16
    static let merke: CGFloat = 11
    static let knappTekst: CGFloat = 17
    static let knappHoyde: CGFloat = 50
    static let knappTopp: CGFloat = 16
    static let knappBunn: CGFloat = 22
    static let prikk: CGFloat = 7
    static let prikkAvstand: CGFloat = 0
    static let prikkTopp: CGFloat = 14
    static let bildeHjorne: CGFloat = 26
    static let tegningLuft: CGFloat = 36
    #endif
}

// MARK: - Tegningene
//
// Egne, enkle motiver i Skjold-stil (samme som på web, web/src/nyheter/Tegning.tsx). Tegnet i et rom på 240 × 200.

struct NyhetTegning: View {
    let navn: String

    private static let flate = Color(red: 0x1C / 255, green: 0x1C / 255, blue: 0x1E / 255)
    private static let flate2 = Color(red: 0x2A / 255, green: 0x2A / 255, blue: 0x2C / 255)
    private static let flate3 = Color(red: 0x3A / 255, green: 0x3A / 255, blue: 0x3C / 255)
    private static let svart = Brand.background

    var body: some View {
        Canvas { ctx, size in
            let s = min(size.width / 240, size.height / 200)
            ctx.translateBy(x: (size.width - 240 * s) / 2, y: (size.height - 200 * s) / 2)
            ctx.scaleBy(x: s, y: s)
            tegn(&ctx)
        }
        .aspectRatio(240 / 200, contentMode: .fit)
    }

    private func rr(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) -> Path {
        Path(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerRadius: r, style: .continuous)
    }

    private func sirkel(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
    }

    private func linje(_ punkter: [CGPoint], lukket: Bool = false) -> Path {
        var p = Path()
        guard let first = punkter.first else { return p }
        p.move(to: first)
        for pt in punkter.dropFirst() { p.addLine(to: pt) }
        if lukket { p.closeSubpath() }
        return p
    }

    private func strek(_ ctx: inout GraphicsContext, _ path: Path, _ farge: Color, _ bredde: CGFloat = 3) {
        ctx.stroke(path, with: .color(farge), style: StrokeStyle(lineWidth: bredde, lineCap: .round, lineJoin: .round))
    }

    private func tekst(_ ctx: inout GraphicsContext, _ t: String, _ x: CGFloat, _ y: CGFloat, _ storrelse: CGFloat, _ farge: Color, mono: Bool = false, tung: Bool = false) {
        let font: Font = mono ? .plexMono(storrelse) : .system(size: storrelse, weight: tung ? .semibold : .regular)
        ctx.draw(Text(t).font(font).foregroundColor(farge), at: CGPoint(x: x, y: y))
    }

    private func tegn(_ ctx: inout GraphicsContext) {
        let gull = Brand.gold, gullLys = Brand.goldLight, lys = Brand.light, dempet = Brand.muted
        switch navn {
        case "bevegelse":
            // Et kort som trykkes ned (to omriss bak) og et ark som glir opp
            ctx.stroke(rr(34, 40, 92, 124, 14), with: .color(dempet.opacity(0.35)), lineWidth: 2)
            ctx.stroke(rr(40, 46, 80, 112, 12), with: .color(dempet.opacity(0.6)), lineWidth: 2)
            ctx.fill(rr(46, 52, 68, 100, 10), with: .color(Self.flate2))
            ctx.fill(rr(46, 52, 68, 64, 10), with: .color(gull))
            ctx.fill(linje([CGPoint(x: 72, y: 74), CGPoint(x: 72, y: 94), CGPoint(x: 89, y: 84)], lukket: true), with: .color(Self.svart))
            ctx.fill(rr(54, 126, 44, 6, 3), with: .color(lys))
            ctx.fill(rr(54, 138, 30, 5, 2.5), with: .color(dempet))
            ctx.fill(rr(140, 78, 72, 104, 16), with: .color(Self.flate2))
            ctx.fill(rr(166, 86, 20, 4, 2), with: .color(dempet))
            ctx.fill(rr(152, 102, 48, 6, 3), with: .color(lys))
            ctx.fill(rr(152, 114, 36, 5, 2.5), with: .color(dempet))
            ctx.fill(rr(152, 154, 48, 14, 7), with: .color(gullLys))
            strek(&ctx, linje([CGPoint(x: 176, y: 66), CGPoint(x: 176, y: 44)]), gullLys)
            strek(&ctx, linje([CGPoint(x: 168, y: 52), CGPoint(x: 176, y: 44), CGPoint(x: 184, y: 52)]), gullLys)
        case "innlogging":
            // Skjold-merket på en knapp, med et felt over
            ctx.fill(rr(40, 36, 160, 128, 20), with: .color(Self.flate2))
            ctx.fill(rr(58, 56, 124, 22, 8), with: .color(Self.flate))
            ctx.stroke(rr(58, 56, 124, 22, 8), with: .color(dempet.opacity(0.5)), lineWidth: 1)
            ctx.fill(sirkel(72, 67, 4), with: .color(dempet))
            ctx.fill(rr(82, 64, 54, 6, 3), with: .color(dempet))
            ctx.fill(rr(58, 96, 124, 28, 14), with: .color(lys))
            let hoyder: [CGFloat] = [7, 11, 14, 11, 7]
            for k in 0..<5 {
                ctx.fill(rr(76 + CGFloat(k) * 6, 103, 4, hoyder[k], 1), with: .color(k == 2 ? gull : Self.svart))
            }
            ctx.fill(rr(112, 107, 54, 6, 3), with: .color(Self.svart))
            ctx.fill(rr(86, 138, 68, 5, 2.5), with: .color(dempet))
        case "veiviser":
            // Steg med haker langs en linje
            ctx.fill(rr(30, 98, 180, 4, 2), with: .color(Self.flate2))
            ctx.fill(rr(30, 98, 104, 4, 2), with: .color(gull))
            for (k, x) in [CGFloat(44), 88, 132, 176].enumerated() {
                ctx.fill(sirkel(x, 100, 15), with: .color(k < 2 ? gull : k == 2 ? Self.flate : Self.flate2))
                if k == 2 { ctx.stroke(sirkel(x, 100, 15), with: .color(gullLys), lineWidth: 3) }
                if k < 2 {
                    strek(&ctx, linje([CGPoint(x: x - 6, y: 100.5), CGPoint(x: x - 2, y: 104.5), CGPoint(x: x + 6, y: 95.5)]), Self.svart)
                }
            }
            ctx.fill(rr(62, 134, 116, 7, 3.5), with: .color(lys))
            ctx.fill(rr(80, 148, 80, 5, 2.5), with: .color(dempet))
            ctx.fill(rr(88, 50, 64, 22, 11), with: .color(Self.flate2))
            ctx.fill(rr(100, 58, 40, 6, 3), with: .color(gullLys))
        case "fanelinje":
            // Telefon der fanelinjen er krympet til én rund knapp
            ctx.fill(rr(70, 14, 100, 186, 22), with: .color(Self.flate))
            ctx.fill(rr(76, 20, 88, 180, 17), with: .color(Self.flate2))
            for y in [CGFloat(34), 74, 114] {
                ctx.fill(rr(84, y, 32, 32, 6), with: .color(y == 34 ? gull : Self.flate3))
                ctx.fill(rr(122, y + 6, 34, 6, 3), with: .color(lys))
                ctx.fill(rr(122, y + 17, 24, 5, 2.5), with: .color(dempet))
            }
            ctx.fill(sirkel(98, 172, 13), with: .color(Self.flate3))
            ctx.stroke(sirkel(98, 172, 13), with: .color(lys.opacity(0.25)), lineWidth: 1)
            ctx.fill(linje([CGPoint(x: 92, y: 172.5), CGPoint(x: 98, y: 167), CGPoint(x: 104, y: 172.5), CGPoint(x: 104, y: 178.5), CGPoint(x: 92, y: 178.5)], lukket: true), with: .color(gullLys))
            strek(&ctx, linje([CGPoint(x: 178, y: 120), CGPoint(x: 178, y: 154)]), gullLys)
            strek(&ctx, linje([CGPoint(x: 170, y: 146), CGPoint(x: 178, y: 154), CGPoint(x: 186, y: 146)]), gullLys)
        case "tastatur":
            // Piltastene og ⌘K
            let taster: [(CGFloat, String, Color)] = [(56, "←", lys), (101, "↓", dempet), (146, "→", lys)]
            for (x, t, farge) in taster {
                ctx.fill(rr(x, 110, 40, 40, 9), with: .color(Self.flate2))
                ctx.stroke(rr(x, 110, 40, 40, 9), with: .color(lys.opacity(0.15)), lineWidth: 1)
                tekst(&ctx, t, x + 20, 130, 20, farge)
            }
            ctx.fill(rr(62, 44, 54, 44, 10), with: .color(gull))
            tekst(&ctx, "⌘", 89, 66, 20, Self.svart, tung: true)
            ctx.fill(rr(124, 44, 54, 44, 10), with: .color(gullLys))
            tekst(&ctx, "K", 151, 66, 20, Self.svart, tung: true)
            tekst(&ctx, "−10 s", 76, 172, 12, dempet, mono: true)
            tekst(&ctx, "+30 s", 166, 172, 12, gullLys, mono: true)
        case "peker":
            // Et kort som løfter seg under en penn
            ctx.fill(rr(44, 62, 58, 86, 9), with: .color(Self.flate2))
            ctx.fill(rr(140, 62, 58, 86, 9), with: .color(Self.flate2))
            ctx.fill(Path(ellipseIn: CGRect(x: 91, y: 155, width: 60, height: 10)), with: .color(.black.opacity(0.35)))
            ctx.fill(rr(88, 44, 66, 98, 10), with: .color(gull))
            ctx.fill(linje([CGPoint(x: 112, y: 84), CGPoint(x: 112, y: 106), CGPoint(x: 130, y: 95)], lukket: true), with: .color(Self.svart))
            ctx.fill(linje([CGPoint(x: 150, y: 22), CGPoint(x: 176, y: 10), CGPoint(x: 182, y: 22), CGPoint(x: 156, y: 34)], lukket: true), with: .color(lys))
            ctx.fill(linje([CGPoint(x: 150, y: 22), CGPoint(x: 156, y: 34), CGPoint(x: 144, y: 38)], lukket: true), with: .color(gullLys))
            ctx.fill(sirkel(138, 42, 3), with: .color(gullLys))
        default:
            // Skjold-merket
            let hoyder: [CGFloat] = [40, 60, 80, 60, 40]
            for k in 0..<5 {
                ctx.fill(rr(78 + CGFloat(k) * 18, 60, 12, hoyder[k], 2), with: .color(k == 2 ? gull : lys))
            }
        }
    }
}
