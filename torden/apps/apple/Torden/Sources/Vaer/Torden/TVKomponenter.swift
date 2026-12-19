import SwiftUI

/* ---------------- Skjold Torden: felles byggeklosser for værsiden ----------------
   Kortene er innhold (myk, mørk flate over himmelen). Knappene, velgerne og linja nederst er Liquid Glass på
   iOS 26 (via TordenGlass.swift), med materialet som reserve på eldre systemer. */

private struct TordenAnimasjonPauseNokkel: EnvironmentKey { static let defaultValue: Bool = false }
private struct TordenKortRegnNokkel: EnvironmentKey { static let defaultValue: Double = 0 }
private struct TordenRutenettNokkel: EnvironmentKey { static let defaultValue: Bool = false }

extension EnvironmentValues {
    /// Kortflaten fyller hele cellen i det brede dashbordet, ikke bare den naturlige innholdshøyden.
    var tordenRutenett: Bool {
        get { self[TordenRutenettNokkel.self] }
        set { self[TordenRutenettNokkel.self] = newValue }
    }

    /// Himmelen og partiklene står stille (ett fast bilde) når de ikke synes: under et ark eller en fullskjerm, og i
    /// stedslista mens du ruller eller mens siden for et sted ligger over den. Da får rullingen hele maskinen.
    var tordenAnimasjonPause: Bool {
        get { self[TordenAnimasjonPauseNokkel.self] }
        set { self[TordenAnimasjonPauseNokkel.self] = newValue }
    }

    /// Hvor mye det regner på siden (0 = ikke). Kortene får dråper som har landet på dem.
    var tordenKortRegn: Double {
        get { self[TordenKortRegnNokkel.self] }
        set { self[TordenKortRegnNokkel.self] = newValue }
    }
}

extension View {
    /// Kortet på værsiden: avrundet, gjennomskinnelig flate over himmelen.
    func tvKort(_ radius: CGFloat = 22) -> some View {
        modifier(TVKortFlate(radius: radius))
    }

    /// Flaten i detaljarkene (mørk grå, som en gruppert liste).
    func tvArkFlate(_ radius: CGFloat = 22) -> some View {
        self.background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

/// I rutenettet må også selve bakgrunnen få den foreslåtte høyden, ellers blir kantene ulike.
private struct TVKortFlate: ViewModifier {
    let radius: CGFloat
    @Environment(\.tordenRutenett) private var rutenett

    func body(content: Content) -> some View {
        content
            .frame(maxWidth: rutenett ? .infinity : nil, maxHeight: rutenett ? .infinity : nil, alignment: .topLeading)
            .background {
                // Fast, gjennomskinnelig farge: ingen kostbar ny blur for hvert animert bilde av himmelen.
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .fill(Color(red: 0.11, green: 0.14, blue: 0.2).opacity(0.42))
            }
            .overlay { TVKortDraaper() }
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .environment(\.colorScheme, .dark)
    }
}

/// Overskriften i et kort: ikon og tekst i store bokstaver, dempet.
struct TVKortTittel: View {
    let ikon: String
    let tekst: String

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: ikon).font(.system(size: 13, weight: .semibold))
            Text(tekst.uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.4)
        }
        .foregroundStyle(Color.white.opacity(0.6))
        .accessibilityAddTraits(.isHeader)
    }
}

/// Et valg i en velger (ikon og navn for skjermleseren).
struct TVValg: Identifiable, Hashable {
    let id: String
    let ikon: String
    let navn: String
}

/// Velgeren med ikoner (Forhold / Nedbør / Vind). Det valgte er en myk, lys pille som glir mellom valgene.
/// Hvite ikoner (ikke flerfarget) og en tynn strek mellom to valg som ikke er valgt.
struct TVGlassVelger: View {
    @Binding var valg: String
    let valgene: [TVValg]
    var bredde: CGFloat = 52
    @Namespace private var ns
    /// Det som vises som valgt. Pillen flyttes med en gang, og selve valget (som tegner innholdet på nytt) settes
    /// rett etterpå, så pillen ikke venter på det.
    @State private var vist: String?

    private var aktiv: String { vist ?? valg }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(valgene.enumerated()), id: \.element.id) { i, v in
                if i > 0 {
                    Rectangle()
                        .fill(Color.white.opacity(strek(foran: i) ? 0.22 : 0))
                        .frame(width: 1, height: 18)
                }
                Button {
                    Haptics.shared.select()
                    withAnimation(.snappy(duration: 0.22)) { vist = v.id }
                    let ny: String = v.id
                    Task { @MainActor in
                        valg = ny
                        vist = nil
                    }
                } label: {
                    Image(systemName: v.ikon)
                        .symbolRenderingMode(.hierarchical)
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Color.white)
                        .frame(width: bredde, height: 34)
                        .background {
                            if aktiv == v.id {
                                Capsule()
                                    .fill(Color.white.opacity(0.2))
                                    .matchedGeometryEffect(id: "pille", in: ns)
                            }
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(v.navn)
                .accessibilityAddTraits(aktiv == v.id ? .isSelected : [])
            }
        }
        .padding(4)
        .background(Capsule().fill(Color.black.opacity(0.12)))
    }

    /// Streken før valg nr. i vises bare når verken valget før eller dette er valgt.
    private func strek(foran i: Int) -> Bool {
        valgene[i - 1].id != aktiv && valgene[i].id != aktiv
    }
}

/// Rund knapp av glass (kart, liste, lukk og lag).
struct TVGlassKnapp: View {
    let ikon: String
    let navn: String
    var storrelse: CGFloat = 48
    let handling: () -> Void

    var body: some View {
        Button {
            Haptics.shared.tap()
            handling()
        } label: {
            Image(systemName: ikon)
                .font(.system(size: storrelse * 0.38, weight: .semibold))
                .foregroundStyle(Color.white)
                .frame(width: storrelse, height: storrelse)
                .tordenGlass(Circle(), interaktiv: true) { v in
                    v.background(.ultraThinMaterial, in: Circle())
                        .overlay(Circle().stroke(Color.white.opacity(0.18), lineWidth: 1))
                }
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(navn)
    }
}

/// Lukkeknappen av glass øverst til venstre i arkene.
struct TVLukkKnapp: View {
    let handling: () -> Void

    var body: some View {
        TVGlassKnapp(ikon: "xmark", navn: "Lukk", storrelse: 44, handling: handling)
            .keyboardShortcut(.cancelAction)
    }
}

/// Rad i en tabell (navn til venstre, verdi til høyre) med skillelinje.
struct TVTabellRad: View {
    let navn: String
    let verdi: String
    var enhet: String? = nil
    var sisteRad: Bool = false

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(navn).font(.system(size: 17, weight: .semibold))
                Spacer(minLength: 8)
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    Text(verdi).font(.system(size: 17))
                    if let enhet { Text(enhet).font(.system(size: 13, weight: .semibold)) }
                }
                .foregroundStyle(Color.white.opacity(0.6))
            }
            .padding(.horizontal, 18).padding(.vertical, 14)
            if !sisteRad {
                Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Overskrift og tekstboks i detaljarkene («Oppsummering», «Om …»).
struct TVSeksjon<Innhold: View>: View {
    let tittel: String
    var undertittel: String? = nil
    @ViewBuilder let innhold: () -> Innhold

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(tittel).font(.system(size: 22, weight: .bold)).accessibilityAddTraits(.isHeader)
                if let undertittel { Text(undertittel).font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.white.opacity(0.55)) }
            }
            .padding(.horizontal, 4)
            innhold()
        }
    }
}

/// Tekst i en avrundet boks.
struct TVTekstBoks: View {
    let tekst: String

    var body: some View {
        Text(tekst)
            .font(.system(size: 17))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .tvArkFlate()
    }
}

/// Stolpe for et temperaturspenn (dagslista og sammenligningen): grått spor, farget del og eventuelt en prikk for nå.
struct TVSpennStolpe: View {
    let lo: Double
    let hi: Double
    let minAlle: Double
    let maxAlle: Double
    var naa: Double? = nil
    var farge: Color? = nil

    var body: some View {
        GeometryReader { g in
            let spenn: Double = Swift.max(0.1, maxAlle - minAlle)
            let x0: CGFloat = g.size.width * CGFloat((lo - minAlle) / spenn)
            let x1: CGFloat = g.size.width * CGFloat((hi - minAlle) / spenn)
            let b: CGFloat = Swift.max(g.size.height, x1 - x0)
            ZStack(alignment: .leading) {
                Capsule().fill(Color.black.opacity(0.22))
                Capsule()
                    .fill(farge.map { AnyShapeStyle($0) } ?? AnyShapeStyle(TVTempFarge.gradient(lo: lo, hi: hi)))
                    .frame(width: b)
                    .offset(x: x0)
                if let naa {
                    let xn: CGFloat = g.size.width * CGFloat((Swift.min(Swift.max(naa, lo), hi) - minAlle) / spenn)
                    Circle().fill(Color.white)
                        .overlay(Circle().stroke(Color.black.opacity(0.35), lineWidth: 1.5))
                        .frame(width: g.size.height + 3, height: g.size.height + 3)
                        .offset(x: xn - (g.size.height + 3) / 2)
                }
            }
        }
        .frame(height: 5)
        .accessibilityHidden(true)
    }
}

/// Regndråper som har landet på et kort: flest langs toppen, færre lenger ned. Tegnes én gang (ingen animasjon), og
/// plasseringen er den samme hver gang for samme størrelse, så de ikke hopper når kortet tegnes på nytt.
struct TVKortDraaper: View {
    @Environment(\.tordenKortRegn) private var regn
    @Environment(\.accessibilityReduceTransparency) private var klar

    var body: some View {
        if regn > 0.01 && !klar {
            Canvas { ctx, size in
                var tall: UInt64 = 0x9E37_79B9_7F4A_7C15 &+ UInt64(size.width.rounded()) &* 31 &+ UInt64(size.height.rounded())
                func neste() -> Double {
                    // Enkel, fast tallrekke (xorshift), så dråpene ligger likt hver gang.
                    tall ^= tall << 13
                    tall ^= tall >> 7
                    tall ^= tall << 17
                    return Double(tall % 10_000) / 10_000
                }
                let antall: Int = Int((size.width * size.height / 900) * (0.25 + 0.75 * regn))
                for _ in 0..<Swift.min(antall, 160) {
                    let x: Double = neste() * size.width
                    // Kvadrert: tettest øverst, der regnet treffer kortet.
                    let r: Double = neste()
                    let y: Double = r * r * size.height
                    let d: Double = 1.6 + neste() * 2.6 * (1 - r * 0.5)
                    let lys: Double = (0.06 + neste() * 0.09) * (1 - r * 0.6)
                    let dråpe: CGRect = CGRect(x: x, y: y, width: d, height: d * (1 + neste() * 0.35))
                    ctx.fill(Path(ellipseIn: dråpe), with: .color(Color.white.opacity(lys)))
                    // Lite lyspunkt oppe til venstre gjør at dråpen ser våt ut.
                    if d > 2.6 {
                        let glans: CGRect = CGRect(x: x + d * 0.2, y: y + d * 0.15, width: d * 0.35, height: d * 0.35)
                        ctx.fill(Path(ellipseIn: glans), with: .color(Color.white.opacity(lys * 1.8)))
                    }
                }
            }
            .overlay { TVKortDryppLevende(regn: regn) }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
}

/// Dråper som lander på kortet mens du ser på det: dråpen treffer med en liten ring, blir liggende en stund og tørker
/// bort. Hver plass på kortet har sin egen takt, så det ser tilfeldig ut. Høyst 30 bilder i sekundet (20 i
/// Strømsparing). Står stille mens siden rulles, under ark, når appen ikke er aktiv, når kortet ikke synes og med
/// «Reduser bevegelse».
struct TVKortDryppLevende: View {
    let regn: Double
    @Environment(\.tordenAnimasjonPause) private var pause
    @Environment(\.accessibilityReduceMotion) private var rolig
    @Environment(\.scenePhase) private var fase
    @Environment(TVListeRulling.self) private var rulling: TVListeRulling?
    @State private var synlig: Bool = false
    @State private var lowPower: Bool = ProcessInfo.processInfo.isLowPowerModeEnabled

    var body: some View {
        if rolig {
            Color.clear
        } else {
            let stille: Bool = pause || fase != .active || !synlig || (rulling?.aktiv ?? false)
            let plasser: Int = 3 + Int((5 * regn).rounded())
            TimelineView(.animation(minimumInterval: lowPower ? 1.0 / 20.0 : 1.0 / 30.0, paused: stille)) { tl in
                Canvas { ctx, size in
                    let t: Double = tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 86_400)
                    for i in 0..<plasser {
                        TVKortDrypp.tegn(&ctx, size, plass: i, t: t)
                    }
                }
            }
            .onScrollVisibilityChange(threshold: 0.05) { synlig = $0 }
            .onReceive(NotificationCenter.default.publisher(for: Notification.Name.NSProcessInfoPowerStateDidChange)) { _ in
                lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
            }
        }
    }
}

/// Regnestykket for én dråpe. Alt er regnet fra tiden og plassen, så ingenting må huskes mellom bildene.
enum TVKortDrypp {
    /// Fast «tilfeldig» tall 0–1 for plass og runde.
    static func tilfeldig(_ a: Int, _ b: Int, _ c: Int) -> Double {
        var h: UInt64 = UInt64(truncatingIfNeeded: a &* 73_856_093 ^ b &* 19_349_663 ^ c &* 83_492_791)
        h ^= h >> 33
        h = h &* 0xff51_afd7_ed55_8ccd
        h ^= h >> 33
        return Double(h % 10_000) / 10_000
    }

    static func tegn(_ ctx: inout GraphicsContext, _ size: CGSize, plass i: Int, t: Double) {
        // Hver plass har sin egen rundetid (3,5–8 s) og forskyvning.
        let periode: Double = 3.5 + tilfeldig(i, 1, 7) * 4.5
        let forskyvning: Double = tilfeldig(i, 2, 7) * periode
        let tidIRunden: Double = t + forskyvning
        let runde: Int = Int(tidIRunden / periode)
        let alder: Double = tidIRunden - Double(runde) * periode
        let liv: Double = periode * 0.8
        if alder > liv { return }

        // Hvor dråpen lander denne runden (flest øverst).
        let x: Double = tilfeldig(i, runde, 3) * size.width
        let r: Double = tilfeldig(i, runde, 4)
        let y: Double = r * r * size.height * 0.85 + 2
        let d: Double = 2.4 + tilfeldig(i, runde, 5) * 2.8

        // Treffet: dråpen tones inn (0,24 s), ringen sprer seg og blir borte (0,4 s).
        let inn: Double = Swift.min(1, alder / 0.24)
        let ut: Double = alder > liv - 1.2 ? Swift.max(0, (liv - alder) / 1.2) : 1
        let styrke: Double = 0.14 * inn * ut
        let dd: Double = d * (0.4 + 0.6 * inn)
        let drape: CGRect = CGRect(x: x - dd / 2, y: y - dd / 2, width: dd, height: dd * 1.12)
        ctx.fill(Path(ellipseIn: drape), with: .color(Color.white.opacity(styrke)))
        if dd > 2.6 {
            let glans: CGRect = CGRect(x: drape.minX + dd * 0.2, y: drape.minY + dd * 0.15, width: dd * 0.34, height: dd * 0.34)
            ctx.fill(Path(ellipseIn: glans), with: .color(Color.white.opacity(styrke * 1.7)))
        }
        if alder < 0.4 {
            let p: Double = alder / 0.4
            let rr: Double = d * (0.6 + 1.7 * p)
            let ring: CGRect = CGRect(x: x - rr, y: y - rr * 0.8, width: rr * 2, height: rr * 1.6)
            ctx.stroke(Path(ellipseIn: ring), with: .color(Color.white.opacity(0.14 * inn * (1 - p))), lineWidth: 1)
        }
    }
}
