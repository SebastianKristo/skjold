import SwiftUI

/* ---------------- «Hva er nytt»: arket ---------------- */
// Arket som forteller om nyheter én gang etter en oppdatering (lista og reglene: SharedKal/Core/HvaErNytt.swift).
// Samme utseende som i Skjold Notat og de andre Skjold-appene: mørk flate, tegning på gull øverst, tittel og tekst, prikker
// og en gull knapp («Neste» / «Skjønner»). Smal skjerm: legger seg nederst i nesten full høyde, og dras ned for å lukkes.
// Bred skjerm (iPad, Mac): står midt på skjermen. Bla sideveis med fingeren (motstand i endene) eller med knappen.
// Fargene er designtokenene DS.SkjoldKonto, bevegelsen DS.Motion (docs/bevegelse.md). «Reduser bevegelse» gir korte toninger.
// Delt mellom Skjoldlab-appen, Kalender for iPhone/iPad og Kalender for Mac (project.yml).

/// Legges over hele appen. Tegner ingenting når det ikke er noe å vise, eller når `kanVises` er false (låst, oppsett).
struct HvaErNyttVert: View {
    var kanVises: Bool = true
    /// Observation følger med på lista når body leser den.
    private var m: HvaErNyttVisning { HvaErNyttVisning.shared }

    var body: some View {
        ZStack {
            if kanVises && !m.liste.isEmpty {
                HvaErNyttArk(nyheter: m.liste, appNavn: HvaErNytt.appNavn) { m.ferdig() }
            }
        }
    }
}

struct HvaErNyttArk: View {
    let nyheter: [HvaErNytt.Nyhet]
    let appNavn: String
    let ferdig: () -> Void

    @Environment(\.accessibilityReduceMotion) private var rolig
    @State private var i: Int = 0
    @State private var retning: Int = 0
    @State private var vist: Bool = false
    @State private var lukket: Bool = false
    @State private var dx: CGFloat = 0
    @State private var dy: CGFloat = 0
    @State private var modus: String = ""

    private var siste: Bool { i >= nyheter.count - 1 }
    private var n: HvaErNytt.Nyhet { nyheter[min(i, nyheter.count - 1)] }

    var body: some View {
        GeometryReader { (geo: GeometryProxy) in
            let bred: Bool = geo.size.width >= 700
            ZStack(alignment: bred ? .center : .bottom) {
                DS.SkjoldKonto.secondarySurface.opacity(vist ? 0.55 : 0)
                    .ignoresSafeArea()
                    .onTapGesture { lukk() }
                ark(bred: bred, hoyde: geo.size.height)
                    .frame(width: bred ? min(440, geo.size.width - 32) : nil, height: bred ? min(720, geo.size.height - 64) : nil)
                    .padding(.horizontal, bred ? 0 : 8)
                    .padding(.top, bred ? 0 : 14)
                    .padding(.bottom, bred ? 0 : 8)
                    .offset(y: bred || rolig ? 0 : (vist ? dy : geo.size.height + 40))
                    .scaleEffect(bred && !rolig ? (vist ? 1 : DS.Motion.scaleSheet) : 1)
                    .opacity(bred || rolig ? (vist ? 1 : 0) : 1)
            }
        }
        .onAppear { withAnimation(inn) { vist = true } }
        #if os(macOS)
        .onExitCommand { lukk() }
        #endif
        .accessibilityAddTraits(.isModal)
    }

    private var inn: Animation {
        rolig ? Animation.easeOut(duration: DS.Motion.reducedFade) : (DS.Motion.animation(DS.Motion.page, easing: .emphasized) ?? Animation.default)
    }

    private func ark(bred: Bool, hoyde: CGFloat) -> some View {
        VStack(spacing: 0) {
            side
                .id(i)
                .transition(sideOvergang)
                .offset(x: dx)
                .opacity(1 - min(0.5, abs(dx) / 400))
            if nyheter.count > 1 { prikker.padding(.top, 18) }
            Button { siste ? lukk() : bla(1) } label: {
                Text(siste ? "Skjønner" : "Neste")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(DS.SkjoldKonto.onFill)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd], startPoint: .top, endPoint: .bottom), in: Capsule())
                    .contentShape(Capsule())
            }
            .buttonStyle(HvaErNyttTrykk())
            .keyboardShortcut(.defaultAction)
            .padding(.horizontal, 22)
            .padding(.top, 22)
            .padding(.bottom, 18)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DS.SkjoldKonto.secondarySurface)
        .overlay(DS.SkjoldKonto.secondaryText.opacity(0.06).allowsHitTesting(false))
        .clipShape(RoundedRectangle(cornerRadius: 40, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 40, style: .continuous).strokeBorder(DS.SkjoldKonto.secondaryText.opacity(0.08), lineWidth: 0.5))
        .shadow(color: DS.SkjoldKonto.secondarySurface.opacity(0.45), radius: 25, y: -10)
        .contentShape(Rectangle())
        .gesture(dra(bred: bred, hoyde: hoyde))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Nytt i " + appNavn)
    }

    private var side: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .topLeading) {
                LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd], startPoint: .topLeading, endPoint: .bottomTrailing)
                HvaErNyttTegning(navn: n.illustrasjon)
                    .aspectRatio(1, contentMode: .fit)
                    .frame(maxWidth: 240)
                    .padding(.horizontal, 48)
                    .padding(.vertical, 40)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                HStack(spacing: 8) {
                    SkjoldKontoMerke(height: 9, color: DS.SkjoldKonto.secondaryText, middle: DS.SkjoldKonto.markAccent)
                        .frame(width: 26, height: 26)
                        .background(DS.SkjoldKonto.secondarySurface, in: Circle())
                    Text("Nytt i " + appNavn + (n.versjon.isEmpty ? "" : " " + n.versjon))
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(DS.SkjoldKonto.onFill)
                }
                .padding(.leading, 20)
                .padding(.top, 18)
            }
            .clipShape(RoundedRectangle(cornerRadius: 32, style: .continuous))
            .padding(10)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 10) {
                Text(n.tittel)
                    .font(.system(size: 24, weight: .bold))
                    .foregroundStyle(DS.SkjoldKonto.secondaryText)
                    .fixedSize(horizontal: false, vertical: true)
                Text(n.tekst)
                    .font(.system(size: 17))
                    .lineSpacing(4)
                    .foregroundStyle(DS.SkjoldKonto.secondaryText.opacity(0.62))
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 28)
            .padding(.top, 14)
            .accessibilityElement(children: .combine)
        }
    }

    private var sideOvergang: AnyTransition {
        if rolig { return .opacity }
        let fra: Edge = retning >= 0 ? .trailing : .leading
        return .asymmetric(insertion: .move(edge: fra).combined(with: .opacity), removal: .opacity)
    }

    private var prikker: some View {
        HStack(spacing: 7) {
            ForEach(0..<nyheter.count, id: \.self) { (k: Int) in
                Circle()
                    .fill(DS.SkjoldKonto.secondaryText.opacity(k == i ? 1 : 0.24))
                    .frame(width: 7, height: 7)
                    .scaleEffect(k == i ? 1.25 : 1)
                    .padding(4)
                    .contentShape(Rectangle())
                    .onTapGesture { bla(k - i) }
                    .accessibilityLabel("Nyhet \(k + 1) av \(nyheter.count)")
                    .accessibilityAddTraits(k == i ? AccessibilityTraits([.isButton, .isSelected]) : AccessibilityTraits.isButton)
            }
        }
        .animation(DS.Motion.animation(DS.Motion.normal, easing: .emphasized, reduce: rolig), value: i)
    }

    private func bla(_ d: Int) {
        let ny: Int = max(0, min(nyheter.count - 1, i + d))
        if ny == i { return }
        retning = ny > i ? 1 : -1
        withAnimation(rolig ? Animation.easeOut(duration: DS.Motion.reducedFade) : DS.Motion.animation(DS.Motion.normal, easing: .emphasized)) { i = ny }
    }

    private func lukk() {
        if lukket { return }
        lukket = true
        let d: Double = rolig ? DS.Motion.reducedFade : DS.Motion.normal
        withAnimation(rolig ? Animation.easeOut(duration: d) : DS.Motion.animation(d, easing: .exit)) { vist = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + d) { ferdig() }
    }

    /// Motstand forbi kanten: jo lenger du drar, jo mindre flytter det seg.
    private func gummi(_ d: CGFloat, _ maks: CGFloat) -> CGFloat { maks * (1 - 1 / (d / maks * 0.55 + 1)) }

    /// Én håndtering for begge retninger: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned, smal skjerm).
    private func dra(bred: Bool, hoyde: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 8)
            .onChanged { (v: DragGesture.Value) in
                let w: CGFloat = v.translation.width, h: CGFloat = v.translation.height
                if modus.isEmpty { modus = abs(w) > abs(h) ? "bla" : (!bred && h > 0 ? "lukk" : "av") }
                if rolig { return }
                if modus == "bla" {
                    let kant: Bool = (w > 0 && i == 0) || (w < 0 && siste)
                    dx = kant ? (w > 0 ? 1 : -1) * gummi(abs(w), 50) : w
                } else if modus == "lukk" {
                    dy = h >= 0 ? h : -gummi(-h, 30)
                }
            }
            .onEnded { (v: DragGesture.Value) in
                let m: String = modus
                modus = ""
                let w: CGFloat = v.translation.width, h: CGFloat = v.translation.height
                let fartX: CGFloat = v.predictedEndTranslation.width - w, fartY: CGFloat = v.predictedEndTranslation.height - h
                if m == "bla" {
                    let d: Int = (w < -60 || fartX < -120) && !siste ? 1 : (w > 60 || fartX > 120) && i > 0 ? -1 : 0
                    if d != 0 {
                        dx = 0
                        bla(d)
                    } else {
                        withAnimation(DS.Motion.spring(reduce: rolig)) { dx = 0 }
                    }
                } else if m == "lukk" {
                    if h > min(140, hoyde * 0.3) || (fartY > 160 && h > 10) {
                        dy = 0
                        lukk()
                    } else {
                        withAnimation(DS.Motion.spring(reduce: rolig)) { dy = 0 }
                    }
                }
            }
    }
}

/// Trykk: knappen krymper med en gang og fjærer tilbake (DS.Motion.scalePress). «Reduser bevegelse»: bare litt svakere.
private struct HvaErNyttTrykk: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var rolig
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !rolig ? DS.Motion.scalePress : 1)
            .opacity(configuration.isPressed && rolig ? 0.85 : 1)
            .animation(configuration.isPressed ? DS.Motion.animation(DS.Motion.press, easing: .enter) : DS.Motion.spring(reduce: rolig), value: configuration.isPressed)
    }
}

/* ---------------- Tegningene ---------------- */
// Egne, enkle motiver i Skjold-stil, tegnet i et rutenett på 240 × 240 (samme som web og Android).
// m = mørk flate, m2 = litt lysere mørk, l = lys tekst, g = gull.

struct HvaErNyttTegning: View {
    let navn: String

    var body: some View {
        Canvas { (ctx: inout GraphicsContext, size: CGSize) in
            let s: CGFloat = min(size.width, size.height) / 240
            ctx.translateBy(x: (size.width - 240 * s) / 2, y: (size.height - 240 * s) / 2)
            ctx.scaleBy(x: s, y: s)
            HvaErNyttTegning.tegn(navn, &ctx)
        }
        .accessibilityHidden(true)
    }

    private static let m: Color = DS.SkjoldKonto.secondarySurface
    private static let l: Color = DS.SkjoldKonto.secondaryText
    private static let g: Color = DS.SkjoldKonto.fillStart

    private static func rr(_ c: inout GraphicsContext, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat, _ farge: Color, _ o: Double = 1) {
        c.fill(Path(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerRadius: r), with: .color(farge.opacity(o)))
    }
    /// m2: mørk flate med litt lys over.
    private static func rr2(_ c: inout GraphicsContext, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) {
        rr(&c, x, y, w, h, r, m)
        rr(&c, x, y, w, h, r, l, 0.16)
    }
    private static func sirkel(_ c: inout GraphicsContext, _ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ farge: Color, _ o: Double = 1) {
        c.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(farge.opacity(o)))
    }
    private static func strek(_ c: inout GraphicsContext, _ punkter: [CGPoint], _ farge: Color, _ bredde: CGFloat) {
        var p: Path = Path()
        p.addLines(punkter)
        c.stroke(p, with: .color(farge), style: StrokeStyle(lineWidth: bredde, lineCap: .round, lineJoin: .round))
    }

    static func tegn(_ navn: String, _ c: inout GraphicsContext) {
        switch navn {
        case "skjold-konto":
            rr(&c, 40, 34, 160, 176, 28, m)
            rr2(&c, 58, 62, 124, 24, 12); sirkel(&c, 72, 74, 5, g); rr(&c, 84, 71, 58, 6, 3, l, 0.55)
            rr2(&c, 58, 96, 124, 24, 12); sirkel(&c, 72, 108, 5, g); rr(&c, 84, 105, 40, 6, 3, l, 0.55)
            rr(&c, 58, 144, 124, 42, 21, g)
            for (x, h) in [(CGFloat(103), CGFloat(10)), (111, 15), (119, 20), (127, 15), (135, 10)] { rr(&c, x, 156, 5, h, 2.5, m) }
        case "bevegelse":
            rr(&c, 26, 74, 112, 88, 20, l, 0.16)
            rr(&c, 50, 74, 112, 88, 20, l, 0.32)
            rr(&c, 80, 64, 128, 108, 22, m)
            rr(&c, 100, 86, 56, 10, 5, g); rr(&c, 100, 108, 88, 7, 3.5, l, 0.6); rr(&c, 100, 124, 64, 7, 3.5, l, 0.6)
            sirkel(&c, 176, 190, 30, m, 0.18); sirkel(&c, 176, 190, 16, m)
        case "vaer":
            sirkel(&c, 150, 82, 34, l)
            sirkel(&c, 96, 132, 30, m); sirkel(&c, 132, 118, 38, m); sirkel(&c, 168, 138, 26, m); rr(&c, 66, 132, 128, 32, 16, m)
            for (x, y) in [(CGFloat(92), CGFloat(178)), (118, 188), (144, 178), (170, 188)] {
                let p: Path = Path(roundedRect: CGRect(x: x, y: y, width: 6, height: 20), cornerRadius: 3)
                let t: CGAffineTransform = CGAffineTransform(translationX: x + 3, y: y + 10).rotated(by: 14 * .pi / 180).translatedBy(x: -(x + 3), y: -(y + 10))
                c.fill(p.applying(t), with: .color(l))
            }
        case "invitasjon":
            rr(&c, 40, 80, 156, 110, 18, m)
            strek(&c, [CGPoint(x: 48, y: 92), CGPoint(x: 118, y: 142), CGPoint(x: 188, y: 92)], l, 7)
            sirkel(&c, 186, 78, 28, l)
            strek(&c, [CGPoint(x: 173, y: 78), CGPoint(x: 182, y: 87), CGPoint(x: 199, y: 69)], m, 7)
        case "familieplan":
            rr(&c, 28, 52, 184, 140, 24, m); rr(&c, 48, 72, 72, 10, 5, g)
            for k in 0..<7 { rr2(&c, 48 + CGFloat(k) * 21, 98, 16, 76, 8) }
            for (x, y, gull) in [(CGFloat(56), CGFloat(112), true), (77, 140, false), (119, 118, true), (140, 156, false), (182, 128, true)] {
                sirkel(&c, x, y, 6, gull ? g : l)
            }
        default:
            sirkel(&c, 120, 120, 60, m)
            for (x, h) in [(CGFloat(92), CGFloat(20)), (106, 30), (120, 40), (134, 30), (148, 20)] { rr(&c, x - 5, 100, 10, h, 5, x == 120 ? g : l) }
        }
    }
}
