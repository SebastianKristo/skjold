import SwiftUI

/* ---------------- Skjold Torden: felles byggeklosser for værsiden ----------------
   Kortene er innhold (myk, mørk flate over himmelen). Knappene, velgerne og linja nederst er Liquid Glass på
   iOS 26 (via TordenGlass.swift), med materialet som reserve på eldre systemer. */

private struct TordenAnimasjonPauseNokkel: EnvironmentKey { static let defaultValue: Bool = false }

extension EnvironmentValues {
    /// Himmelen og partiklene står stille (ett fast bilde) når de ikke synes: under et ark eller en fullskjerm, og i
    /// stedslista mens du ruller eller mens siden for et sted ligger over den. Da får rullingen hele maskinen.
    var tordenAnimasjonPause: Bool {
        get { self[TordenAnimasjonPauseNokkel.self] }
        set { self[TordenAnimasjonPauseNokkel.self] = newValue }
    }
}

extension View {
    /// Kortet på værsiden: avrundet, gjennomskinnelig flate over himmelen.
    func tvKort(_ radius: CGFloat = 22) -> some View {
        self
            .background {
                // Fast, gjennomskinnelig farge i stedet for et blur-materiale: himmelen bak er animert, og et materiale
                // måtte blitt regnet ut på nytt for hvert kort i hver frame. Det gjorde rullingen hakkete.
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .fill(Color(red: 0.11, green: 0.14, blue: 0.2).opacity(0.42))
            }
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .environment(\.colorScheme, .dark)
    }

    /// Flaten i detaljarkene (mørk grå, som en gruppert liste).
    func tvArkFlate(_ radius: CGFloat = 22) -> some View {
        self.background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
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
                    withAnimation(.spring(response: 0.35, dampingFraction: 0.82)) { valg = v.id }
                } label: {
                    Image(systemName: v.ikon)
                        .symbolRenderingMode(.hierarchical)
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Color.white)
                        .frame(width: bredde, height: 34)
                        .background {
                            if valg == v.id {
                                Capsule()
                                    .fill(Color.white.opacity(0.2))
                                    .matchedGeometryEffect(id: "pille", in: ns)
                            }
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(v.navn)
                .accessibilityAddTraits(valg == v.id ? .isSelected : [])
            }
        }
        .padding(4)
        .background(Capsule().fill(Color.black.opacity(0.12)))
    }

    /// Streken før valg nr. i vises bare når verken valget før eller dette er valgt.
    private func strek(foran i: Int) -> Bool {
        valgene[i - 1].id != valg && valgene[i].id != valg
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
